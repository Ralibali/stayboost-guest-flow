-- Only subscriptions sold under the optional SMS agreement receive this marker.
alter table public.account_subscriptions add column sms_terms text
  check (sms_terms is null or sms_terms in ('optional_2sek_v1','unavailable'));

-- An immutable snapshot preserves pre-launch properties even if they had no subscription.
-- Matching both IDs prevents a new owner inheriting the old owner's entitlement.
create table public.sms_legacy_properties (
  property_id uuid primary key references public.properties(id) on delete cascade,
  owner_id uuid not null
);
insert into public.sms_legacy_properties select id, owner_id from public.properties;
create index sms_legacy_owner on public.sms_legacy_properties(owner_id);

create table public.sms_billing_consents (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  subscription_id text not null,
  enabled boolean not null,
  terms text not null default 'optional_2sek_v1' check (terms='optional_2sek_v1'),
  unit_amount_ore integer not null default 200 check (unit_amount_ore=200),
  accepted_at timestamptz not null default clock_timestamp()
);
create index sms_contract_consent on public.sms_billing_consents(owner_id, subscription_id, id desc);

-- These rows contain billing identities and provider receipt IDs, never a phone number or SMS text.
-- They survive a deleted booking/queue entry so a confirmed charge remains attributable to its contract.
create table public.sms_usage (
  attempt_id uuid primary key,
  booking_id uuid not null,
  template_id uuid not null,
  owner_id uuid not null,
  customer_id text not null,
  subscription_id text not null,
  consent_id bigint not null references public.sms_billing_consents(id),
  state text not null default 'dispatch' check (state in ('dispatch','awaiting_delivery','delivered','no_charge')),
  provider_id text unique,
  dispatched_at timestamptz not null default clock_timestamp(),
  check_after timestamptz not null default clock_timestamp(),
  delivered_at timestamptz,
  batch_id uuid
);
create unique index sms_one_receipted_message on public.sms_usage(booking_id,template_id)
  where state in ('awaiting_delivery','delivered');
create index sms_next_receipt on public.sms_usage(check_after) where state='awaiting_delivery';
create index sms_unbilled on public.sms_usage(subscription_id,delivered_at) where state='delivered' and batch_id is null;

alter table public.sms_legacy_properties enable row level security;
alter table public.sms_billing_consents enable row level security;
alter table public.sms_usage enable row level security;
revoke all on public.sms_legacy_properties,public.sms_billing_consents,public.sms_usage from public,anon,authenticated,service_role;
revoke all on sequence public.sms_billing_consents_id_seq from public,anon,authenticated,service_role;
grant select on public.sms_usage to service_role;

create function public.get_owner_sms_billing() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); sub public.account_subscriptions; consent public.sms_billing_consents;
  mode text:='unavailable'; count_unbilled bigint:=0;
begin
  if actor is null then raise exception 'authentication_required'; end if;
  select * into sub from public.account_subscriptions where owner_id=actor;
  if sub.status in ('active','trialing') and sub.stripe_subscription_id is not null and sub.stripe_customer_id is not null then
    if sub.sms_terms='optional_2sek_v1' then mode:='optional'; elsif sub.sms_terms is null then mode:='included'; end if;
  end if;
  if mode='optional' then
    select * into consent from public.sms_billing_consents where owner_id=actor and subscription_id=sub.stripe_subscription_id order by id desc limit 1;
  end if;
  select count(*) into count_unbilled from public.sms_usage u
    where u.owner_id=actor and u.subscription_id=sub.stripe_subscription_id and u.state='delivered' and (u.batch_id is null or exists(select from public.sms_invoice_batches b where b.id=u.batch_id and b.state in ('pending','review')));
  return jsonb_build_object('mode',mode,'contract_id',sub.stripe_subscription_id,'enabled',
    mode='included' or (mode='optional' and coalesce(consent.enabled,false)),
    'unit_amount_ore',200,'confirmed_unbilled_count',count_unbilled);
end $$;

create function public.set_owner_sms_billing(p_enabled boolean,p_unit_amount_ore integer,p_expected_owner_id uuid,p_expected_contract_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); sub public.account_subscriptions; previous boolean;
begin
  if actor is null or actor is distinct from p_expected_owner_id then raise exception 'owner_changed'; end if;
  if p_unit_amount_ore is distinct from 200 or p_enabled is null then raise exception 'sms_terms_changed'; end if;
  select * into sub from public.account_subscriptions where owner_id=actor for update;
  if not found or sub.status not in ('active','trialing') or sub.sms_terms is distinct from 'optional_2sek_v1'
      or sub.stripe_subscription_id is null or sub.stripe_customer_id is null
      or sub.stripe_subscription_id is distinct from p_expected_contract_id then raise exception 'sms_contract_changed'; end if;
  select enabled into previous from public.sms_billing_consents where owner_id=actor and subscription_id=sub.stripe_subscription_id order by id desc limit 1;
  if coalesce(previous,false) is distinct from p_enabled then
    insert into public.sms_billing_consents(owner_id,subscription_id,enabled) values(actor,sub.stripe_subscription_id,p_enabled);
  end if;
  return public.get_owner_sms_billing();
