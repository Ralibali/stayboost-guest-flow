import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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

// Same opt-in private, disposable PostgreSQL cluster convention as the booking
// concurrency tests. CI supplies these paths; no external database is used.
const bin = process.env.STAYBOOST_POSTGRES_BIN;
const driver = process.env.STAYBOOST_POSTGRES_DRIVER;
type Sql = {
  unsafe: (
    sql: string,
    args: unknown[],
    options: { simple: boolean },
  ) => Promise<Record<string, unknown>[]>;
  end: (options: { timeout: number }) => Promise<void>;
};

describe.skipIf(!bin || !driver)("SaaS Checkout claims on independent PostgreSQL sessions", () => {
  let directory: string;
  let first: Sql, second: Sql, observer: Sql;
  const query = async (client: Sql, sql: string) =>
    (await client.unsafe(sql, [], { simple: true }))
      .map((row) => Object.values(row).join("|"))
      .join("\n");
  const waiting = async () => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (
        (await query(
          observer,
          "select count(*) from pg_stat_activity where application_name='saas_second' and wait_event_type='Lock' and wait_event='advisory'",
        )) === "1"
      )
        return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw Error("second checkout did not wait for the owner claim");
  };
  beforeAll(async () => {
    const postgres = (await import(pathToFileURL(driver!).href)).default;
    directory = mkdtempSync(join(tmpdir(), "stayboost-saas-pg-"));
    execFileSync(
      join(bin!, "initdb"),
      ["-D", join(directory, "data"), "-U", "postgres", "-A", "trust", "--no-locale"],
      { stdio: "pipe" },
    );
    execFileSync(
      join(bin!, "pg_ctl"),
      [
        "-D",
        join(directory, "data"),
        "-l",
        join(directory, "postgres.log"),
        "-o",
        `-c listen_addresses='' -c unix_socket_directories='${directory}'`,
        "-w",
        "start",
      ],
      { stdio: "pipe" },
    );
    const connect = (name: string): Sql =>
      postgres({
        host: directory,
        port: 5432,
        user: "postgres",
        database: "postgres",
        max: 1,
        prepare: false,
        connection: { application_name: name },
        onnotice: () => {},
      });
    observer = connect("saas_observer");
    first = connect("saas_first");
    second = connect("saas_second");
    await query(observer, saasCheckoutFixture());
    await query(observer, saasCheckoutMigration());
    await query(first, "set role service_role;");
    await query(second, "set role service_role;");
  }, 60000);
  beforeEach(async () => {
    await query(observer, "truncate saas_checkout_intents;");
  });
  afterAll(async () => {
    await Promise.all(
      [first, second, observer].filter(Boolean).map((client) => client.end({ timeout: 0 })),
    );
    if (directory)
      try {
        execFileSync(
          join(bin!, "pg_ctl"),
          ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"],
          { stdio: "pipe" },
        );
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
  });

  it("gives simultaneous first plan choices the same persisted attempt", async () => {
    await query(first, `begin; ${checkoutClaimSql(ATTEMPT_A)}`);
    const other = query(second, checkoutClaimSql(ATTEMPT_B));
    await waiting();
    await query(first, "commit;");
    expect(await other).toBe(ATTEMPT_A);
    expect(await query(observer, "select count(*) from saas_checkout_intents;")).toBe("1");
  });
  it("accepts one replacement and rejects stale binding after concurrent plan switches", async () => {
    await query(
      first,
      `${checkoutClaimSql(ATTEMPT_A)} select bind_saas_checkout('${SAAS_OWNER}','${ATTEMPT_A}','cs_old');`,
    );
    await query(first, `begin; ${checkoutClaimSql(ATTEMPT_B, ATTEMPT_A, "cs_old")}`);
    const other = query(second, checkoutClaimSql(ATTEMPT_C, ATTEMPT_A, "cs_old"));
    await waiting();
    await query(first, "commit;");
    expect(await other).toBe(ATTEMPT_B);
    expect(
      await query(second, `select bind_saas_checkout('${SAAS_OWNER}','${ATTEMPT_A}','cs_stale');`),
    ).toBe("false");
    expect(await query(observer, "select attempt_id from saas_checkout_intents;")).toBe(ATTEMPT_B);
  });
  it("does not serialize unrelated owners behind another owner's checkout", async () => {
    await query(first, `begin; ${checkoutClaimSql(ATTEMPT_A)}`);
    expect(await query(second, checkoutClaimSql(ATTEMPT_B, null, null, SAAS_OTHER_OWNER))).toBe(
      ATTEMPT_B,
    );
    await query(first, "commit;");
    expect(await query(observer, "select count(*) from saas_checkout_intents;")).toBe("2");
  });
});
