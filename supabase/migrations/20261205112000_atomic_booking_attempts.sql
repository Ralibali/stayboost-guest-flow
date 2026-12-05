-- Count and reserve one public booking attempt inside the same transaction.
create index if not exists booking_attempts_created_idx on public.booking_attempts(created_at);

create or replace function public.consume_booking_attempt(p_ip_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  current_time_utc timestamptz;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid attempt identifier' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('booking-attempt:' || p_ip_hash, 0));
  current_time_utc := clock_timestamp();
  delete from public.booking_attempts where id in (
    select id from public.booking_attempts where created_at < current_time_utc - interval '24 hours'
    order by created_at limit 50 for update skip locked
  );
  if (select count(*) from public.booking_attempts
      where ip_hash = p_ip_hash and created_at >= current_time_utc - interval '15 minutes') >= 12 then
    return false;
  end if;
  insert into public.booking_attempts(ip_hash, created_at) values (p_ip_hash, current_time_utc);
  return true;
end;
$$;
revoke all on function public.consume_booking_attempt(text) from public, anon, authenticated;
grant execute on function public.consume_booking_attempt(text) to service_role;