end $$;
revoke all on function public.get_owner_sms_billing(),public.set_owner_sms_billing(boolean,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.get_owner_sms_billing(),public.set_owner_sms_billing(boolean,integer,uuid,text) to authenticated;

-- The existing dispatch RPC checks FOUND after moving claimed -> started. The trigger cancels an
-- unauthorised queue entry and suppresses that update; even an older worker receives no payload.
create function public.guard_sms_dispatch() returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid; sub public.account_subscriptions; consent public.sms_billing_consents;
begin
  select owner_id into actor from public.properties where id=new.property_id for share;
  select * into sub from public.account_subscriptions where owner_id=actor for share;
  if sub.sms_terms='optional_2sek_v1' then
    if sub.status in ('active','trialing') and sub.stripe_customer_id is not null and sub.stripe_subscription_id is not null then
      select * into consent from public.sms_billing_consents where owner_id=actor and subscription_id=sub.stripe_subscription_id order by id desc limit 1;
      if consent.enabled then
        insert into public.sms_usage(attempt_id,booking_id,template_id,owner_id,customer_id,subscription_id,consent_id)
          values(new.id,new.booking_id,new.template_id,actor,sub.stripe_customer_id,sub.stripe_subscription_id,consent.id);
        return new;
      end if;
    end if;
  elsif sub.sms_terms is null and ((sub.status in ('active','trialing') and sub.stripe_subscription_id is not null)
    or exists(select from public.sms_legacy_properties where property_id=new.property_id and owner_id=actor)) then
    return new;
  end if;
  update public.scheduled_messages set status='cancelled',error='SMS är inte aktiverat för anläggningens abonnemang.'
    where id=new.message_id and status='pending';
  return null;
end $$;
create trigger guard_sms_dispatch before update of state on public.scheduled_message_delivery_attempts
  for each row when(new.channel='sms' and old.state='claimed' and new.state='started') execute function public.guard_sms_dispatch();

create function public.remember_sms_receipt() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.state='accepted' and new.provider_id ~ '^s[0-9a-f]{32}$' then
    update public.sms_usage set state='awaiting_delivery',provider_id=new.provider_id where attempt_id=new.id and state='dispatch';
  elsif new.state in ('accepted','rejected','aborted') then
    update public.sms_usage set state='no_charge' where attempt_id=new.id and state='dispatch';
  end if;
  return new;
end $$;
create trigger remember_sms_receipt after update of state on public.scheduled_message_delivery_attempts
  for each row when(new.channel='sms' and old.state is distinct from new.state) execute function public.remember_sms_receipt();

-- An explicit change to a metered contract supersedes historical property allowances.
create function public.retire_sms_allowance() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from public.sms_legacy_properties where owner_id=new.owner_id;
  return new;
end $$;
create trigger retire_sms_allowance after insert or update of sms_terms on public.account_subscriptions
  for each row when(new.sms_terms is not null) execute function public.retire_sms_allowance();
revoke all on function public.guard_sms_dispatch(),public.remember_sms_receipt(),public.retire_sms_allowance() from public,anon,authenticated;

-- One immutable aggregated line per renewal invoice. An interrupted Stripe request can
-- be recovered from the same invoice without transferring usage between contracts.
create table public.sms_invoice_batches (
  id uuid primary key default gen_random_uuid(),
  invoice_id text unique not null,
  owner_id uuid not null, customer_id text not null, subscription_id text not null,
  tax_rate text not null,
  quantity integer not null check(quantity>0),
  created_at timestamptz not null default clock_timestamp(),
  retry_at timestamptz not null default clock_timestamp(),
  state text not null default 'pending' check(state in ('pending','posted','closed','review')),
  stripe_item_id text unique,
  check((state='posted') = (stripe_item_id is not null))
);
alter table public.sms_usage add foreign key(batch_id) references public.sms_invoice_batches(id);
alter table public.sms_invoice_batches enable row level security;
revoke all on public.sms_invoice_batches from public,anon,authenticated,service_role;
grant select on public.sms_invoice_batches to service_role;

-- Claim one concurrent group at a time. Advance its clocks before calling a network API. An unavailable account cannot
-- starve other owners. A failed worker becomes eligible on a later cron tick.
create function public.due_sms_invoice_accounts() returns table(owner_id uuid, customer_id text, subscription_id text)
language sql volatile security definer set search_path='' as $$
  with due as materialized (
    select u.owner_id,u.customer_id,u.subscription_id,min(u.check_after) as next_check from public.sms_usage u
    where u.state='delivered' and u.batch_id is null and u.check_after<=clock_timestamp()
    group by u.owner_id,u.customer_id,u.subscription_id order by next_check limit 4
  ), advanced as (
    update public.sms_usage u set check_after=clock_timestamp()+interval '10 minutes' from due d
    where u.state='delivered' and u.batch_id is null and u.subscription_id=d.subscription_id
      and u.owner_id=d.owner_id and u.customer_id=d.customer_id returning u.attempt_id
  ) select d.owner_id,d.customer_id,d.subscription_id from due d;
$$;

create function public.prepare_sms_invoice_batch(p_owner_id uuid,p_customer_id text,p_subscription_id text,
  p_invoice_id text,p_invoice_created timestamptz,p_tax_rate text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare batch public.sms_invoice_batches; eligible uuid[];
begin
  if p_invoice_id !~ '^in_[A-Za-z0-9_]+$' or p_tax_rate !~ '^txr_[A-Za-z0-9_]+$' or p_invoice_created>clock_timestamp()+interval '1 minute' then
    raise exception 'invalid_sms_invoice';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sms-invoice:'||p_subscription_id,0));
  select * into batch from public.sms_invoice_batches where invoice_id=p_invoice_id;
  if found then
    if batch.owner_id<>p_owner_id or batch.customer_id<>p_customer_id or batch.subscription_id<>p_subscription_id then raise exception 'sms_invoice_binding_changed'; end if;
    return null;
  end if;
  select array_agg(attempt_id) into eligible from (select attempt_id from public.sms_usage
    where owner_id=p_owner_id and customer_id=p_customer_id and subscription_id=p_subscription_id and state='delivered'
      and batch_id is null and delivered_at <= p_invoice_created for update) eligible_rows;
  if coalesce(cardinality(eligible),0)=0 then return null; end if;
  insert into public.sms_invoice_batches(invoice_id,owner_id,customer_id,subscription_id,tax_rate,quantity)
    values(p_invoice_id,p_owner_id,p_customer_id,p_subscription_id,p_tax_rate,cardinality(eligible)) returning * into batch;
  update public.sms_usage set batch_id=batch.id where attempt_id=any(eligible);
  return to_jsonb(batch);
end $$;

create function public.finish_sms_invoice_batch(p_batch_id uuid,p_state text,p_item_id text default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare batch public.sms_invoice_batches;
begin
  select * into strict batch from public.sms_invoice_batches where id=p_batch_id for update;
  if p_state not in ('closed','posted','review') or (p_state='posted') is distinct from (p_item_id is not null) then
    raise exception 'invalid_sms_invoice_result';
  end if;
  if batch.state<>'pending' then return batch.state=p_state and batch.stripe_item_id is not distinct from p_item_id; end if;
  update public.sms_invoice_batches set state=p_state,stripe_item_id=p_item_id where id=batch.id;
  -- The worker proved the invoice is final and has no matching item. Release those
  -- messages for the next regular invoice for the SAME subscription only.
  if p_state='closed' then update public.sms_usage set batch_id=null where batch_id=batch.id; end if;
  return true;
end $$;
revoke all on function public.due_sms_invoice_accounts(), public.prepare_sms_invoice_batch(uuid,text,text,text,timestamptz,text),
  public.finish_sms_invoice_batch(uuid,text,text) from public,anon,authenticated;
grant execute on function public.due_sms_invoice_accounts(), public.prepare_sms_invoice_batch(uuid,text,text,text,timestamptz,text),
  public.finish_sms_invoice_batch(uuid,text,text) to service_role;

create function public.due_sms_receipts() returns table(attempt_id uuid,provider_id text,dispatched_at timestamptz)
language sql security definer set search_path='' as $$
  with due as (select u.attempt_id from public.sms_usage u where u.state='awaiting_delivery' and u.check_after<=clock_timestamp()
    order by u.check_after limit 6 for update skip locked)
  update public.sms_usage u set check_after=clock_timestamp()+ case when u.dispatched_at<clock_timestamp()-interval '1 day' then interval '1 hour' else interval '5 minutes' end
    from due where u.attempt_id=due.attempt_id returning u.attempt_id,u.provider_id,u.dispatched_at;
$$;
create function public.settle_sms_receipt(p_attempt_id uuid,p_provider_id text,p_delivered boolean) returns void
language sql security definer set search_path='' as $$
  update public.sms_usage set state=case when p_delivered then 'delivered' else 'no_charge' end,
    delivered_at=case when p_delivered then clock_timestamp() end,check_after=clock_timestamp()
    where attempt_id=p_attempt_id and provider_id=p_provider_id and state='awaiting_delivery';
$$;
create function public.due_sms_invoice_batches() returns setof public.sms_invoice_batches
language sql security definer set search_path='' as $$
  with due as (select b.id from public.sms_invoice_batches b where b.state='pending' and b.retry_at<=clock_timestamp()
    order by b.retry_at limit 4 for update skip locked)
  update public.sms_invoice_batches b set retry_at=clock_timestamp()+interval '5 minutes'
    from due where b.id=due.id returning b.*;
$$;
revoke all on function public.due_sms_receipts(),public.settle_sms_receipt(uuid,text,boolean),public.due_sms_invoice_batches() from public,anon,authenticated;
grant execute on function public.due_sms_receipts(),public.settle_sms_receipt(uuid,text,boolean),public.due_sms_invoice_batches() to service_role;
