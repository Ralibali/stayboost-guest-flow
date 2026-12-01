alter table public.bookings add column guest_address text
  check (char_length(guest_address) <= 500);
