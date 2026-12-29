-- Rollback for 20261214230000_limit_image_uploads.sql: restores the bucket
-- limits saved by the migration, custom values included, then removes the
-- saved copy. The backup table and schema are dropped when nothing else is
-- stored there. Files uploaded in the meantime are not touched.
do $$
begin
  if to_regclass('migration_backup.storage_bucket_settings') is null then
    raise notice 'No saved bucket settings; bucket limits left unchanged.';
    return;
  end if;
  update storage.buckets b
  set file_size_limit = s.file_size_limit,
      allowed_mime_types = s.allowed_mime_types
  from migration_backup.storage_bucket_settings s
  where s.migration = '20261214230000' and s.bucket_id = b.id;
  delete from migration_backup.storage_bucket_settings where migration = '20261214230000';
  if not exists (select 1 from migration_backup.storage_bucket_settings) then
    drop table migration_backup.storage_bucket_settings;
  end if;
  if not exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'migration_backup'
  ) then
    drop schema migration_backup;
  end if;
end $$;
