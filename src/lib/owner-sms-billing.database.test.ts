import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const LEGACY = "20000000-0000-4000-8000-000000000001",
  NEW = "20000000-0000-4000-8000-000000000002";
const receipt = "s" + "1".repeat(32);
let db: PGlite;
type SmsMode = { mode: string; enabled: boolean; confirmed_unbilled_count: number };
const one = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) =>
  (await db.query<T>(sql, args)).rows[0];
const asOwner = async (actor = A) =>
  db.exec(`reset role;set test.actor='${actor}';set role authenticated;`);
const svc = async () => db.exec("reset role;set role service_role;");
const mode = async () =>
  (await one<{ result: SmsMode }>("select get_owner_sms_billing() result")).result;
const consent = async (enabled: boolean, owner = A, contract = "sub_A", price = 200) =>
  (
    await one<{ result: SmsMode }>("select set_owner_sms_billing($1,$2,$3,$4) result", [
      enabled,
      price,
      owner,
      contract,
    ])
  ).result;
const makeSubscription = async (terms: string | null = "optional_2sek_v1", status = "active") => {
  await db.exec("reset role");
  await db.query(
    "insert into account_subscriptions(owner_id,stripe_subscription_id,stripe_customer_id,sms_terms,status) values($1,$2,$3,$4,$5)",
    [A, "sub_A", "cus_A", terms, status],
  );
};
async function dispatch(property = NEW, channel = "sms") {
  await db.exec("reset role");
  const id = crypto.randomUUID(),
    message = crypto.randomUUID();
  await db.query("insert into scheduled_messages(id,status) values($1,'pending')", [message]);
  await db.query(
    "insert into scheduled_message_delivery_attempts values($1,$2,$3,$4,$5,$6,'claimed',null)",
    [id, message, property, crypto.randomUUID(), crypto.randomUUID(), channel],
  );
  const started = await one(
    "update scheduled_message_delivery_attempts set state='started' where id=$1 returning id",
    [id],
  );
  return { id, message, started: !!started };
}
const finish = async (id: string, state = "accepted", provider: string | null = receipt) =>
  db.query("update scheduled_message_delivery_attempts set state=$2,provider_id=$3 where id=$1", [
    id,
    state,
    provider,
  ]);
