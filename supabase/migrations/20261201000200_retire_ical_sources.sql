-- Retain historical source bindings after a channel is permanently disconnected.
alter table public.ical_sources add column retired_at timestamptz;
alter table public.ical_sources add constraint retired_sources_are_paused
  check (retired_at is null or paused);

create or replace function public.require_fresh_ical_for_direct_booking()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_now timestamptz;
begin
  -- Payment completion and other changes to an existing hold must remain possible
  -- when a calendar subsequently goes stale. Reopening/moving a hold is new inventory.
  if new.source <> 'direct' or new.status <> 'confirmed' or new.unit_id is null then return new; end if;
  if tg_op = 'UPDATE' and row(new.property_id,new.unit_id,new.checkin_date,new.checkout_date,new.status,new.source)
    is not distinct from row(old.property_id,old.unit_id,old.checkin_date,old.checkout_date,old.status,old.source)
  then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('property-inventory:' || new.property_id::text, 0));
  v_now := clock_timestamp();
  if exists (
    select 1 from public.ical_sources s
    where s.retired_at is null and s.property_id=new.property_id and s.unit_id=new.unit_id
      and (s.paused or s.consecutive_failures <> 0 or s.last_success_at is null
        or not isfinite(s.last_success_at) or s.last_success_at > v_now
        or s.last_success_at < v_now - interval '20 minutes')
  ) then raise exception 'ical_sync_required' using errcode='P0001'; end if;
  return new;
end;
$$;
