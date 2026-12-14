import { supabase } from "./supabase";
import { checklistTemplateSchema, type ChecklistTemplate } from "./operationWorkSchema";
import type { StayOperation } from "./stayOperations";

export const OPERATION_PHOTO_BUCKET = "operation-issue-photos";
export const OPERATION_PHOTO_MAX_BYTES = 6 * 1024 * 1024;
const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
export const OPERATION_PHOTO_ACCEPT = Object.keys(extensions).join(",");
export function operationPhotoExtension(file: { type: string; size: number }) {
  return file.size > 0 && file.size <= OPERATION_PHOTO_MAX_BYTES
    ? (extensions[file.type] ?? null)
    : null;
}

export async function fetchOperationChecklist(
  propertyId: string,
): Promise<{ available: boolean; template: ChecklistTemplate }> {
  if (!supabase) throw new Error("Anslutningen saknas");
  const { data, error } = await supabase
    .from("stay_operation_checklist_templates")
    .select("property_id,items,revision")
    .eq("property_id", propertyId)
    .maybeSingle();
  const empty = { property_id: propertyId, items: [], revision: 0 };
  if (error?.code === "42P01" || error?.code === "PGRST205")
    return { available: false, template: empty };
  if (error) throw new Error("Checklistan kunde inte hämtas. Försök igen.");
  return { available: true, template: data ? checklistTemplateSchema.parse(data) : empty };
}

export async function saveOperationChecklist(template: ChecklistTemplate) {
  if (!supabase) throw new Error("Anslutningen saknas");
  const parsed = checklistTemplateSchema.parse(template);
  const { data, error } = await supabase.rpc("save_stay_operation_checklist_template", {
    p_property: parsed.property_id,
    p_revision: parsed.revision,
    p_items: parsed.items,
  });
  if (error) throw new Error(error.message);
  return checklistTemplateSchema.parse(data);
}

export async function uploadOperationIssuePhoto(
  task: Pick<StayOperation, "id" | "property_id">,
  issueId: string,
  file: File,
) {
  if (!supabase) throw new Error("Anslutningen saknas");
  const ext = operationPhotoExtension(file);
  if (!ext) throw new Error("Välj JPG, PNG, WebP eller AVIF, högst 6 MB.");
  const path = `${task.property_id}/${task.id}/${issueId}.${ext}`;
  const bucket = supabase.storage.from(OPERATION_PHOTO_BUCKET);
  const { error } = await bucket.upload(path, file, {
    contentType: file.type,
    upsert: false,
    cacheControl: "300",
  });
  if (error) {
    // A previous upload may have succeeded before its response was lost. The
    // issue's stable UUID scopes this retry to this property and operation.
    if (String((error as { statusCode?: string }).statusCode) !== "409")
      throw new Error("Bilden kunde inte laddas upp. Försök igen.");
    const existing = await bucket.createSignedUrl(path, 60);
    if (existing.error || !existing.data?.signedUrl)
      throw new Error("Bilden kunde inte bekräftas. Försök igen.");
  }
  return path;
}

export async function operationIssuePhotoUrl(path: string) {
  if (!supabase) throw new Error("Anslutningen saknas");
  const { data, error } = await supabase.storage
    .from(OPERATION_PHOTO_BUCKET)
    .createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error("Bilden kunde inte hämtas. Försök igen.");
  return data.signedUrl;
}

/** Storage RLS permits this only while no saved issue references the original. */
export async function discardUnattachedOperationPhoto(path: string) {
  if (!supabase) return;
  try {
    await supabase.storage.from(OPERATION_PHOTO_BUCKET).remove([path]);
  } catch {
    /* An offline cleanup can be retried; never erase a saved issue's photo. */
  }
}
