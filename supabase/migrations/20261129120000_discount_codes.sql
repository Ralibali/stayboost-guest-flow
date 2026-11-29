-- Discount codes for direct bookings. A code lowers the accommodation price
-- (percent or whole SEK). The booking engine checks it and prices the stay; the
-- database claims a use atomically when the booking is saved and gives it back
-- if the booking is cancelled or removed. Additive: nothing changes until an
-- owner creates a code under Pris & regler.

create table if not exists public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  kind text not null check (kind in ('percent', 'amount')),
  value integer not null check (value between 1 and 1000000 and (kind <> 'percent' or value <= 100)),
  valid_from date,
  valid_to date,
  min_nights integer check (min_nights is null or min_nights between 1 and 365),
  max_uses integer check (max_uses is null or max_uses between 1 and 100000),
  uses integer not null default 0 check (uses >= 0),
  active boolean not null default true,
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (property_id, code),
  check (valid_from is null or valid_to is null or valid_from <= valid_to)
);

comment on table public.discount_codes is
  'Codes guests enter on the booking page. valid_from/valid_to are booking dates at the property; uses counts confirmed bookings.';

alter table public.discount_codes enable row level security;

drop policy if exists "owner manages discount codes" on public.discount_codes;
create policy "owner manages discount codes" on public.discount_codes
  for all using (public.owns_property(property_id))
  with check (public.owns_property(property_id));

grant select, insert, update, delete on public.discount_codes to authenticated;
revoke all on public.discount_codes from anon;

alter table public.bookings
  add column if not exists discount_code_id uuid references public.discount_codes(id) on delete set null;

create index if not exists bookings_discount_code_idx
  on public.bookings (discount_code_id)
  where discount_code_id is not null;

-- Claim one use for a new booking, or refuse the booking. The row lock makes
-- concurrent bookings with a last remaining use queue behind each other.
create or replace function public.claim_discount_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Stockholm')::date;
begin
  if new.discount_code_id is null then
    return new;
  end if;
  update public.discount_codes
     set uses = uses + 1
   where id = new.discount_code_id
     and property_id = new.property_id
     and active
     and (max_uses is null or uses < max_uses)
     and (valid_from is null or valid_from <= today)
     and (valid_to is null or valid_to >= today);
  if not found then
    raise exception 'discount_code_unavailable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.claim_discount_code() from public, anon, authenticated;

drop trigger if exists bookings_claim_discount_code on public.bookings;
create trigger bookings_claim_discount_code
  before insert on public.bookings
  for each row execute function public.claim_discount_code();

-- A cancelled or removed booking no longer holds its use.
create or replace function public.release_discount_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.discount_code_id is not null and old.status <> 'cancelled' then
      update public.discount_codes set uses = greatest(uses - 1, 0) where id = old.discount_code_id;
    end if;
    return old;
  end if;
  if new.discount_code_id is not null and old.status <> 'cancelled' and new.status = 'cancelled' then
    update public.discount_codes set uses = greatest(uses - 1, 0) where id = new.discount_code_id;
  end if;
  return new;
end;
$$;

revoke all on function public.release_discount_code() from public, anon, authenticated;

drop trigger if exists bookings_release_discount_code on public.bookings;
create trigger bookings_release_discount_code
  after update of status or delete on public.bookings
  for each row execute function public.release_discount_code();
