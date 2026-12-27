import { z } from "zod";

/** Shapes of `docs/contracts/recruiter-inbox-v1.md`: what depends on this recruiter, in all their vacancies. */
const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative();

export const VIEWS = ["todo", "waiting", "snoozed", "done"] as const;
export type View = (typeof VIEWS)[number];

/** The parts of «Por hacer»: what each kind asks of the recruiter (C10). */
export const TYPES = ["question", "decide", "delivery", "stalled"] as const;
export type ItemType = (typeof TYPES)[number];

export const inboxItemSchema = z.object({
  id: z.string().regex(/^[a-z_]+:[0-9a-f-]+(?::[0-9a-f-]+)?$/),
  kind: z.enum(["question", "undelivered", "overdue", "waiting", "declined", "to_move", "stalled"]),
  late: z.boolean(), at: instant,
  vacancy: z.object({ id, title: z.string() }),
  client: z.object({ id, kind: z.enum(["client", "internal_area"]), name: z.string() }).nullable(),
  stage: z.object({ id, name: z.string() }).nullable(),
  candidates: z.array(z.object({ participation_id: id, full_name: z.string(), submission_id: id.nullable(), business_days_in_stage: count })).min(1),
  candidates_total: count,
  contacts: z.array(z.object({ contact_id: id, full_name: z.string(), opened_at: instant.nullable(), undelivered: z.boolean() })),
  contact_name: z.string().nullable(), text: z.string().nullable(), reason_code: z.string().nullable(),
  sent_at: instant.nullable(), due_at: instant.nullable(), reminders_sent: count, snoozed_until: instant.nullable(),
  done: z.object({ at: instant, by_name: z.string().nullable(), result: z.enum(["answered", "advanced", "moved", "discarded"]) }).nullable(),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;

export const inboxSchema = z.object({
  counts: z.object({ todo: count, waiting: count, snoozed: count }),
  types: z.object({ question: count, decide: count, delivery: count, stalled: count }),
  clients: z.array(z.object({ id, kind: z.enum(["client", "internal_area"]), name: z.string(), count })),
  items: z.array(inboxItemSchema), next_cursor: z.string().nullable(),
  unreadable_items: z.number().int().positive().optional(),
});
export type Inbox = z.infer<typeof inboxSchema>;
export const countSchema = z.object({ todo: count });

export const MAX_SEARCH = 100;
export type Asked = { view: View; type: ItemType | null; client: string | null; search: string; cursor?: string | null };
