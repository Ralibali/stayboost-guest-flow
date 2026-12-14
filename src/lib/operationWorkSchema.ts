import { z } from "zod";

export const checklistItemSchema = z.object({
  id: z.string().uuid(),
  label: z.string().trim().min(1).max(200),
});
export const operationChecklistSchema = z
  .array(
    checklistItemSchema.extend({
      checked: z.boolean(),
      checked_at: z.string().optional(),
      checked_by: z.string().uuid().optional(),
    }),
  )
  .max(30);
export const operationIssuesSchema = z
  .array(
    z.object({
      id: z.string().uuid(),
      description: z.string(),
      photo_path: z.string().nullable(),
      created_at: z.string(),
      created_by: z.string().uuid(),
      unit_id: z.string().uuid().nullable(),
      unit_name: z.string().nullable(),
      checkin_date: z.string(),
      checkout_date: z.string(),
    }),
  )
  .max(30);
export const checklistTemplateSchema = z.object({
  property_id: z.string().uuid(),
  items: z.array(checklistItemSchema).max(30),
  revision: z.number().int().nonnegative(),
});
export type ChecklistTemplate = z.infer<typeof checklistTemplateSchema>;
export type OperationIssue = z.infer<typeof operationIssuesSchema>[number];
