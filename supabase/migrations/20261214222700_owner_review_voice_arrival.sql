-- Additive, no changes to bookings, inventory, rates or previous guest data.
create table public.property_voice_drafts (
  property_id uuid primary key references public.properties(id) on delete cascade,
  config jsonb not null check (jsonb_typeof(config)='object' and octet_length(config::text)<65536),
  updated_at timestamptz not null default now()
);
alter table public.property_voice_drafts enable row level security;
revoke all on public.property_voice_drafts from public, anon, authenticated;
grant select,insert,update on public.property_voice_drafts to authenticated;
create policy manage_own_voice_drafts on public.property_voice_drafts for all to authenticated
using (exists(select from public.properties p where p.id=property_id and p.owner_id=(select auth.uid())))
with check (exists(select from public.properties p where p.id=property_id and p.owner_id=(select auth.uid())));

-- Only repeated missing, unpaid placeholders from a retired feed are reviewable.
-- A surviving event on the same feed must still block the exact same nights.
create view public.ical_duplicate_candidates with (security_invoker=true) as
select b.id as booking_id,b.property_id
from public.bookings b
join public.properties p on p.id=b.property_id and p.owner_id=(select auth.uid())
join public.ical_sources i on i.id=b.ical_source_id and i.property_id=b.property_id and i.unit_id=b.unit_id
where i.retired_at is not null and b.source='ical' and b.status='confirmed'
  and b.stay_status='expected' and b.payment_status='none'
  and b.ical_missing_since is not null and b.ical_missing_count>=2
  and b.guest_email is null and b.guest_phone is null and b.payment_ref is null
  and coalesce(b.payment_amount,0)=0 and b.stripe_session_id is null and b.stripe_payment_intent_id is null
  and b.source_booking_record_id is null and b.source_accommodation_record_id is null
  and exists (
    select from public.bookings k where k.property_id=b.property_id and k.id<>b.id
      and k.unit_id=b.unit_id and k.source='ical' and k.ical_source_id=b.ical_source_id
      and k.status='confirmed' and k.ical_missing_since is null
      and k.checkin_date=b.checkin_date and k.checkout_date=b.checkout_date
  );
revoke all on public.ical_duplicate_candidates from public, anon, authenticated;
grant select on public.ical_duplicate_candidates to authenticated;
create table public.ical_duplicate_marks (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  marked_at timestamptz not null default now()
);
create index ical_duplicate_marks_property on public.ical_duplicate_marks(property_id);
alter table public.ical_duplicate_marks enable row level security;
revoke all on public.ical_duplicate_marks from public, anon, authenticated;
grant select,insert,delete on public.ical_duplicate_marks to authenticated;
create policy owner_reads_marks on public.ical_duplicate_marks for select to authenticated
using (exists(select from public.properties p where p.id=property_id and p.owner_id=(select auth.uid())));
create policy owner_restores_marks on public.ical_duplicate_marks for delete to authenticated
using (exists(select from public.properties p where p.id=property_id and p.owner_id=(select auth.uid())));
create policy owner_reviews_missing on public.ical_duplicate_marks for insert to authenticated
with check (exists(select from public.ical_duplicate_candidates c
  where c.booking_id=ical_duplicate_marks.booking_id and c.property_id=ical_duplicate_marks.property_id));
create view public.ical_duplicate_review with (security_invoker=true) as
select c.booking_id,c.property_id,m.marked_at is not null as marked
from public.ical_duplicate_candidates c left join public.ical_duplicate_marks m using(booking_id,property_id);
revoke all on public.ical_duplicate_review from public, anon, authenticated;
grant select on public.ical_duplicate_review to authenticated;

-- The guest can only notify the host. No door access, payment or stay state changes.
create table public.guest_arrival_notices (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  arrival_day date not null,
  reported_at timestamptz not null default now()
);
create index guest_arrival_notices_property_day on public.guest_arrival_notices(property_id,arrival_day);
alter table public.guest_arrival_notices enable row level security;
revoke all on public.guest_arrival_notices from public, anon, authenticated;
grant select on public.guest_arrival_notices to authenticated;
create policy owner_reads_arrivals on public.guest_arrival_notices for select to authenticated
using (exists(select from public.properties p where p.id=property_id and p.owner_id=(select auth.uid())));
create function public.report_guest_arrival(p_token text) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  b record;
  today date := (now() at time zone 'Europe/Stockholm')::date;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{24}$' then return false; end if;
  select id, property_id, checkin_date into b from public.bookings
    where guest_token=p_token and status='confirmed' and stay_status='expected'
      and checkin_date=today and checkout_date>today and unit_id is not null
      and payment_status in ('none','paid')
      and (coalesce(external_id,'') not like 'sirvoy-csv:%' or payment_status='paid')
      and source <> 'ical'
    for share;
  if not found then return false; end if;
  insert into public.guest_arrival_notices(booking_id,property_id,arrival_day)
  values (b.id,b.property_id,b.checkin_date)
  on conflict (booking_id) do update set property_id=excluded.property_id,
     arrival_day=excluded.arrival_day,reported_at=now()
  where guest_arrival_notices.arrival_day<>excluded.arrival_day;
  return true;
end;
$$;
revoke all on function public.report_guest_arrival(text) from public, anon, authenticated;
grant execute on function public.report_guest_arrival(text) to service_role;
grant select on public.guest_arrival_notices to service_role;
