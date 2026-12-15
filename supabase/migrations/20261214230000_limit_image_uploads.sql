-- Size and type limits for the two public image buckets.
-- The app already rejects other files in the browser (6 MB; JPEG, PNG, WebP,
-- AVIF), but a direct Storage API call skipped that check. A public bucket
-- should not serve SVG or HTML: both can carry script. Existing files stay.
-- The current limits are saved first so the rollback can restore them,
-- custom values included. A second run keeps the first saved values.
-- Rollback: supabase/rollback/20261214230000_limit_image_uploads.rollback.sql
do $$
begin
  if to_regclass('storage.buckets') is null then
    return; -- ingen storage i testmiljön
  end if;

  create schema if not exists migration_backup;
  revoke all on schema migration_backup from public;
  create table if not exists migration_backup.storage_bucket_settings (
    migration text not null,
    bucket_id text not null,
    file_size_limit bigint,
    allowed_mime_types text[],
    saved_at timestamptz not null default now(),
    primary key (migration, bucket_id)
  );
  alter table migration_backup.storage_bucket_settings enable row level security;
  revoke all on migration_backup.storage_bucket_settings from public;
  insert into migration_backup.storage_bucket_settings (migration, bucket_id, file_size_limit, allowed_mime_types)
  select '20261214230000', id, file_size_limit, allowed_mime_types
  from storage.buckets
  where id in ('unit-images', 'addon-images')
  on conflict (migration, bucket_id) do nothing;

  update storage.buckets
  set file_size_limit = 6291456,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  where id in ('unit-images', 'addon-images');
end $$;
