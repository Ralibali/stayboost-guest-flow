import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ATTEMPT_A,
  ATTEMPT_B,
  ATTEMPT_C,
  SAAS_OWNER,
  SAAS_OTHER_OWNER,
  checkoutClaimSql,
  saasCheckoutFixture,
  saasCheckoutMigration,
} from "./test-support/saas-checkout-db";

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(saasCheckoutFixture());
  await db.exec(saasCheckoutMigration());
});
beforeEach(async () => {
  await db.exec("reset role; truncate saas_checkout_intents; set role service_role;");
});
afterAll(async () => {
  await db?.close();
});

const claim = async (
  attempt = ATTEMPT_A,
  expected: string | null = null,
  session: string | null = null,
  owner = SAAS_OWNER,
) =>
  (await db.query<{ attempt_id: string }>(checkoutClaimSql(attempt, expected, session, owner)))
    .rows[0].attempt_id;
const bind = async (attempt: string, session: string, owner = SAAS_OWNER) =>
  (
    await db.query<{ ok: boolean }>("select public.bind_saas_checkout($1,$2,$3) as ok", [
      owner,
      attempt,
      session,
    ])
  ).rows[0].ok;

describe("server-owned SaaS checkout attempts", () => {
  it("keeps the first frozen attempt when another plan claims the same owner", async () => {
    expect(await claim()).toBe(ATTEMPT_A);
    expect(await claim(ATTEMPT_B)).toBe(ATTEMPT_A);
    const row = (
      await db.query<{ request_body: string }>("select request_body from saas_checkout_intents")
    ).rows[0];
    expect(row.request_body).toBe(`frozen-${ATTEMPT_A}`);
  });
  it("requires the bound session proof and fences stale replacements and binds", async () => {
    await claim();
    expect(await bind(ATTEMPT_A, "cs_old")).toBe(true);
    await expect(claim(ATTEMPT_B, ATTEMPT_A, "cs_wrong")).rejects.toThrow("checkout_not_closed");
    expect(await claim(ATTEMPT_B, ATTEMPT_A, "cs_old")).toBe(ATTEMPT_B);
    expect(await claim(ATTEMPT_C, ATTEMPT_A, "cs_old")).toBe(ATTEMPT_B);
    expect(await bind(ATTEMPT_A, "cs_stale")).toBe(false);
    expect(await bind(ATTEMPT_B, "cs_current")).toBe(true);
    expect(await bind(ATTEMPT_B, "cs_other")).toBe(false);
  });
  it("isolates compare-and-set and bind operations by owner", async () => {
    await claim();
    await claim(ATTEMPT_B, null, null, SAAS_OTHER_OWNER);
    expect(await bind(ATTEMPT_A, "cs_wrong_owner", SAAS_OTHER_OWNER)).toBe(false);
    expect(await claim(ATTEMPT_C, ATTEMPT_A, "cs_old", SAAS_OTHER_OWNER)).toBe(ATTEMPT_B);
    expect((await db.query("select owner_id from saas_checkout_intents")).rows).toHaveLength(2);
  });
  it("allows an unbound attempt to be replaced only after its fixed expiry", async () => {
    await claim();
    await expect(claim(ATTEMPT_B, ATTEMPT_A)).rejects.toThrow("checkout_not_closed");
    await db.exec(
      "reset role; update saas_checkout_intents set created_at=now()-interval '25 hours', expires_at=now()-interval '1 hour'; set role service_role;",
    );
    expect(await claim(ATTEMPT_B, ATTEMPT_A)).toBe(ATTEMPT_B);
  });
  it.each(["anon", "authenticated"])("does not expose rows, writes or RPCs to %s", async (role) => {
    await claim();
    await db.exec(`set role ${role}`);
    await expect(db.query("select * from saas_checkout_intents")).rejects.toThrow(
      "permission denied",
    );
    await expect(db.query("delete from saas_checkout_intents")).rejects.toThrow(
      "permission denied",
    );
    await expect(claim(ATTEMPT_B)).rejects.toThrow("permission denied");
    await expect(bind(ATTEMPT_A, "cs_bad")).rejects.toThrow("permission denied");
  });
  it("restricts even the service role to the claim/bind writers and enables RLS", async () => {
    await claim();
    await expect(
      db.query("update saas_checkout_intents set request_body='changed'"),
    ).rejects.toThrow("permission denied");
    await db.exec("reset role");
    expect(
      (
        await db.query<{ relrowsecurity: boolean }>(
          "select relrowsecurity from pg_class where relname='saas_checkout_intents'",
        )
      ).rows[0].relrowsecurity,
    ).toBe(true);
    const funcs = (
      await db.query<{ proconfig: string[] }>(
        "select proconfig from pg_proc where proname in ('claim_saas_checkout','bind_saas_checkout')",
      )
    ).rows;
    expect(funcs).toHaveLength(2);
    for (const fn of funcs) expect(fn.proconfig).toContain("search_path=public, pg_temp");
  });
});
