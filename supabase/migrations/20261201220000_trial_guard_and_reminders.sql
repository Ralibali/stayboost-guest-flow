-- The free trial's end date is set by StayBoost, never by the owner: an owner
-- cannot move it with a direct update, and a place an owner creates always
-- starts with 30 days. Server code (service role) may still change it.
create or replace function private.guard_trial_end()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.trial_ends_at := now() + interval '30 days';
    elsif new.trial_ends_at is distinct from old.trial_ends_at then
      raise exception 'trial_end_read_only' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists properties_guard_trial_end on public.properties;
create trigger properties_guard_trial_end
  before insert or update of trial_ends_at on public.properties
  for each row execute function private.guard_trial_end();

-- One e-mail per place and reminder: a week before, the last day, and when
-- the booking page pauses.
create table if not exists public.trial_reminders (
  property_id uuid not null references public.properties(id) on delete cascade,
  kind text not null check (kind in ('7d', '1d', 'ended')),
  sent_at timestamptz not null default now(),
  primary key (property_id, kind)
);
alter table public.trial_reminders enable row level security;
revoke all on public.trial_reminders from anon, authenticated;
grant select, insert, delete on public.trial_reminders to service_role;
