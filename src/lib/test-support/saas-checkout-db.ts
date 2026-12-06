import { readFileSync } from "node:fs";

export const SAAS_OWNER = "00000000-0000-4000-8000-000000000001";
export const SAAS_OTHER_OWNER = "00000000-0000-4000-8000-000000000002";
export const ATTEMPT_A = "10000000-0000-4000-8000-000000000001";
export const ATTEMPT_B = "10000000-0000-4000-8000-000000000002";
export const ATTEMPT_C = "10000000-0000-4000-8000-000000000003";
export const saasCheckoutMigration = () =>
  readFileSync(
    new URL(
      "../../../supabase/migrations/20261205235509_saas_checkout_intents.sql",
      import.meta.url,
    ),
    "utf8",
  );

export const saasCheckoutFixture = () => `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key);
  insert into auth.users values('${SAAS_OWNER}'),('${SAAS_OTHER_OWNER}');
  grant usage on schema public,auth to anon,authenticated,service_role;
`;

export function checkoutClaimSql(
  attempt = ATTEMPT_A,
  expected: string | null = null,
  closedSession: string | null = null,
  owner = SAAS_OWNER,
) {
  return `select public.claim_saas_checkout(
    '${owner}', '${attempt}', 'cus_owner', 'frozen-${attempt}',
    clock_timestamp() + interval '23 hours',
    ${expected ? `'${expected}'` : "null"}, ${closedSession ? `'${closedSession}'` : "null"}
  )->>'attempt_id' as attempt_id;`;
}
