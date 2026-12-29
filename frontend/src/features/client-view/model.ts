import { z } from "zod";
import { portalSchema } from "@/features/process-templates/model";

export const contactViewSchema = z.object({
  id: z.string().uuid(),
  full_name: z.string(),
  can_decide: z.boolean(),
  sees: z.boolean(),
  last_seen_at: z.string().nullable(),
});
export type ContactView = z.infer<typeof contactViewSchema>;

export const clientViewSchema = z.object({
  contacts: z.array(contactViewSchema),
  view: portalSchema.nullable(),
  version: z.number().int(),
  agreements: z.array(z.unknown()),
});
export type ClientView = z.infer<typeof clientViewSchema>;
