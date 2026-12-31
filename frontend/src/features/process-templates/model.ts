import { z } from "zod";

/** An interview in a column (column-questions-v1 §3). One per column, each with its own length, way and message. */
export const INTERVIEW_WITH = ["recruiter", "client", "both"] as const;
export type InterviewWith = (typeof INTERVIEW_WITH)[number];
export const columnInterviewSchema = z.object({ with: z.enum(INTERVIEW_WITH), minutes: z.number().int().min(5).max(720), mode: z.enum(["video", "in_person", "phone"]), message: z.string().nullable() });
export type ColumnInterview = z.infer<typeof columnInterviewSchema>;

const columnSettingsSchema = z.object({
  purpose: z.string().nullable(),
  max_days: z.number().int().nullable(),
  /** What an interview scheduled from here starts with (column-questions-v1 §3). What we cannot read is as if it said nothing. */
  interview: columnInterviewSchema.optional().catch(undefined),
});

export const portalSchema = z.object({
  progress: z.boolean(),
  people: z.boolean(),
  agreements: z.boolean(),
  documents: z.boolean(),
  times: z.boolean(),
});
export type Portal = z.infer<typeof portalSchema>;
export const USUAL_PORTAL: Portal = { progress: true, people: false, agreements: true, documents: true, times: false };

export const clientSettingsSchema = z.object({
  cv: z.boolean(),
  requirements: z.boolean(),
  days: z.number().int().min(1).max(60),
  auto_advance: z.boolean(),
  message: z.string().nullable(),
  portal: portalSchema.optional(),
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

const automationKindSchema = z.enum(["advance", "notice", "return", "approval"]);
const automationWhenSchema = z.enum(["answers_wanted", "checklist_done", "test_finished", "interview_done", "client_approved", "client_rejected", "team_approved", "team_rejected"]);
const automationModeSchema = z.enum(["auto", "propose"]);
const automationToSchema = z.enum(["responsible", "team"]);

const vacancyAutomationSchema = z.object({
  stage_id: z.string(),
  stage_name: z.string(),
  next_name: z.string().nullable(),
  kind: automationKindSchema,
  when: automationWhenSchema.nullable(),
  mode: automationModeSchema.nullable(),
  to: automationToSchema.nullable(),
  text: z.string().nullable(),
  enabled: z.boolean(),
  applies: z.boolean(),
});
export type VacancyAutomation = z.infer<typeof vacancyAutomationSchema>;

export const vacancyTemplateSchema = z.object({
  template: templateOriginSchema.nullable(),
  settings: settingsSchema,
  can_change: z.boolean(),
  version: z.number().int().default(0),
  automations: z.array(vacancyAutomationSchema.catch(null as never)).transform(items => items.filter((a): a is VacancyAutomation => a !== null)).default([]),
});
export type VacancyTemplate = z.infer<typeof vacancyTemplateSchema>;
