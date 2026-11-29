-- Create the owner's first property, its default templates and all units together.
create function public.complete_owner_onboarding(p_property jsonb, p_units jsonb)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  property_id uuid;
  arrival text := coalesce(nullif(p_property->>'checkin_time', ''), '15:00');
  departure text := coalesce(nullif(p_property->>'checkout_time', ''), '11:00');
begin
  if actor is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Replaying a successful request, including from a second tab, reopens the
  -- same property the dashboard selects. Existing properties are never edited.
  perform pg_advisory_xact_lock(hashtextextended('owner-onboarding:' || actor::text, 0));
  select p.id into property_id from public.properties p
    where p.owner_id = actor order by p.created_at, p.id limit 1;
  if found then return property_id; end if;

  if jsonb_typeof(p_property) is distinct from 'object'
    or coalesce(length(btrim(p_property->>'name')), 0) not between 2 and 250
    or arrival !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or departure !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or jsonb_typeof(p_units) is distinct from 'array' then
    raise exception 'invalid_onboarding' using errcode = '22023';
  end if;
  if jsonb_array_length(p_units) = 0 or exists (
    select 1 from jsonb_array_elements(p_units) as u
    where jsonb_typeof(u) is distinct from 'object'
       or coalesce(length(btrim(u->>'name')), 0) not between 1 and 250
       or coalesce(u->>'max_guests','') !~ '^([1-9]|1[0-9]|20)$'
  ) then
    raise exception 'invalid_onboarding' using errcode = '22023';
  end if;

  insert into public.properties(owner_id, name, booking_enabled, checkin_time, checkout_time,
    wifi_name, wifi_password, directions, house_rules, contact_phone, review_url)
  values (actor, btrim(p_property->>'name'), false, arrival, departure,
    nullif(p_property->>'wifi_name',''), nullif(p_property->>'wifi_password',''),
    nullif(p_property->>'directions',''), nullif(p_property->>'house_rules',''),
    nullif(p_property->>'contact_phone',''), nullif(p_property->>'review_url',''))
  returning id into property_id;

  insert into public.units(property_id, name, max_guests, description, door_code, sort_order)
  select property_id, btrim(u->>'name'), (u->>'max_guests')::integer,
    nullif(btrim(u->>'description'),''), nullif(btrim(u->>'door_code'),''), position - 1
  from jsonb_array_elements(p_units) with ordinality as input(u, position);
  return property_id;
end;
$$;

revoke all on function public.complete_owner_onboarding(jsonb, jsonb) from public, anon, service_role;
grant execute on function public.complete_owner_onboarding(jsonb, jsonb) to authenticated;
