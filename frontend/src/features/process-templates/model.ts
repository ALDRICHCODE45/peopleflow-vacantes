import { z } from "zod";

const columnSettingsSchema = z.object({
  purpose: z.string().nullable(),
  max_days: z.number().int().nullable(),
});

export const clientSettingsSchema = z.object({
  cv: z.boolean(),
  requirements: z.boolean(),
  days: z.number().int().min(1).max(60),
  auto_advance: z.boolean(),
  message: z.string().nullable(),
});
export type ClientSettings = z.infer<typeof clientSettingsSchema>;

export const interviewSettingsSchema = z.object({
  minutes: z.number().int().min(5).max(720),
  mode: z.enum(["video", "in_person", "phone"]),
  message: z.string().nullable(),
});
export type InterviewSettings = z.infer<typeof interviewSettingsSchema>;

const templateOriginSchema = z.object({
  id: z.string().uuid().nullable(),
  version: z.number().int().nullable(),
  name: z.string(),
});

const settingsSchema = z.object({
  schema_version: z.literal(1),
  columns: z.record(z.string(), columnSettingsSchema),
  client: clientSettingsSchema,
  interview: interviewSettingsSchema,
});

export const vacancyTemplateSchema = z.object({
  template: templateOriginSchema.nullable(),
  settings: settingsSchema,
  can_change: z.boolean(),
});
export type VacancyTemplate = z.infer<typeof vacancyTemplateSchema>;
