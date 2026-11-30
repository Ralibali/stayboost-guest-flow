-- A guest's own check-in on the property website, reported by its server
-- through the operations-checkin function. Only a confirmed stay that is still
-- expected and includes the given day is checked in; every other booking is
-- left as it is, and the answer says why.
create or replace function public.website_check_in(
  p_property_id uuid, p_booking_ids uuid[], p_today date
) returns table(booking_id uuid, result text)
language plpgsql security invoker set search_path = '' as $$
begin
  if p_property_id is null or p_today is null or coalesce(cardinality(p_booking_ids), 0) = 0 then
    raise exception 'invalid_check_in';
  end if;
  if cardinality(p_booking_ids) > 20 then raise exception 'too_many_bookings'; end if;
  return query
  with targets as (
    select b.id, b.status, b.stay_status, b.checkin_date, b.checkout_date
    from public.bookings b
    where b.property_id = p_property_id and b.id = any(p_booking_ids)
    for update
  ), changed as (
    update public.bookings b set stay_status = 'checked_in'
    from targets t
    where b.id = t.id
      and t.status = 'confirmed'
      and coalesce(t.stay_status, 'expected') = 'expected'
      and t.checkin_date <= p_today
      and t.checkout_date >= p_today
    returning b.id
  )
  select t.id,
    case
      when c.id is not null then 'checked_in'
      when t.status <> 'confirmed' then 'not_confirmed'
      when coalesce(t.stay_status, 'expected') <> 'expected' then 'unchanged'
      else 'outside_stay'
    end
  from targets t left join changed c on c.id = t.id
  order by t.id;
end $$;

revoke all on function public.website_check_in(uuid, uuid[], date) from public, anon, authenticated;
grant execute on function public.website_check_in(uuid, uuid[], date) to service_role;
