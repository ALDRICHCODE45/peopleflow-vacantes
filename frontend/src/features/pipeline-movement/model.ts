import { companyRecordSchema } from "@/features/candidate/company-record";
import { z } from "zod";
import { automationSchema, type Automation } from "@/features/automations/model";
import { expectedSalarySchema } from "@/lib/expected-salary";
import { EDUCATION_LEVELS, SENIORITIES, candidateLanguageSchema, yearsOfExperienceSchema } from "@/features/candidate/model";
import { lifecycleSchema, type Lifecycle } from "@/features/vacancy-lifecycle/model";
import { replacementErrorEnvelopeSchema, validationErrorEnvelopeSchema } from "@/features/vacancy-lifecycle/replacement-errors";
import { locationReadSchema } from "@/features/geo/model";
import { deliverySummarySchema } from "@/features/jobs/drafts/pipeline/fulfillment-model";
import { lockSchema, needSchema, skippedSchema, type Lock } from "@/features/process-locks/model";
import { validateDiscardText } from "./discard-text";
export const discardReasonSchema = z.discriminatedUnion("group", [
  z.object({ group: z.literal("recruiter"), key: z.enum(["requirements_not_met", "profile_mismatch", "salary_expectation", "other_candidate_selected", "other"]) }).strict(),
  z.object({ group: z.literal("candidate"), key: z.enum(["accepted_other_offer", "no_longer_interested", "unresponsive", "other"]) }).strict(),
]);
export const placementExitReasonSchema = z.enum(["moved_by_mistake", "candidate_left"]);
export type PlacementExitReason = z.infer<typeof placementExitReasonSchema>;
const discardTextSchema = (limit: number) => z.string().transform(value => validateDiscardText(value, limit, true)).refine(result => !result.error).transform(result => result.value);
export const discardBodySchema = z.object({ reason: discardReasonSchema, comment: discardTextSchema(1000).optional(), candidate_message: discardTextSchema(500).optional(), placement_exit_reason: placementExitReasonSchema.optional() }).strict().refine(body => body.reason.key !== "other" || !!body.comment);
export const recoverBodySchema = z.object({ confirm_placement_reentry: z.boolean().optional(), to_stage_id: z.string().uuid().optional() }).strict();
export type DiscardReason = z.infer<typeof discardReasonSchema>;
export type DiscardBody = z.infer<typeof discardBodySchema>;
export type RecoverBody = z.infer<typeof recoverBodySchema>;
export const uuidSchema = z.string().uuid();
const text = z.string().refine(value => value.trim().length > 0);
const timestamp = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative().safe();
export const etagSchema = z.string().regex(/^"[\x21\x23-\x7e\x80-\xff]+"$(?![\s\S])/);
export const stageKindSchema = z.enum(["new", "screening", "screening_ok", "in_process", "placement", "custom"]);
const discardSchema = z.object({ reason: discardReasonSchema, discarded_at: timestamp, previous_stage_id: uuidSchema, recovery_stage_id: uuidSchema }).strict();
export const correctedFieldSchema = z.enum(["full_name", "email", "phone", "location", "professional_title", "current_company", "seniority", "years_of_experience", "education", "languages", "skills", "linkedin_url", "portfolio_url"]);
export type CorrectedField = z.infer<typeof correctedFieldSchema>;
// Item-embedding writes also return effective identity/CV and correction markers (E4).
const mutationParticipationSchema = z.object({
  id: uuidSchema, stage_id: uuidSchema, version: z.string().regex(/^(0|[1-9][0-9]*)$(?![\s\S])/), etag: etagSchema,
  candidate: z.object({ id: uuidSchema, full_name: text, kind: z.enum(["organic", "manual"]) }).strict(), applied_at: timestamp, source: z.enum(["organic", "manual"]),
  added_by: z.object({ id: uuidSchema, name: text }).strict().nullable(),
  cv: z.object({ id: uuidSchema, name: text, source: z.enum(["candidate", "company"]) }).strict(), corrected_fields: z.array(correctedFieldSchema),
  moved_at: timestamp, discard: discardSchema.nullable(), substate_id: uuidSchema.nullable(),
  // Source participation of a carried (retomado) candidate. Optional so the current backend (absent) and the new one
  // (always present, UUID or null) both parse; shared by list, detail, move/discard/recover/substate and manual intake.
  carried_from_participation_id: uuidSchema.nullable().optional(),
  // Said by the server, with the rule and the calendar of the metrics. Optional so that a board without them still opens.
  /** Since when they are in their column: a change of step does not start it again, as it does `moved_at` (column-questions-v1 ST4). */
  stage_since: timestamp.optional(),
  business_days_in_stage: z.number().int().nonnegative().optional(), stalled: z.boolean().optional(),
  /** Before the column where they waited for the client, once the client answered (column-questions-v1, N7). */
  seen_by_client: z.boolean().optional(),
  /** Their column has an interview and nobody has put a time to it (column-questions-v1 §3). A word we do not know is still an interview. */
  interview_due: z.object({ with: z.string() }).optional(),
  /** What their column asks for before they leave it, and what they have (process-locks-v1). Absent when it asks for nothing. */
  needs: z.array(needSchema).optional(),
  unreadable: z.array(z.string()).optional(),
}).strict();
export const profileSchema = z.object({
  location: locationReadSchema, skills: z.array(z.string()),
  years_of_experience: yearsOfExperienceSchema.refine(value => !/\s/.test(value)).nullable(),
  seniority: z.enum(SENIORITIES).nullable(),
  education: z.object({ highest_completed: z.enum(EDUCATION_LEVELS).nullable(), in_progress: z.enum(EDUCATION_LEVELS).nullable() }).strict(),
  languages: z.array(candidateLanguageSchema).max(10).refine(items => new Set(items.map(item => item.code)).size === items.length),
}).strict();
/** The profile is only shown, so a part of it that cannot be read is said to be unavailable and the person stays (odd/tasks/tolerant-reads.md S6). */
export const PROFILE_SHOWN = {
  "profile.location": null, "profile.skills": [], "profile.years_of_experience": null, "profile.seniority": null,
  "profile.education.highest_completed": null, "profile.education.in_progress": null, "profile.languages": [],
} as const;
// Board items (cards, detail, manual 201) add the title frozen at application; the talent base keeps
// it top-level, so `profileSchema` stays without it. Optional until the backend merges (L29); null for old copies.
export const boardProfileSchema = profileSchema.extend({ professional_title: z.string().max(120).nullable().optional() }).strict();
const itemApprovalSchema = z.object({
  id: uuidSchema, status: z.enum(["waiting", "approved", "rejected"]), /** Null: the owners. */ answerer_name: z.string().nullable(), note: z.string().nullable(),
  asked_at: timestamp, due_at: timestamp, late: z.boolean(), /** The answer already took effect. */ settled: z.boolean(),
  answered_by_name: z.string().nullable(), reason_code: z.string().nullable(), comment: z.string().nullable(),
  /** A question has no reply yet (§2.5). Only in the board; the detail has the full messages. */
  question: z.boolean().optional(),
  /** The conversation (§2.5). The board defaults to []; the detail has them. */
  messages: z.array(z.object({ id: z.string().uuid(), side: z.enum(["approver", "recruiter"]), author_name: z.string(), body: z.string(), created_at: z.string().datetime({ offset: true }) })).optional(),
});
export const participationSchema = mutationParticipationSchema.extend({
  profile: boardProfileSchema,
  screening_answers: z.array(z.object({ question_id: uuidSchema, option_id: uuidSchema }).strict()),
  expected_salary: expectedSalarySchema.nullable().optional(),
  /** What is asked to the team in their stay of now (column-questions-v1 §2.4). */
  approval: itemApprovalSchema.optional(),
  /** Whose no brought them back to this column, while nothing else happened (§2.4). */
  team_declined: z.object({ approval_id: uuidSchema, by_name: z.string(), reason_code: z.string().nullable(), comment: z.string().nullable() }).optional(),
}).strict();
export const coverageSchema = z.object({ covered: count, required: z.number().int().positive().safe().nullable(), full_coverage_reached_at: timestamp.nullable() }).strict();
export const boardSchema = z.object({
  lifecycle: lifecycleSchema,
  screening_filters: z.array(z.object({ question_id: uuidSchema, prompt: text, options: z.array(z.object({ id: uuidSchema, label: text }).strict()) }).strict()),
  retired_stages: z.array(z.object({ id: uuidSchema, kind: stageKindSchema, name: text }).strict()),
  stages: z.array(z.object({ id: uuidSchema, kind: stageKindSchema, name: text, count }).strict()),
  exit: z.object({ id: uuidSchema, kind: z.literal("discarded"), name: text, count }).strict(),
  substates: z.array(z.object({ id: uuidSchema, name: text, stage_id: uuidSchema.optional() }).strict()),
  delivery: deliverySummarySchema, coverage: coverageSchema, participations: z.array(participationSchema).max(1000),
  unreadable_items: z.number().int().positive().optional(),
  /** The columns that ask somebody of the team about each person. */
  approval_stage_ids: z.array(uuidSchema).optional(),
  /** The columns where people wait for the client. */
  client_stage_ids: z.array(uuidSchema).optional(),
  /** Whoever looks may move somebody without what their column asks for, saying why. */
  can_skip_needs: z.boolean().optional(),
}).strict().refine(board => board.participations.every(item => item.discard === null
  ? item.stage_id !== board.exit.id
  : item.stage_id === board.exit.id && Date.parse(item.moved_at) === Date.parse(item.discard.discarded_at)
    && [...board.stages, ...board.retired_stages].some(stage => stage.id === item.discard!.previous_stage_id)
    && board.stages.some(stage => stage.id === item.discard!.recovery_stage_id)))
  .refine(board => board.participations.every(item => item.substate_id === null ||
    // A step is of its column; one that does not say which is of «En proceso» (column-questions-v1 §4.2).
    board.substates.some(substate => substate.id === item.substate_id && (substate.stage_id ? substate.stage_id === item.stage_id : board.stages.some(stage => stage.id === item.stage_id && stage.kind === "in_process")))));
