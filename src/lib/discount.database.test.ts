import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const read = (name: string) =>
  readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const OWNER = "00000000-0000-0000-0000-000000000001";
const OTHER = "00000000-0000-0000-0000-000000000002";
let db: PGlite;
let pid: string;
let unit: string;
let month = 0;

const service = () =>
  db.exec(
    "reset role; set test.actor=''; set request.jwt.claim.role='service_role'; set role service_role;",
  );
const owner = (actor = OWNER) =>
  db.exec(
    `reset role; set test.actor='${actor}'; set request.jwt.claim.role='authenticated'; set role authenticated;`,
  );

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key); insert into auth.users values('${OWNER}'),('${OTHER}');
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
    "20261129120000_discount_codes.sql",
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

const createCode = async (patch = "") => {
  await service();
  return (
    await db.query<{ id: string }>(
      `insert into discount_codes(property_id,code,kind,value${patch ? "," + patch.split("=")[0] : ""})
       values($1,$2,'percent',10${patch ? "," + patch.split("=")[1] : ""}) returning id`,
      [pid, `KOD${Math.random().toString(36).slice(2, 8).toUpperCase()}`],
    )
  ).rows[0].id;
};
const book = async (codeId: string | null) => {
  await service();
  month += 1;
  const start = `2028-${String(month).padStart(2, "0")}-01`;
  const end = `2028-${String(month).padStart(2, "0")}-03`;
  return (
    await db.query<{ id: string }>(
      `insert into bookings(property_id,unit_id,source,guest_name,checkin_date,checkout_date,guests,discount_code_id)
       values($1,$2,'direct','Guest',$3,$4,2,$5) returning id`,
      [pid, unit, start, end, codeId],
    )
  ).rows[0].id;
};
const uses = async (id: string) =>
  (await db.query<{ uses: number }>("select uses from discount_codes where id=$1", [id])).rows[0]
    .uses;

describe("discount code uses", () => {
  it("claims a use per booking and refuses one past the limit", async () => {
    const id = await createCode("max_uses=2");
    await book(id);
    await book(id);
    expect(await uses(id)).toBe(2);
    await expect(book(id)).rejects.toThrow(/discount_code_unavailable/);
    expect(await uses(id)).toBe(2);
  });

  it("gives the use back when a booking is cancelled or removed", async () => {
    const id = await createCode("max_uses=1");
    const first = await book(id);
    await service();
    await db.query("update bookings set status='cancelled' where id=$1", [first]);
    expect(await uses(id)).toBe(0);
    // Cancelling again does not give back a second use.
    await db.query("update bookings set status='cancelled' where id=$1", [first]);
    expect(await uses(id)).toBe(0);
    const second = await book(id);
    await service();
    await db.query("delete from bookings where id=$1", [second]);
    expect(await uses(id)).toBe(0);
  });

  it("refuses inactive and out-of-period codes even if the engine missed it", async () => {
    await expect(book(await createCode("active=false"))).rejects.toThrow(
      /discount_code_unavailable/,
    );
    await expect(book(await createCode("valid_to='2020-01-01'"))).rejects.toThrow(
      /discount_code_unavailable/,
    );
    expect(await book(null)).toEqual(expect.any(String));
  });

  it("lets only the owner manage the property's codes", async () => {
    const id = await createCode();
    await owner();
    expect((await db.query("select code from discount_codes where id=$1", [id])).rows).toHaveLength(
      1,
    );
    await db.query("update discount_codes set active=false where id=$1", [id]);
    await owner(OTHER);
    expect((await db.query("select code from discount_codes where id=$1", [id])).rows).toEqual([]);
    await expect(
      db.query(
        "insert into discount_codes(property_id,code,kind,value) values($1,'STOLD','percent',50)",
        [pid],
      ),
    ).rejects.toThrow();
  });

  it("rejects malformed codes and values", async () => {
    await service();
    for (const values of [
      "'lower','percent',10",
      "'OK1','percent',0",
      "'OK2','percent',101",
      "'OK3','bonus',10",
    ])
      await expect(
        db.query(`insert into discount_codes(property_id,code,kind,value) values($1,${values})`, [
          pid,
        ]),
      ).rejects.toThrow();
  });
});
