import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const sql = readFileSync(
  new URL(
    "../../supabase/migrations/20261214222700_owner_review_voice_arrival.sql",
    import.meta.url,
  ),
  "utf8",
);
const id = (n: number) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
const db = new PGlite();
const count = async (table: string) =>
  (await db.query<{ n: number }>("select count(*)::int as n from public." + table)).rows[0].n;
async function actor(owner: number) {
  await db.exec(`reset role; set test.actor='${id(owner)}'; set role authenticated;`);
}
describe("Owner review, voice and arrival", () => {
  beforeAll(async () => {
    await db.exec(`
create role authenticated; create role anon; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql as $$select current_setting('test.actor',true)::uuid$$;
grant usage on schema auth to authenticated;
create table properties(id uuid primary key,owner_id uuid);
create table ical_sources(id uuid primary key, property_id uuid,unit_id uuid,retired_at timestamptz);
create table bookings(id uuid primary key,property_id uuid,unit_id uuid,ical_source_id uuid,
 source text default 'ical',status text default 'confirmed',stay_status text default 'expected',payment_status text default 'none',
 ical_missing_since timestamptz,ical_missing_count int,guest_email text,guest_phone text,payment_ref text,
 payment_amount int,stripe_session_id text,stripe_payment_intent_id text,source_booking_record_id uuid,
 source_accommodation_record_id uuid,checkin_date date default (now() at time zone 'Europe/Stockholm')::date,
 checkout_date date default (now() at time zone 'Europe/Stockholm')::date+1,guest_token text,external_id text);
grant select on properties,bookings,ical_sources to authenticated;
insert into properties values ('${id(1)}','${id(11)}'),('${id(2)}','${id(22)}');
insert into ical_sources values ('${id(3)}','${id(1)}','${id(4)}',now());
insert into bookings(id,property_id,unit_id,ical_source_id,ical_missing_since,ical_missing_count)
values ('${id(5)}','${id(1)}','${id(4)}','${id(3)}',now(),4),('${id(6)}','${id(1)}','${id(4)}','${id(3)}',null,0);
insert into bookings(id,property_id,unit_id,source,guest_token,payment_status)
values ('${id(7)}','${id(1)}','${id(4)}','direct',repeat('a',24),'paid'),
('${id(8)}','${id(2)}','${id(9)}','direct',repeat('b',24),'pending');
`);
    await db.exec(sql);
  }, 30000);
  afterAll(async () => {
    await db.close();
  });
  it("only lets the owner set a reversible display mark for a stale sibling, never clears dates", async () => {
    await actor(11);
    expect(await count("ical_duplicate_review")).toBe(1);
    const mark = (n: number) =>
      db.query("insert into ical_duplicate_marks(booking_id,property_id) values ($1,$2)", [
        id(n),
        id(1),
      ]);
    await expect(mark(6)).rejects.toThrow();
    await mark(5);
    expect(await count("ical_duplicate_review where marked")).toBe(1);
    expect(await count("bookings where status='confirmed'")).toBe(4);
    await actor(22);
    expect(await count("ical_duplicate_review")).toBe(0);
    expect(await count("ical_duplicate_marks")).toBe(0);
    await db.exec("delete from ical_duplicate_marks");
    await db.exec(`reset role;update bookings set status='cancelled' where id='${id(6)}'`);
    await actor(11);
    expect(await count("ical_duplicate_review")).toBe(0);
    expect(await count("ical_duplicate_marks")).toBe(1);
    await db.exec("delete from ical_duplicate_marks");
    expect(await count("ical_duplicate_marks")).toBe(0);
  });
  it("isolates drafts between hosts and anonymous visitors", async () => {
    await actor(11);
    await db.exec(`insert into property_voice_drafts(property_id,config) values ('${id(1)}','{}')`);
    await actor(22);
    expect(await count("property_voice_drafts")).toBe(0);
    await expect(
      db.exec(`insert into property_voice_drafts(property_id,config) values ('${id(1)}','{}')`),
    ).rejects.toThrow();
    await db.exec("reset role;set role anon");
    await expect(count("property_voice_drafts")).rejects.toThrow();
  });
  it("accepts one arrival on the correct date only and leaves stay status intact", async () => {
    const send = async (token: string) =>
      (await db.query<{ ok: boolean }>("select report_guest_arrival($1) as ok", [token])).rows[0]
        .ok;
    await db.exec("reset role;set role anon");
    await expect(count("guest_arrival_notices")).rejects.toThrow();
    await expect(send("a".repeat(24))).rejects.toThrow();
    await db.exec("reset role;set role service_role");
    expect(await send("invalid")).toBe(false);
    expect(await send("b".repeat(24))).toBe(false);
    expect(await send("a".repeat(24))).toBe(true);
    expect(await send("a".repeat(24))).toBe(true);
    await actor(11);
    expect(await count("guest_arrival_notices")).toBe(1);
    expect(await count("bookings where stay_status='expected'")).toBe(4);
    await actor(22);
    expect(await count("guest_arrival_notices")).toBe(0);
    await db.exec(
      `reset role; update bookings set checkin_date=checkin_date+1 where id='${id(7)}';set role service_role`,
    );
    expect(await send("a".repeat(24))).toBe(false);
  });
});
