-- One tap to check a guest in or out from the bookings list or the day view,
-- without sending the rest of the booking back. Owner rights come from RLS
-- (security invoker); the expected timestamp stops a tap from overwriting a
-- change someone made meanwhile, and the booking triggers still refuse
-- changes to cancelled bookings.
create or replace function public.admin_set_stay_status(
  p_booking_id uuid, p_expected_updated_at timestamptz, p_stay_status text
) returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare b public.bookings%rowtype; changed_at timestamptz;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_stay_status is null or p_stay_status not in ('expected','checked_in','checked_out','no_show') then
    raise exception 'invalid_booking_details';
  end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking_not_found' using errcode = '42501'; end if;
  if p_expected_updated_at is null or b.updated_at is distinct from p_expected_updated_at then
    raise exception 'stale_booking';
  end if;
  update public.bookings set stay_status = p_stay_status where id = b.id
    returning updated_at into changed_at;
  return changed_at;
end $$;
revoke all on function public.admin_set_stay_status(uuid,timestamptz,text) from public, anon;
grant execute on function public.admin_set_stay_status(uuid,timestamptz,text) to authenticated;
