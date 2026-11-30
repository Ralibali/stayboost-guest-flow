import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, expect, it } from "vitest";

const read = (name: string) =>
  readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const OWNER = "00000000-0000-0000-0000-000000000001";
let db: PGlite;
let pid: string;

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${OWNER}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;grant usage on schema public,auth to authenticated,anon,service_role;grant execute on function auth.uid() to public;create schema storage;`,
  );
  for (const name of ["20260719000000_fas1.sql", "20261129100000_property_receipt_details.sql"])
    await db.exec(read(name));
  pid = (
    await db.query<{ id: string }>(
      "insert into properties(owner_id,name) values($1,'Glamping') returning id",
      [OWNER],
    )
  ).rows[0].id;
});
afterAll(async () => db?.close());

it("defaults accommodation to 12 % VAT and accepts complete seller details", async () => {
  expect(
    (await db.query("select accommodation_vat_rate from properties where id=$1", [pid])).rows,
  ).toEqual([{ accommodation_vat_rate: 12 }]);
  await db.query(
    "update properties set legal_name='Aurora Media AB', org_number='559272-0220', vat_number='SE559272022001', legal_address='Ljungsbro' where id=$1",
    [pid],
  );
});

it("rejects malformed organisation or VAT numbers and unknown VAT rates", async () => {
  for (const patch of [
    "org_number='5592720'",
    "vat_number='SE55927202200'",
    "vat_number='se559272022001'",
    "accommodation_vat_rate=6",
  ])
    await expect(db.query(`update properties set ${patch} where id=$1`, [pid])).rejects.toThrow(
      /properties_receipt_details_check/,
    );
});
