import { z } from "zod";

/** Shapes of `docs/contracts/client-approval-v1.md` §5: the recruiter's side of sending candidates to a client. */
const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });

export const contactSchema = z.object({
  id, full_name: z.string(), email: z.string(), phone: z.string().nullable(), can_decide: z.boolean(), disabled_at: z.string().nullable(),
});
export type Contact = z.infer<typeof contactSchema>;
export const contactListSchema = z.object({ items: z.array(contactSchema) });

/** What the answer did when its ten minutes were over; null until then. */
const outcomeSchema = z.object({ moved: z.boolean(), reason: z.string().optional(), from_stage_id: id.optional(), to_stage_id: id.optional() });

const recipientSchema = z.object({ contact_id: id, full_name: z.string(), first_viewed_at: instant.nullable(), undelivered: z.boolean().default(false) });
export const submissionSchema = z.object({
  id, participation_id: id, batch_id: id, status: z.enum(["sent", "approved", "rejected", "withdrawn"]), candidate_name: z.string(),
  sent_by_name: z.string(), sent_at: instant, due_at: instant.nullable(), recipients: z.array(recipientSchema), first_viewed_at: instant.nullable(),
  decided_by_name: z.string().nullable(), decided_at: instant.nullable(), decision_reason_code: z.string().nullable(), decision_comment: z.string().nullable(),
  effective_at: instant.nullable(), outcome: outcomeSchema.nullable(), has_unanswered_messages: z.boolean(), availability_days: z.array(z.string()), client_note: z.string().nullable(),
});
export type Submission = z.infer<typeof submissionSchema>;

export const overviewSchema = z.object({
  items: z.array(submissionSchema), client: z.object({ id, kind: z.enum(["client", "internal_area"]), name: z.string() }).nullable(), sending_enabled: z.boolean(),
});
export type Overview = z.infer<typeof overviewSchema>;

const disclosedSchema = z.object({
  full_name: z.string(), professional_title: z.string().optional(), current_company: z.string().optional(), location: z.string().optional(),
  years_of_experience: z.string().optional(), phone: z.string().optional(), email: z.string().optional(),
});
export const previewSchema = z.object({ items: z.array(z.object({ participation_id: id, disclosed: disclosedSchema, has_cv: z.boolean() })) });
export type Known = z.infer<typeof previewSchema>["items"][number];

export const sentSchema = z.object({ batch_id: id, submissions: z.array(z.object({ id, participation_id: id })) });

export const messageSchema = z.object({ id, author_kind: z.enum(["recruiter", "client_contact"]), author_name: z.string(), body: z.string(), created_at: instant });
export type Message = z.infer<typeof messageSchema>;
export const messageListSchema = z.object({ items: z.array(messageSchema) });

/** The request of a send. Nothing about a person travels: only what the recruiter wrote and what they decided to share. */
export const sendBodySchema = z.object({
  batch_id: id, client_id: id, contact_ids: z.array(id).min(1).max(20), message: z.string().trim().min(1).max(2000), due_at: instant.nullable(), target_stage_id: id.nullable(),
  consent_basis: z.enum(["candidate_informed", "explicit_consent"]), share: z.object({ cv: z.boolean(), salary: z.boolean(), contact: z.boolean() }).strict(),
  candidates: z.array(z.object({
    participation_id: id, recruiter_note: z.string().max(2000).nullable(), can_start: z.string().max(60).nullable(),
    expected_salary: z.object({ amount: z.number().int().positive(), currency: z.enum(["MXN", "USD"]), period: z.enum(["monthly", "annual"]) }).strict().nullable(),
    checklist: z.array(z.object({ id, result: z.enum(["met", "not_met", "unknown"]), share_note: z.boolean() }).strict()).nullable(),
  }).strict()).min(1).max(50),
}).strict();
export type SendBody = z.infer<typeof sendBodySchema>;

export const contactBodySchema = z.object({ full_name: z.string().trim().min(1), email: z.string().trim().min(3), can_decide: z.boolean() }).strict();
export type ContactBody = z.infer<typeof contactBodySchema>;

export const envelopeSchema = z.object({
  code: z.string(), fields: z.array(z.object({ field: z.string(), code: z.string() })).optional(),
  data: z.object({ items: z.array(z.object({ participation_id: id, reason: z.string() })).optional() }).optional(),
});
export type Failure = {
  ok: false; code: string; fields?: { field: string; code: string }[]; rejected?: { participation_id: string; reason: string }[];
  /** For the technical line of an error, never for a decision. */
  reference: { status?: number; code?: string };
};
export type Result<T> = { ok: true; data: T } | Failure;

export const REASON_TEXT: Readonly<Record<string, string>> = {
  lacks_experience: "Le falta experiencia", wrong_profile: "El perfil no es lo que busca", location_availability: "Por ubicación o disponibilidad",
  already_have_someone: "Ya tiene a alguien más", other: "Otro motivo",
};
