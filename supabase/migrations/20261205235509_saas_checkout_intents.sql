-- One durable Checkout attempt per owner. Stripe requests are frozen before
-- leaving the database, so retries and competing plan choices share one key.
create table public.saas_checkout_intents (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  attempt_id uuid not null unique,
  stripe_customer_id text not null check (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  request_body text not null check (length(request_body) between 1 and 24000),
  expires_at timestamptz not null,
  stripe_session_id text unique check (stripe_session_id ~ '^cs_[A-Za-z0-9_]+$'),
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);

alter table public.saas_checkout_intents enable row level security;
revoke all on public.saas_checkout_intents from public, anon, authenticated, service_role;
grant select on public.saas_checkout_intents to service_role;

-- A replacement is admitted only after the server verified the old Stripe
-- session is closed. An unresolved attempt can only be replaced after its
-- frozen expiry: a stale worker can no longer create a payable session then.
create function public.claim_saas_checkout(
  p_owner_id uuid,
  p_attempt_id uuid,
  p_customer_id text,
  p_request_body text,
  p_expires_at timestamptz,
  p_expected_attempt_id uuid default null,
  p_closed_session_id text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare current_attempt public.saas_checkout_intents;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('saas-checkout:' || p_owner_id::text, 0)
  );
  select * into current_attempt from public.saas_checkout_intents
    where owner_id = p_owner_id for update;

  if found then
    if p_expected_attempt_id is null or current_attempt.attempt_id <> p_expected_attempt_id then
      return to_jsonb(current_attempt);
    end if;
    if current_attempt.stripe_session_id is not null then
      if p_closed_session_id is distinct from current_attempt.stripe_session_id then
        raise exception 'checkout_not_closed';
      end if;
    elsif current_attempt.expires_at > clock_timestamp() or p_closed_session_id is not null then
      raise exception 'checkout_not_closed';
    end if;
  elsif p_expected_attempt_id is not null then
    raise exception 'checkout_changed';
  end if;

  if p_expires_at < clock_timestamp() + interval '30 minutes'
    or p_expires_at > clock_timestamp() + interval '24 hours' then
    raise exception 'invalid_checkout_expiry';
  end if;

  insert into public.saas_checkout_intents
    (owner_id, attempt_id, stripe_customer_id, request_body, expires_at)
  values (p_owner_id, p_attempt_id, p_customer_id, p_request_body, p_expires_at)
  on conflict (owner_id) do update set
    attempt_id = excluded.attempt_id,
    stripe_customer_id = excluded.stripe_customer_id,
    request_body = excluded.request_body,
    expires_at = excluded.expires_at,
    stripe_session_id = null,
    created_at = now()
  returning * into current_attempt;
  return to_jsonb(current_attempt);
end $$;

create function public.bind_saas_checkout(p_owner_id uuid, p_attempt_id uuid, p_session_id text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_session_id is null then raise exception 'invalid_checkout_session'; end if;
  update public.saas_checkout_intents set stripe_session_id = p_session_id
  where owner_id = p_owner_id and attempt_id = p_attempt_id
    and (stripe_session_id is null or stripe_session_id = p_session_id);
  return found;
end $$;

revoke all on function public.claim_saas_checkout(uuid, uuid, text, text, timestamptz, uuid, text)
  from public, anon, authenticated;
revoke all on function public.bind_saas_checkout(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.claim_saas_checkout(uuid, uuid, text, text, timestamptz, uuid, text)
  to service_role;
grant execute on function public.bind_saas_checkout(uuid, uuid, text)
  to service_role;

comment on table public.saas_checkout_intents is
  'Server-only frozen Stripe Checkout attempts. New choices replace only a verified closed attempt; no guest-payment state.';
