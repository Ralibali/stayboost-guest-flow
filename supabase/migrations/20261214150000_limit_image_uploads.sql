-- Size and type limits for the two public image buckets.
-- The app already rejects other files in the browser (6 MB; JPEG, PNG, WebP,
-- AVIF), but a direct Storage API call skipped that check. A public bucket
-- should not serve SVG or HTML: both can carry script. Existing files stay.
-- Rollback: supabase/rollback/20261214150000_limit_image_uploads.rollback.sql
do $$
begin
  update storage.buckets
  set file_size_limit = 6291456,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  where id in ('unit-images', 'addon-images');
exception
  when undefined_table or invalid_schema_name then null; -- ingen storage i testmiljön
end $$;
