-- Stripe Connect for a place that already has a Stripe account. The owner
-- signs in to Stripe and approves StayBoost (Stripe Connect OAuth); guest
-- payments then go into that very account.

-- How the account came to StayBoost: created for the place through Stripe's
-- onboarding, or an existing account the owner linked.
alter table public.stripe_accounts
  add column if not exists connected_via text not null default 'created';
alter table public.stripe_accounts drop constraint if exists stripe_accounts_connected_via_check;
alter table public.stripe_accounts
  add constraint stripe_accounts_connected_via_check check (connected_via in ('created', 'oauth'));

-- One row per attempt to link an existing account. The state goes to Stripe
-- and comes back once; the finish token goes only to the browser that came
-- back from Stripe, and only the owner who started can use it. Server only.
create table if not exists public.stripe_oauth_requests (
  id uuid primary key default gen_random_uuid(),
  state text not null unique check (state ~ '^[a-f0-9]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  returned_at timestamptz,
  stripe_account_id text check (stripe_account_id is null or stripe_account_id ~ '^acct_[A-Za-z0-9]+$'),
  livemode boolean,
  error text,
  finish_token text unique check (finish_token is null or finish_token ~ '^[a-f0-9]{64}$'),
  finished_at timestamptz
);

comment on table public.stripe_oauth_requests is
  'Attempts to link an existing Stripe account (Stripe Connect OAuth). Written only by the stripe-connect and stripe-connect-oauth functions.';

alter table public.stripe_oauth_requests enable row level security;
revoke all on public.stripe_oauth_requests from anon, authenticated;
grant select, insert, update, delete on public.stripe_oauth_requests to service_role;
