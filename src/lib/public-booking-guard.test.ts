import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { isPublicFeedAddress } from "../../supabase/functions/_shared/calendar-transport";

it("admits twelve attempts in the same window and isolates customer counters", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table public.booking_attempts(id bigint generated always as identity primary key, ip_hash text not null, created_at timestamptz not null default now());
    `);
    const sql = readFileSync(
      new URL(
        "../../supabase/migrations/20261205112000_atomic_booking_attempts.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await db.exec(sql);
    const consume = async (hash: string) =>
      (
        await db.query<{ allowed: boolean }>("select consume_booking_attempt($1) as allowed", [
          hash,
        ])
      ).rows[0].allowed;
    const first = "a".repeat(64);
    for (let index = 0; index < 12; index++) expect(await consume(first)).toBe(true);
    expect(await consume(first)).toBe(false);
    expect(await consume("b".repeat(64))).toBe(true);
    await db.exec("update booking_attempts set created_at = now() - interval '16 minutes'");
    expect(await consume(first)).toBe(true);
  } finally {
    await db.close();
  }
});

it("recognizes public internet destinations and rejects special-use ranges", () => {
  expect(isPublicFeedAddress("1.1.1.1")).toBe(true);
  expect(isPublicFeedAddress("2606:4700:4700::1111")).toBe(true);
  expect(isPublicFeedAddress("192.0.2.1")).toBe(false);
  expect(isPublicFeedAddress("::1")).toBe(false);
  expect(isPublicFeedAddress("not-an-address")).toBe(false);
});
