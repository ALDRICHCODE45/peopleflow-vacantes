import { z } from "zod";
import { screeningQuestionsV2Schema } from "@/features/jobs/drafts/screening-v2/model";
import { criteriaSchema } from "@/features/vacancy-checklist/model";
import { clientSettingsSchema, interviewSettingsSchema } from "./model";

/** What a template holds: how a vacancy is worked, and nothing of its position (process-templates-v1 §2). */
export const OWN_KEYS = ["own_1", "own_2", "own_3"] as const;
export const PURPOSES = ["internal_validation", "client_approval", "client_interview", "other"] as const;
export type Purpose = (typeof PURPOSES)[number];
const keySchema = z.enum(["new", "screening", "screening_ok", "in_process", "placement", ...OWN_KEYS]);
export type ColumnKey = z.infer<typeof keySchema>;

export const WHENS = ["answers_wanted", "checklist_done", "test_finished", "interview_done"] as const;
export type When = (typeof WHENS)[number];
/** When somebody leaves a column by themselves, and whom it tells when somebody arrives (automations-v1 §2). */
const advanceSchema = z.object({ when: z.enum(WHENS), mode: z.enum(["auto", "propose"]) });
export type Advance = z.infer<typeof advanceSchema>;
const noticeSchema = z.object({ to: z.enum(["responsible", "team"]), text: z.string() });
export type Notice = z.infer<typeof noticeSchema>;

/** Whoever is in charge says yes or no about each person (column-questions-v1 §2). Who it is belongs to each vacancy. */
const approvalSchema = z.object({ mode: z.enum(["auto", "propose"]), days: z.number().int().min(1).max(60) });
export type Approval = z.infer<typeof approvalSchema>;

/** An interview in this column (column-questions-v1 §3). One per column; each with its own length, way and message. */
export const INTERVIEW_WITH = ["recruiter", "client", "both"] as const;
export type InterviewWith = (typeof INTERVIEW_WITH)[number];
const columnInterviewSchema = z.object({ with: z.enum(INTERVIEW_WITH), minutes: z.number().int().min(5).max(720), mode: z.enum(["video", "in_person", "phone"]), message: z.string().nullable() });
export type ColumnInterview = z.infer<typeof columnInterviewSchema>;

/** Whether a column has an interview, by its own field or by the old purpose. I3: `client_interview` without `interview` means «with the client». */
export const hasInterview = (column: Column, definition: Definition): ColumnInterview | null => column.interview ?? (column.purpose === "client_interview" ? { with: "client" as const, ...definition.interview } : null);

const columnSchema = z.object({
  key: keySchema, name: z.string(), purpose: z.enum(PURPOSES).nullable(),
  checklist: z.boolean(), psychometric: z.boolean(), max_days: z.number().int().nullable(),
  advance: advanceSchema.optional(), notice: noticeSchema.optional(),
  /** Only in `internal_validation`. Absent: nobody is asked. */
  approval: approvalSchema.optional(),
  /** An interview in this column (column-questions-v1 §3). Any column except placement. */
  interview: columnInterviewSchema.optional(),
  /** Where somebody goes back to when the client, or whoever is in charge, says no (column-questions-v1 §1). Absent: they stay, and it asks. */
  on_no: z.object({ to: keySchema }).optional(),
});
export type Column = z.infer<typeof columnSchema>;

export const definitionSchema = z.object({
  schema_version: z.literal(1),
  columns: z.array(columnSchema).min(5).max(8),
  delivered_in: keySchema,
  substates: z.array(z.string()),
  checklist: criteriaSchema,
  questions: screeningQuestionsV2Schema,
  delivery: z.object({ candidates: z.number().int(), business_days: z.number().int() }).nullable(),
  client: clientSettingsSchema,
  interview: interviewSettingsSchema,
});
export type Definition = z.infer<typeof definitionSchema>;

export const templateSchema = z.object({
  id: z.string().uuid(), name: z.string(), version: z.number().int(), definition: definitionSchema, updated_at: z.string(),
  company_default: z.boolean(), clients: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
});
export type Template = z.infer<typeof templateSchema>;

export const templateListSchema = z.object({ items: z.array(templateSchema), recommended_id: z.string().uuid().nullable(), can_edit: z.boolean() });
export type TemplateList = z.infer<typeof templateListSchema>;