const invoice = async (id = "in_new") =>
  (
    await one<{ batch: { id: string; quantity: number } }>(
      "select prepare_sms_invoice_batch($1,$2,$3,$4,clock_timestamp(),$5) batch",
      [A, "cus_A", "sub_A", id, "txr_test"],
    )
  ).batch;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 grant usage on schema public,auth to authenticated,anon,service_role;
 create table properties(id uuid primary key,owner_id uuid not null);
 create table account_subscriptions(owner_id uuid primary key,stripe_customer_id text,stripe_subscription_id text,status text);
 create table scheduled_messages(id uuid primary key,status text,error text);
 create table scheduled_message_delivery_attempts(id uuid primary key,message_id uuid,property_id uuid,booking_id uuid,template_id uuid,channel text,state text,provider_id text);
 insert into properties values('${LEGACY}','${A}');`);
  await db.exec(
    readFileSync(
      new URL("../../supabase/migrations/20261206114709_owner_sms_billing.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(`insert into properties values('${NEW}','${A}');`);
}, 60000);
beforeEach(async () => {
  await db.exec(
    `reset role;truncate sms_usage,sms_invoice_batches,sms_billing_consents,account_subscriptions,scheduled_messages,scheduled_message_delivery_attempts;delete from sms_legacy_properties;insert into sms_legacy_properties values('${LEGACY}','${A}');`,
  );
});
afterAll(async () => {
  await db?.close();
});

describe("optional SMS agreement and durable usage", () => {
  it("preserves grandfathered and included SMS, blocks new trials and leaves email alone", async () => {
    expect((await dispatch(LEGACY)).started).toBe(true);
    const blocked = await dispatch();
    expect(blocked.started).toBe(false);
    expect(
      (await one("select status from scheduled_messages where id=$1", [blocked.message])).status,
    ).toBe("cancelled");
    expect((await dispatch(NEW, "email")).started).toBe(true);
    await makeSubscription(null);
    expect((await dispatch()).started).toBe(true);
    expect((await one("select count(*) as n from sms_usage")).n).toBe(0);
  });
  it("blocks new-price contracts whose Stripe terms cannot be verified, including existing properties", async () => {
    await makeSubscription("unavailable");
    expect((await dispatch()).started).toBe(false);
    expect((await dispatch(LEGACY)).started).toBe(false);
    await asOwner();
    expect((await mode()).mode).toBe("unavailable");
    await expect(consent(true)).rejects.toThrow("sms_contract_changed");
  });
  it("requires explicit price, current actor and active subscription; repeated consent is idempotent", async () => {
    await makeSubscription();
    expect((await dispatch()).started).toBe(false);
    expect((await dispatch(LEGACY)).started).toBe(false);
    await asOwner();
    expect(await mode()).toMatchObject({
      mode: "optional",
      enabled: false,
      contract_id: "sub_A",
      confirmed_unbilled_count: 0,
    });
    await expect(consent(true, B)).rejects.toThrow("owner_changed");
    await expect(consent(true, A, "sub_old")).rejects.toThrow("sms_contract_changed");
    await expect(consent(true, A, "sub_A", 199)).rejects.toThrow("sms_terms_changed");
    expect((await consent(true)).enabled).toBe(true);
    expect((await consent(true)).enabled).toBe(true);
    await asOwner(B);
    expect((await mode()).mode).toBe("unavailable");
    await expect(consent(true)).rejects.toThrow("owner_changed");
    await expect(db.query("select * from sms_usage")).rejects.toThrow("permission denied");
    await expect(invoice()).rejects.toThrow("permission denied");
    await db.exec("reset role");
    expect((await one("select count(*) n from sms_billing_consents")).n).toBe(1);
    await db.exec("update account_subscriptions set status='past_due'");
    expect((await dispatch()).started).toBe(false);
  });
  it("bills only proved deliveries under the consent held at dispatch and aggregates one renewal line", async () => {
    await makeSubscription();
    await asOwner();
    await consent(true);
    const sent = await dispatch();
    expect(sent.started).toBe(true);
    const rejected = await dispatch();
    await finish(rejected.id, "rejected", null);
    const uncertain = await dispatch();
    await finish(uncertain.id, "unknown", null);
    const noId = await dispatch();
    await finish(noId.id, "accepted", null);
    const failed = await dispatch();
    await finish(failed.id, "accepted", "s" + "2".repeat(32));
    await asOwner();
    await consent(false);
    expect((await dispatch()).started).toBe(false);
    await finish(sent.id);
    await svc();
    expect((await db.query("select * from due_sms_receipts()")).rows).toHaveLength(2);
    await db.query("select settle_sms_receipt($1,$2,true)", [sent.id, "s" + "9".repeat(32)]);
    await db.query("select settle_sms_receipt($1,$2,false)", [failed.id, "s" + "2".repeat(32)]);
    expect(await invoice()).toBeNull();
    await db.query("select settle_sms_receipt($1,$2,true)", [sent.id, receipt]);
    await asOwner();
    expect((await mode()).confirmed_unbilled_count).toBe(1);
    await svc();
    expect((await db.query("select * from due_sms_invoice_accounts()")).rows).toHaveLength(1);
    const batch = await invoice();
    expect(batch).toMatchObject({ quantity: 1, subscription_id: "sub_A", invoice_id: "in_new" });
    expect(await invoice()).toBeNull();
    await asOwner();
    expect((await mode()).confirmed_unbilled_count).toBe(1);
    await svc();
    expect(
      (await one("select finish_sms_invoice_batch($1,'posted','ii_A') ok", [batch.id])).ok,
    ).toBe(true);
    expect(
      (await one("select finish_sms_invoice_batch($1,'posted','ii_A') ok", [batch.id])).ok,
    ).toBe(true);
    expect((await one("select finish_sms_invoice_batch($1,'closed',null) ok", [batch.id])).ok).toBe(
      false,
    );
    await asOwner();
    expect((await mode()).confirmed_unbilled_count).toBe(0);
  });
  it("does not move a late receipt between subscription contracts; an empty final invoice can release its exact batch", async () => {
    await makeSubscription();
    await asOwner();
    await consent(true);
    const f = await dispatch();
    await finish(f.id);
    await svc();
    await db.query("select settle_sms_receipt($1,$2,true)", [f.id, receipt]);
    const batch = await invoice();
    expect((await one("select finish_sms_invoice_batch($1,'closed',null) ok", [batch.id])).ok).toBe(
      true,
    );
    expect(
      (
        await one(
          "select prepare_sms_invoice_batch($1,'cus_A','sub_other','in_wrong',clock_timestamp(),'txr_test') batch",
          [A],
        )
      ).batch,
    ).toBeNull();
    expect((await invoice("in_next")).quantity).toBe(1);
  });
});
