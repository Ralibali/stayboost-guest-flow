-- New places try StayBoost free for 30 days. Places that exist today get no
-- end date, so nothing changes for them: the column is added first and the
-- default is set afterwards, which leaves existing rows empty.
alter table public.properties add column if not exists trial_ends_at timestamptz;
alter table public.properties alter column trial_ends_at set default (now() + interval '30 days');

comment on column public.properties.trial_ends_at is
  'End of the free trial for places created after self-serve signup opened; null means no trial limit.';
