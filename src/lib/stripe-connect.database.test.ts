import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const read = (name: string) =>
  readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const OWNER = "00000000-0000-0000-0000-000000000001";
const STRANGER = "00000000-0000-0000-0000-000000000002";
let db: PGlite;
let place: string;
let unit: string;
let booking: string;

const service = () =>
  db.exec(
    "reset role; set test.actor=''; set request.jwt.claim.role='service_role'; set role service_role;",
  );
const actor = (id: string) =>
  db.exec(
    `reset role; set test.actor='${id}'; set request.jwt.claim.role='authenticated'; set role authenticated;`,
  );

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values('${OWNER}'), ('${STRANGER}');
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
    "20261201230000_stripe_connect.sql",
    "20261202230000_stripe_connect_existing_account.sql",
  ])
    await db.exec(read(name));
  await db.exec(
    "grant select,insert,update,delete on properties,units,bookings to authenticated; grant all on all tables in schema public to service_role;",
  );
  await service();
  place = (
    await db.query<{ id: string }>(
      "insert into properties(owner_id,name) values($1,'Glamping') returning id",
      [OWNER],
    )
  ).rows[0].id;
  unit = (
    await db.query<{ id: string }>(
      "insert into units(property_id,name,max_guests) values($1,'Tent',4) returning id",
      [place],
    )
  ).rows[0].id;
  await db.query(
    "insert into stripe_accounts(property_id,stripe_account_id,livemode,charges_enabled) values($1,'acct_Place123',false,true)",
    [place],
  );
  booking = (
    await db.query<{ id: string }>(
      `insert into bookings(property_id,unit_id,source,guest_name,checkin_date,checkout_date,guests,
         payment_method,payment_status,payment_amount,payment_ref,stripe_account_id)
       values($1,$2,'direct','Guest','2026-12-10','2026-12-11',2,'stripe','pending',1495,'SB-ABC123','acct_Place123')
       returning id`,
      [place, unit],
    )
  ).rows[0].id;
});
afterAll(async () => db?.close());

describe("a place's own Stripe account in the database", () => {
  it("lets the owner read the account and nobody else", async () => {
    await actor(OWNER);
    const own = await db.query("select stripe_account_id, charges_enabled from stripe_accounts");
    expect(own.rows).toEqual([{ stripe_account_id: "acct_Place123", charges_enabled: true }]);
    await actor(STRANGER);
    expect((await db.query("select * from stripe_accounts")).rows).toEqual([]);
  });

  it("leaves every write to StayBoost's server", async () => {
    await actor(OWNER);
    await expect(
      db.query("update stripe_accounts set charges_enabled=true where property_id=$1", [place]),
    ).rejects.toThrow("permission denied");
    await expect(
      db.query("delete from stripe_accounts where property_id=$1", [place]),
    ).rejects.toThrow("permission denied");
    await expect(
      db.query(
        "insert into stripe_accounts(property_id,stripe_account_id,livemode) values($1,'acct_Mine1',false)",
        [place],
      ),
    ).rejects.toThrow("permission denied");
    await expect(
      db.query("update bookings set stripe_account_id='acct_Other1' where id=$1", [booking]),
    ).rejects.toThrow("payment_lifecycle_server_only");
    await expect(
      db.query(
        `insert into bookings(property_id,unit_id,source,guest_name,checkin_date,checkout_date,guests,stripe_account_id)
         values($1,$2,'manual','Guest','2026-12-20','2026-12-21',2,'acct_Other1')`,
        [place, unit],
      ),
    ).rejects.toThrow("payment_lifecycle_server_only");
    await service();
    const stored = await db.query<{ stripe_account_id: string }>(
      "select stripe_account_id from bookings where id=$1",
      [booking],
    );
    expect(stored.rows[0].stripe_account_id).toBe("acct_Place123");
  });

  it("only stores well-formed Stripe account ids", async () => {
    await service();
    await expect(
      db.query("update bookings set stripe_account_id='acct_1/../x' where id=$1", [booking]),
    ).rejects.toThrow("bookings_stripe_account_id_format");
    await expect(
      db.query(
        "update stripe_accounts set stripe_account_id='not-an-account' where property_id=$1",
        [place],
      ),
    ).rejects.toThrow("stripe_accounts_stripe_account_id_check");
  });

  it("records how the account came, and keeps link attempts to the server", async () => {
    await service();
    const stored = await db.query<{ connected_via: string }>(
      "select connected_via from stripe_accounts where property_id=$1",
      [place],
    );
    expect(stored.rows[0].connected_via).toBe("created");
    await expect(
      db.query("update stripe_accounts set connected_via='borrowed' where property_id=$1", [place]),
    ).rejects.toThrow("stripe_accounts_connected_via_check");
    await db.query(
      "insert into stripe_oauth_requests(state,owner_id,property_id) values($1,$2,$3)",
      ["c".repeat(64), OWNER, place],
    );
    await expect(
      db.query("insert into stripe_oauth_requests(state,owner_id,property_id) values($1,$2,$3)", [
        "not-random",
        OWNER,
        place,
      ]),
    ).rejects.toThrow("stripe_oauth_requests_state_check");
    await actor(OWNER);
    await expect(db.query("select * from stripe_oauth_requests")).rejects.toThrow(
      "permission denied",
    );
    await expect(db.query("update stripe_oauth_requests set finished_at=now()")).rejects.toThrow(
      "permission denied",
    );
  });
});
