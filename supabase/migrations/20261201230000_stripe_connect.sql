-- Stripe Connect: a place can take guest card payments into its own Stripe
-- account. StayBoost creates each charge directly on that account (the
-- Stripe-Account header), so the money never passes through StayBoost.
-- Only the server writes these rows; owners can read their own.
create table if not exists public.stripe_accounts (
  property_id uuid primary key references public.properties(id) on delete cascade,
  stripe_account_id text not null unique check (stripe_account_id ~ '^acct_[A-Za-z0-9]+$'),
  livemode boolean not null,
  charges_enabled boolean not null default false,
  details_submitted boolean not null default false,
  payouts_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.stripe_accounts is
  'A place''s own Stripe account (Stripe Connect, full Stripe Dashboard). Guest card payments are charged directly on it. Written only by the stripe-connect functions.';

alter table public.stripe_accounts enable row level security;
revoke all on public.stripe_accounts from anon, authenticated;
grant select on public.stripe_accounts to authenticated;
grant select, insert, update, delete on public.stripe_accounts to service_role;

drop policy if exists "Owners read their place's Stripe account" on public.stripe_accounts;
create policy "Owners read their place's Stripe account"
  on public.stripe_accounts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.properties p
      where p.id = stripe_accounts.property_id
        and p.owner_id = (select auth.uid())
    )
  );

-- The account a booking's Stripe payment lives on. null = StayBoost's own
-- account (the one place set up with STRIPE_PROPERTY_ID).
alter table public.bookings add column if not exists stripe_account_id text;
alter table public.bookings drop constraint if exists bookings_stripe_account_id_format;
alter table public.bookings
  add constraint bookings_stripe_account_id_format
  check (stripe_account_id is null or stripe_account_id ~ '^acct_[A-Za-z0-9]+$');

comment on column public.bookings.stripe_account_id is
  'The place''s own Stripe account the payment was made on. null = StayBoost''s own account. Set by booking-engine before checkout and never changed.';

-- Same rule as before, now also covering the Stripe account.
create or replace function public.protect_payment_lifecycle_from_clients()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  request_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if current_user <> 'authenticated' and request_role <> 'authenticated' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.payment_status <> 'none'
       or new.payment_method <> 'none'
       or new.payment_amount is not null
       or new.payment_ref is not null
       or new.payment_expires_at is not null
       or new.stripe_session_id is not null
       or new.stripe_account_id is not null
       or new.payment_refund_amount is not null
       or new.guest_cancelled_at is not null then
      raise exception 'payment_lifecycle_server_only' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.payment_status is distinct from old.payment_status
     or new.payment_method is distinct from old.payment_method
     or new.payment_amount is distinct from old.payment_amount
     or new.payment_ref is distinct from old.payment_ref
     or new.payment_expires_at is distinct from old.payment_expires_at
     or new.stripe_session_id is distinct from old.stripe_session_id
     or new.stripe_account_id is distinct from old.stripe_account_id
     or new.payment_paid_at is distinct from old.payment_paid_at
     or new.payment_refund_requested_at is distinct from old.payment_refund_requested_at
     or new.payment_refunded_at is distinct from old.payment_refunded_at
     or new.payment_expired_at is distinct from old.payment_expired_at
     or new.stripe_payment_intent_id is distinct from old.stripe_payment_intent_id
     or new.stripe_refund_id is distinct from old.stripe_refund_id
     or new.payment_refund_amount is distinct from old.payment_refund_amount
     or new.guest_cancelled_at is distinct from old.guest_cancelled_at
     or (old.payment_status = 'pending' and new.status is distinct from old.status) then
    raise exception 'payment_lifecycle_server_only' using errcode = '42501';
  end if;

  return new;
end;
$$;
