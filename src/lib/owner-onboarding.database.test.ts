import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { fixtureSql, migration, OWNER } from "./test-support/closed-rule-db";

const NEW_OWNER = "20000000-0000-4000-8000-000000000001";
const RETRY_OWNER = "20000000-0000-4000-8000-000000000002";
let db: PGlite;
const submit = (units: unknown, property: Record<string, unknown> = {}) =>
  db.query<{ id: string }>("select complete_owner_onboarding($1,$2) as id", [
    JSON.stringify({ name: "Testboende", owner_id: OWNER, booking_enabled: true, ...property }),
    JSON.stringify(units),
  ]);
async function signInAs(actor: string) {
  await db.exec(`reset role; set test.actor='${actor}'; set role authenticated;`);
}
beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(fixtureSql());
  await db.exec(migration("20261128235309_owner_onboarding.sql"));
  await db.exec(`insert into auth.users values ('${NEW_OWNER}'),('${RETRY_OWNER}')`);
}, 60000);
afterAll(async () => {
  await db?.close();
});
it("creates all units once and ties ownership to the session even after a lost response", async () => {
  await signInAs(NEW_OWNER);
  const units = [
    { name: " Tält ett ", max_guests: 2, description: " Ett rum " },
    { name: "Tält två", max_guests: 4 },
  ];
  const first = (await submit(units)).rows[0];
  expect((await submit(units, { name: "Ny inmatning" })).rows[0]).toEqual(first);
  const property = await db.query(
    "select owner_id,name,booking_enabled from properties where owner_id=$1",
    [NEW_OWNER],
  );
  expect(property.rows).toEqual([
    { owner_id: NEW_OWNER, name: "Testboende", booking_enabled: false },
  ]);
  expect(
    (
      await db.query(
        "select name,sort_order,max_guests,description from units where property_id=$1 order by sort_order",
        [first.id],
      )
    ).rows,
  ).toEqual([
    { name: "Tält ett", sort_order: 0, max_guests: 2, description: "Ett rum" },
    { name: "Tält två", sort_order: 1, max_guests: 4, description: null },
  ]);
});
it("rolls back the property and all units if a unit fails mid-write, then accepts a retry", async () => {
  await db.exec(
    "reset role; alter table units add constraint test_unit_name check(name <> 'Reject row');",
  );
  await signInAs(RETRY_OWNER);
  await expect(
    submit([
      { name: "First", max_guests: 2 },
      { name: "Reject row", max_guests: 2 },
    ]),
  ).rejects.toThrow();
  expect(
    (await db.query("select id from properties where owner_id=$1", [RETRY_OWNER])).rows,
  ).toEqual([]);
  await expect(submit([{ name: "Bad", max_guests: 21 }])).rejects.toThrow("invalid_onboarding");
  expect((await submit([{ name: "Retry", max_guests: 2 }])).rows[0].id).toBeTruthy();
});
it("requires an authenticated session and never overwrites an existing owner's property", async () => {
  await signInAs(OWNER);
  const existing = (
    await db.query<{ id: string }>("select id from properties order by created_at,id limit 1")
  ).rows[0];
  expect((await submit([{ name: "Ignore", max_guests: 2 }])).rows[0]).toEqual(existing);
  await db.exec("reset role; set role anon;");
  await expect(submit([])).rejects.toThrow(/permission denied/);
});
