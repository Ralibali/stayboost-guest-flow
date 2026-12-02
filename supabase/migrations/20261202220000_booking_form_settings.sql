alter table public.properties add column booking_form jsonb not null default '{}'::jsonb
  check (jsonb_typeof(booking_form) = 'object' and octet_length(booking_form::text) <= 16000);
-- Answers keep the wording the guest saw, even when the owner edits a question later.
alter table public.bookings add column form_answers jsonb not null default '[]'::jsonb
  check (jsonb_typeof(form_answers) = 'array' and jsonb_array_length(form_answers) <= 10);
