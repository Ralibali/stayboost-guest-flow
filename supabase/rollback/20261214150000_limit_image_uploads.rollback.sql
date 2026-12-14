-- Rollback for 20261214150000_limit_image_uploads.sql: removes the limits.
-- No earlier migration set them, so NULL is the previous state unless someone
-- set limits in the dashboard: compare with the values saved before deploy.
update storage.buckets
set file_size_limit = null,
    allowed_mime_types = null
where id in ('unit-images', 'addon-images');