export const substateBodySchema = z.object({ substate_id: uuidSchema.nullable() }).strict();
export const moveBodySchema = z.object({ to_stage_id: uuidSchema, placement_exit_reason: placementExitReasonSchema.optional(), skip_reason: z.string().trim().min(1).max(300).optional() }).strict();
/** `lifecycle` rides on every exit from Placement, by move or by discard (replacement-processes-v1 «Departure on a finished process»), so «Iniciar reemplazo» can be enabled without a second request. */
export const moveSchema = mutationParticipationSchema.extend({ coverage: coverageSchema, delivery: deliverySummarySchema, lifecycle: lifecycleSchema.optional() }).strict();
export const screeningAnswerSchema = z.discriminatedUnion("type", [
  z.object({ question_id: uuidSchema, prompt: text, type: z.literal("open"), answer: z.object({ text }).strict() }).strict(),
  z.object({ question_id: uuidSchema, prompt: text, type: z.literal("single_choice"), answer: z.object({ option_id: uuidSchema, label: text }).strict() }).strict(),
]);
// Contact appears only in the detail read (user decision, 2026-10-21): manual → company record; organic → account email + profile phone.
export const contactSchema = z.object({ email: z.string().nullable(), phone: z.string().nullable() }).strict();
const originalSchema = z.object({
  full_name: z.string(), contact: contactSchema, professional_title: z.string().nullable(), current_company: z.string().nullable(),
  profile: profileSchema, education: z.null(), linkedin_url: z.string().nullable(), portfolio_url: z.string().nullable(),
}).strict();
export const placementCreditSchema = z.object({
  id: uuidSchema, status: z.enum(["active", "did_not_hold", "voided"]),
  team_mode: z.enum(["with_responsible", "shared"]), hired_at: timestamp,
  hired_by: z.object({ id: uuidSchema, name: text }).strict(),
  exit_reason: placementExitReasonSchema.nullable(),
  recipients: z.array(z.object({ user_id: uuidSchema, name: text, kind: z.enum(["direct", "participant", "shared"]) }).strict()),
}).strict();
export const placementCreditsSchema = z.object({ items: z.array(placementCreditSchema) }).strict();
export type PlacementCredit = z.infer<typeof placementCreditSchema>;
export type PlacementCredits = z.infer<typeof placementCreditsSchema>;
export const detailSchema = participationSchema.extend({
  placement_credit: placementCreditSchema.nullable(),
  can: z.object({ void_credit: z.boolean(), restore_credit: z.boolean() }).strict(),
  contact: contactSchema, original: originalSchema.nullable(),
  original_cv: z.object({ file_name: text, uploaded_at: timestamp }).strict().nullable(),
  screening: z.array(screeningAnswerSchema), comment: discardTextSchema(1000).nullable(), candidate_message: discardTextSchema(500).nullable(),
  // Optional so that the detail opens whichever of the two is deployed first.
  record: companyRecordSchema.nullable().optional(),
}).strict().refine(item => item.discard !== null || (item.comment === null && item.candidate_message === null));
/** One that this page does not know yet is still told as automatic, without its reason nor its way back. */
const automationEntry = z.any().transform((value): Automation | null => { const read = automationSchema.safeParse(value); return read.success ? read.data : null; }).optional();
/** Which answer of the client moved them. Absent in any other move, and in those from before the no could. */
const clientAnswer = z.any().transform((value): "approved" | "rejected" | null => value === "approved" || value === "rejected" ? value : null).optional();
/** Whose yes or no of the team moved them. */
const teamAnswer = z.any().transform((value) => { const read = z.object({ decision: z.enum(["approved", "rejected"]), by_name: z.string(), reason_code: z.string().nullable().default(null), comment: z.string().nullable().default(null) }).safeParse(value); return read.success ? read.data : null; }).optional();
/** What they lacked when somebody moved them anyway (process-locks-v1 §4). */
const skippedEntry = z.any().transform(value => { const read = skippedSchema.safeParse(value); return read.success ? read.data : null; }).optional();
const historyBase = {
  from_stage_id: uuidSchema.nullable(), to_stage_id: uuidSchema, hire: z.boolean(), departure: z.boolean(),
  // The system is an author of its own: a client's approval moves the candidate and nobody of the team did it.
  actor: z.union([z.object({ kind: z.enum(["candidate", "recruiter"]), id: uuidSchema, full_name: text }).strict(), z.object({ kind: z.literal("system"), id: z.null(), full_name: text }).strict()]), at: timestamp,
};
export const historySchema = z.object({ items: z.array(z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("not_applicable"), stage_id: uuidSchema, actor: historyBase.actor, at: timestamp }).strict(),
  z.object({ kind: z.literal("substate"), from_substate_id: uuidSchema.nullable(), from_substate_name: text.nullable(), to_substate_id: uuidSchema.nullable(), to_substate_name: text.nullable(), actor: historyBase.actor, at: timestamp }).strict(),
  z.object({ ...historyBase, kind: z.literal("intake") }).strict(),
  z.object({ ...historyBase, kind: z.literal("move"), automation: automationEntry, client_answer: clientAnswer, team_answer: teamAnswer, skipped: skippedEntry }).strict(),
  z.object({ ...historyBase, kind: z.literal("discard"), from_stage_id: uuidSchema, hire: z.literal(false), reason: discardReasonSchema, comment: discardTextSchema(1000).nullable(), candidate_message: discardTextSchema(500).nullable() }).strict(),
  z.object({ ...historyBase, kind: z.literal("recovery"), from_stage_id: uuidSchema, departure: z.literal(false) }).strict(),
])) }).strict().refine(history => history.items.every(entry => entry.kind !== "substate" ||
  ((entry.from_substate_id === null) === (entry.from_substate_name === null) && (entry.to_substate_id === null) === (entry.to_substate_name === null))));
