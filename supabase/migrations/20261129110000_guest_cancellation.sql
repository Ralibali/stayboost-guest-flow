-- Guests cancel their own direct bookings under the property's published terms,
-- and a refund can return part of a payment (for example 50 % three to five
-- days before arrival). Additive: nothing changes until an owner turns
-- self-service on under Inställningar.

create or replace function public.cancellation_policy_valid(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or coalesce((
    jsonb_typeof(p) = 'object'
    and p->'version' = '1'::jsonb
    and jsonb_typeof(p->'tiers') = 'array'
    and jsonb_array_length(p->'tiers') between 1 and 6
    and not exists (
      select 1
      from jsonb_array_elements(p->'tiers') t
      where jsonb_typeof(t) <> 'object'
        or jsonb_typeof(t->'minDays') is distinct from 'number'
        or jsonb_typeof(t->'refundPercent') is distinct from 'number'
        or (t->>'minDays') !~ '^[0-9]{1,3}$'
        or (t->>'refundPercent') !~ '^[0-9]{1,3}$'
        or (t->>'minDays')::integer > 365
        or (t->>'refundPercent')::integer > 100
    )
    and (
      select count(distinct t->>'minDays') from jsonb_array_elements(p->'tiers') t
    ) = jsonb_array_length(p->'tiers')
    and (
      p->'protection' is null
      or p->'protection' = 'null'::jsonb
      or (
        jsonb_typeof(p->'protection') = 'object'
        and (p->'protection'->>'addonId')
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and jsonb_typeof(p->'protection'->'minDays') = 'number'
        and (p->'protection'->>'minDays') ~ '^[0-9]{1,3}$'
        and (p->'protection'->>'minDays')::integer <= 365
        and jsonb_typeof(p->'protection'->'refundFee') = 'boolean'
      )
    )
  ), false)
$$;

alter table public.properties
  add column if not exists cancellation_policy jsonb;

alter table public.properties
  drop constraint if exists properties_cancellation_policy_check;

alter table public.properties
  add constraint properties_cancellation_policy_check
  check (public.cancellation_policy_valid(cancellation_policy));

comment on column public.properties.cancellation_policy is
  'Guest self-cancellation terms: {version:1, tiers:[{minDays, refundPercent}], protection:{addonId, minDays, refundFee}|null}. null = guests contact the host to cancel. New bookings keep a copy in quote_snapshot.cancellationPolicy.';

alter table public.bookings
  add column if not exists payment_refund_amount integer,
  add column if not exists guest_cancelled_at timestamptz;

alter table public.bookings
  drop constraint if exists bookings_payment_refund_amount_check;

alter table public.bookings
  add constraint bookings_payment_refund_amount_check
  check (
    payment_refund_amount is null
    or (
      payment_refund_amount > 0
      and payment_amount is not null
      and payment_refund_amount < payment_amount
    )
  );

comment on column public.bookings.payment_refund_amount is
  'Whole SEK returned when a refund is only part of payment_amount. null = full refund. Fixed when the booking enters refund_pending.';
comment on column public.bookings.guest_cancelled_at is
  'When the guest cancelled on the guest page. null = not cancelled by the guest.';

-- Same rule as before, now also covering the refund amount and who cancelled.
create or replace function public.protect_payment_lifecycle_from_clients()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  request_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if request_role <> 'authenticated' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.payment_status <> 'none'
       or new.payment_method <> 'none'
       or new.payment_amount is not null
       or new.payment_ref is not null
       or new.payment_expires_at is not null
       or new.stripe_session_id is not null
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
