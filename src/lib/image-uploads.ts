// Must match allowed_mime_types and file_size_limit on the unit-images and
// addon-images buckets (supabase/migrations/20261214230000_limit_image_uploads.sql).
export const IMAGE_UPLOAD_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
export const IMAGE_UPLOAD_ACCEPT = Object.keys(IMAGE_UPLOAD_EXTENSIONS).join(",");
export const IMAGE_UPLOAD_MAX_BYTES = 6 * 1024 * 1024;

/** File extension for an allowed image, or null when the bucket would refuse it. */
export function imageUploadExtension(file: { type: string; size: number }): string | null {
  if (file.size > IMAGE_UPLOAD_MAX_BYTES) return null;
  return IMAGE_UPLOAD_EXTENSIONS[file.type] ?? null;
}
