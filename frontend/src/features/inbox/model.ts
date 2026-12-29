import { z } from "zod";
import { TRIGGERS } from "@/features/automations/model";

/** Shapes of `docs/contracts/recruiter-inbox-v1.md`: what depends on this recruiter, in all their vacancies. */
const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative();

export const VIEWS = ["todo", "waiting", "snoozed", "done"] as const;
export type View = (typeof VIEWS)[number];

/** The parts of «Por hacer»: what each kind asks of the recruiter (C10). */
export const TYPES = ["question", "decide", "delivery", "stalled", "interview"] as const;
export type ItemType = (typeof TYPES)[number];

export const inboxItemSchema = z.object({
  id: z.string().regex(/^[a-z_]+:[0-9a-f-]+(?::[0-9a-f-]+)?$/),
  kind: z.enum(["question", "undelivered", "overdue", "waiting", "declined", "to_move", "stalled", "proposed", "arrived", "interview_how", "interview_declined", "interview_no_link", "interview_unconfirmed", "interview_left", "interview_next", "approval", "approval_waiting", "approval_question", "team_declined", "team_approved"]),
  late: z.boolean(), at: instant,
  vacancy: z.object({ id, title: z.string() }),
  client: z.object({ id, kind: z.enum(["client", "internal_area"]), name: z.string() }).nullable(),
  stage: z.object({ id, name: z.string() }).nullable(),
  candidates: z.array(z.object({ participation_id: id, full_name: z.string(), submission_id: id.nullable(), business_days_in_stage: count })).min(1),
  candidates_total: count,
  contacts: z.array(z.object({ contact_id: id, full_name: z.string(), opened_at: instant.nullable(), undelivered: z.boolean() })),
  contact_name: z.string().nullable(), text: z.string().nullable(), reason_code: z.string().nullable(),
  sent_at: instant.nullable(), due_at: instant.nullable(), reminders_sent: count, snoozed_until: instant.nullable(),
  done: z.object({ at: instant, by_name: z.string().nullable(), result: z.enum(["answered", "advanced", "returned", "approved", "rejected", "moved", "discarded", "took_place", "no_show", "to_reschedule"]) }).nullable(),
  /** What an interview asks for (interviews-v1 §6). An API that does not know of them yet says nothing. */
  interview: z.object({
    id, starts_at: instant, duration_minutes: z.number().int().positive(), mode: z.string(), place: z.string().nullable(),
    guests: z.array(z.object({ name: z.string(), kind: z.string(), response: z.enum(["pending", "confirmed", "declined"]), responded_at: instant.nullable(), note: z.string().nullable(), me: z.boolean() })),
    /** The process of its vacancy ended, and it was left standing. */
    process_finished: z.boolean().default(false),
  }).nullable().default(null),
  /** What a rule of the vacancy proposes (automations-v1 §5). */
  /** What is asked to somebody of the team (column-questions-v1 §2.4). Who sends them, or who answers, is in `contact_name`. */
  approval: z.object({ id, /** Whoever reads asked something about it, and nobody has replied. */ asked: z.boolean().optional() }).nullable().default(null),
  proposal: z.object({ run_id: id, trigger: z.enum(TRIGGERS), next_stage: z.object({ id, name: z.string() }) }).nullable().default(null),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;

export const inboxSchema = z.object({
  counts: z.object({ todo: count, waiting: count, snoozed: count }),
  types: z.object({ question: count, decide: count, delivery: count, stalled: count, interview: count.default(0) }),
  clients: z.array(z.object({ id, kind: z.enum(["client", "internal_area"]), name: z.string(), count })),
  items: z.array(inboxItemSchema), next_cursor: z.string().nullable(),
  unreadable_items: z.number().int().positive().optional(),
});
export type Inbox = z.infer<typeof inboxSchema>;
/** The interview that is about to start, for whoever organizes it or is invited. */
export const nextInterviewSchema = z.object({ id, vacancy_id: id, candidate_name: z.string(), starts_at: instant, mode: z.string(), place: z.string().nullable() });
export type NextInterview = z.infer<typeof nextInterviewSchema>;
export const countSchema = z.object({ todo: count, next_interview: nextInterviewSchema.nullable().default(null) });
export type InboxCount = z.infer<typeof countSchema>;

export const MAX_SEARCH = 100;
export type Asked = { view: View; type: ItemType | null; client: string | null; search: string; cursor?: string | null };