export const processFinishedSchema = z.object({ error: text, code: z.literal("process_finished"), data: z.object({ lifecycle: lifecycleSchema }).strict() }).strict();
export const stageLockedSchema = z.object({ error: text, code: z.literal("stage_needs_pending"), data: lockSchema });
export const errorEnvelopeSchema = z.union([
  processFinishedSchema,
  stageLockedSchema,
  replacementErrorEnvelopeSchema,
  validationErrorEnvelopeSchema,
  z.object({ error: text, code: text.refine(code => code !== "process_finished") }).strict(),
]);
export type Board = z.infer<typeof boardSchema>;
export type Participation = z.infer<typeof participationSchema>;
export type MoveBody = z.infer<typeof moveBodySchema>;
export type Move = z.infer<typeof moveSchema>;
export type ParticipationDetail = z.infer<typeof detailSchema>;
export type History = z.infer<typeof historySchema>;
export type Result<T> = { ok: true; data: T } | Failure;
export type FailureReason = "credit_status_unchanged" | "team_access_ended" | "process_finished" | "unauthenticated" | "forbidden" | "company_inactive" | "company_not_active" | "board_too_large" |
  "vacancy_not_published" | "not_found" | "stage_skip_not_allowed" | "stage_needs_pending" | "stage_needs_forbidden" | "placement_exit_reason_required" | "validation_error" |
  "recovery_stage_required" | "substate_requires_in_process" | "already_discarded" | "not_discarded" | "placement_reentry_confirmation_required" | "invalid_request" | "version_conflict" | "precondition_required" | "cv_storage_unavailable" | "no_response" | "uncertain" | "unrecognized_response" | "server_error";
export type Failure = { ok: false; reason: FailureReason; lifecycle?: Lifecycle; /** What somebody lacks to leave their column. */ lock?: Lock; reference: { status?: number; code?: string } };
