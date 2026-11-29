import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseCancellationPolicy } from "../../supabase/functions/_shared/cancellation";

const read = (name: string) =>
  readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const OWNER = "00000000-0000-0000-0000-000000000001";
const PROTECTION = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
let db: PGlite;
let pid: string;
let unit: string;

const service = () =>
  db.exec(
    "reset role; set test.actor=''; set request.jwt.claim.role='service_role'; set role service_role;",
  );
const owner = () =>
  db.exec(
    `reset role; set test.actor='${OWNER}'; set request.jwt.claim.role='authenticated'; set role authenticated;`,
  );

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key); insert into auth.users values('${OWNER}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon,service_role; grant execute on function auth.uid() to public;`);
  for (const name of [
    "20260719000000_fas1.sql",
    "20260719120000_ical_export.sql",
    "20260719200000_direct_booking.sql",
    "20260720000000_sirvoy_swish.sql",
    "20260720120000_stripe.sql",
    "20260721000000_addons.sql",
    "20260721120000_chat.sql",
    "20260722100000_production_hardening.sql",
    "20260830210000_canonical_booking_write_lock.sql",
    "20260830230000_payment_lifecycle.sql",
    "20261129110000_guest_cancellation.sql",
  ])
    await db.exec(read(name));
  await db.exec(
    "grant select,insert,update,delete on properties,units,bookings to authenticated; grant all on all tables in schema public to service_role;",
  );
  await service();
  pid = (
    await db.query<{ id: string }>(
      "insert into properties(owner_id,name) values($1,'Glamping') returning id",
      [OWNER],
    )
  ).rows[0].id;
  unit = (
    await db.query<{ id: string }>(
      "insert into units(property_id,name,max_guests) values($1,'Tent',4) returning id",
      [pid],
    )
  ).rows[0].id;
});
afterAll(async () => db?.close());

const TERMS = {
  version: 1,
  tiers: [
    { minDays: 6, refundPercent: 100 },
    { minDays: 3, refundPercent: 50 },
  ],
  protection: { addonId: PROTECTION, minDays: 1, refundFee: true },
};

describe("cancellation terms in the database", () => {
  it("accepts exactly the terms the guest page can apply", async () => {
    await owner();
    for (const terms of [
      TERMS,
      { ...TERMS, protection: null },
      { version: 1, tiers: [{ minDays: 0, refundPercent: 0 }] },
    ]) {
      await db.query("update properties set cancellation_policy=$2 where id=$1", [pid, terms]);
      const stored = (
        await db.query<{ cancellation_policy: unknown }>(
          "select cancellation_policy from properties where id=$1",
          [pid],
        )
      ).rows[0].cancellation_policy;
      expect(parseCancellationPolicy(stored)).not.toBeNull();
    }
    await db.query("update properties set cancellation_policy=null where id=$1", [pid]);
  });

  it("rejects terms the guest page would not apply", async () => {
    await owner();
    for (const terms of [
      { ...TERMS, version: 2 },
      { ...TERMS, tiers: [] },
      { ...TERMS, tiers: [{ minDays: 3, refundPercent: 150 }] },
      { ...TERMS, tiers: [{ minDays: 2.5, refundPercent: 50 }] },
      { ...TERMS, tiers: [{ minDays: "3", refundPercent: 50 }] },
      { ...TERMS, tiers: [...TERMS.tiers, { minDays: 6, refundPercent: 20 }] },
      { ...TERMS, protection: { addonId: "x", minDays: 1, refundFee: true } },
      { ...TERMS, protection: { addonId: PROTECTION, minDays: 1, refundFee: "yes" } },
      [],
    ]) {
      expect(parseCancellationPolicy(terms)).toBeNull();
      await expect(
        db.query("update properties set cancellation_policy=$2 where id=$1", [pid, terms]),
      ).rejects.toThrow(/properties_cancellation_policy_check/);
    }
  });
});

describe("refund amounts and guest cancellations on bookings", () => {
  it("lets the server store part of a payment as the refund", async () => {
    await service();
    const id = (
      await db.query<{ id: string }>(
        `insert into bookings(property_id,unit_id,source,guest_name,checkin_date,checkout_date,guests,payment_method,payment_status,payment_amount,payment_ref)
         values($1,$2,'direct','Guest','2027-09-01','2027-09-03',2,'stripe','paid',2000,'SB-PART') returning id`,
        [pid, unit],
      )
    ).rows[0].id;
    await db.query(
      "update bookings set status='cancelled',payment_status='refund_pending',payment_refund_amount=1000,guest_cancelled_at=now() where id=$1",
      [id],
    );
    for (const amount of [0, 2000, 2500])
      await expect(
        db.query("update bookings set payment_refund_amount=$2 where id=$1", [id, amount]),
      ).rejects.toThrow(/bookings_payment_refund_amount_check/);
  });

  it("keeps refund amounts and guest cancellations server-only", async () => {
    await service();
    const id = (
      await db.query<{ id: string }>(
        `insert into bookings(property_id,unit_id,source,guest_name,checkin_date,checkout_date,guests,payment_method,payment_status,payment_amount,payment_ref)
         values($1,$2,'direct','Guest','2027-10-01','2027-10-03',2,'stripe','paid',2000,'SB-OWN') returning id`,
        [pid, unit],
      )
    ).rows[0].id;
    await owner();
    for (const patch of ["payment_refund_amount=500", "guest_cancelled_at=now()"])
      await expect(db.query(`update bookings set ${patch} where id=$1`, [id])).rejects.toThrow(
        /payment_lifecycle_server_only/,
      );
    // Ordinary details stay editable for the owner.
    await db.query("update bookings set notes='Ringde' where id=$1", [id]);
  });

  it("leaves new and existing bookings as they were", async () => {
    await service();
    const row = (
      await db.query<{ payment_refund_amount: number | null; guest_cancelled_at: string | null }>(
        `insert into bookings(property_id,unit_id,source,guest_name,checkin_date,checkout_date,guests,payment_method,payment_status,payment_amount,payment_ref)
         values($1,$2,'direct','Guest','2027-11-01','2027-11-03',2,'stripe','paid',2000,'SB-NEW')
         returning payment_refund_amount,guest_cancelled_at`,
        [pid, unit],
      )
    ).rows[0];
    expect(row).toEqual({ payment_refund_amount: null, guest_cancelled_at: null });
  });
});
