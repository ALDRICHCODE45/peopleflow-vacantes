import { z } from "zod";
import { processKindSchema } from "@/features/vacancy-lifecycle/model";
import { appliedFiltersSchema, requesterSchema } from "../model";

/** `docs/contracts/process-report-v1.md`: the company's own process, column by column. */
const count = z.number().int().nonnegative().safe();
const median = z.number().nonnegative().finite().nullable();
const text = z.string().min(1);
const timestamp = z.string().datetime({ offset: true });
const envelope = { definitions_version: text, period: z.object({ from: text, to: text, time_zone: text }), as_of: timestamp };
const limit = z.object({ min: count, max: count });
const kind = z.enum(["new", "screening", "screening_ok", "in_process", "custom", "placement"]);
/** A process is the vacancies of one template; without one, `template_id` is null and it has no name of its own. */
const named = { template_id: z.string().nullable(), name: z.string() };
const total = {
  vacancies: count, people: count, hired: count, median_business_days_to_hire: median,
  slowest: z.object({ key: text, name: text, median_business_days: z.number(), limit: count }).nullable(),
};
const afterNo = z.object({ moved_on: count, moved_back: count, left: count, here: count });
const on = { configured: z.boolean() };

export const piecesSchema = z.object({
  interviews: z.object({
    ...on, with: z.enum(["recruiter", "client", "both", ""]), scheduled: count, took_place: count, no_show: count, to_reschedule: count,
    upcoming: count, unrecorded: count, cancelled: count, median_business_days_to_schedule: median,
  }).nullable(),
  client: z.object({
    ...on, asked: count, approved: count, rejected: count, waiting: count, withdrawn: count, moved_alone: count, median_business_days_to_answer: median,
    after_no: afterNo, by_client: z.array(z.object({ name: z.string().nullable(), answered: count, median_business_days: median })),
  }).nullable(),
  team: z.object({
    ...on, asked: count, approved: count, rejected: count, waiting: count, closed: count, moved_alone: count, median_business_days_to_answer: median, after_no: afterNo,
  }).nullable(),
  automations: z.array(z.object({
    ...on, when: z.enum(["answers_wanted", "checklist_done", "test_finished", "interview_done"]),
    moved: count, undone: count, proposed: count, accepted: count, dismissed: count, waiting: count,
  })),
  tests: z.object({ ...on, sent: count, finished: count, waiting: count, cancelled: count, median_business_days_to_finish: median }).nullable(),
  requirements: z.object({ ...on, people: count, met: count, not_met: count }).nullable(),
  notices: z.object({ ...on, told: count, done: count, waiting: count }).nullable(),
});

export const columnSchema = z.object({
  key: text, name: text, kind, retired: z.boolean(), vacancies: count, limit,
  arrived: count, moved_on: count, moved_back: count, left: count, here: count, ended: count, hired: count, came_back: count,
  here_now: count, stalled: count, median_business_days: median, over_limit: count,
  days: z.array(z.object({ days: count, people: count, open: z.boolean().optional() })),
  reasons: z.array(z.object({ group: z.string(), key: z.string(), people: count })),
  steps: z.array(z.object({ name: text, people: count, median_business_days: median })),
  pieces: piecesSchema,
  processes: z.array(z.object({ ...named, arrived: count, median_business_days: median })),
});
export const reportSchema = z.object({
  ...envelope,
  processes: z.array(z.object({ ...named, ...total })),
  choices: z.object({
    processes: z.array(z.object(named)),
    vacancies: z.array(z.object({ id: text, title: z.string(), requester: requesterSchema, open: z.boolean() })),
  }),
  total: z.object(total),
  columns: z.array(columnSchema),
});

export const WHATS = ["moved_on", "moved_back", "left", "here", "ended", "hired", "over_limit", "here_now", "stalled"] as const;
export const personRowSchema = z.object({
  participation_id: text, candidate: z.object({ id: text, full_name: z.string() }),
  vacancy: z.object({ draft_id: text, title: z.string().nullable(), kind: processKindSchema.optional(), root_draft_id: text.optional(), sequence: z.number().int().positive().nullable().optional() }),
  requester: requesterSchema, arrived_at: timestamp, left_at: timestamp.nullable(), business_days: count.nullable(), too_long: z.boolean(),
  outcome: z.enum(["moved_on", "moved_back", "left", "here", "ended", "hired"]),
  to: z.string().nullable(), reason: z.object({ group: z.string(), key: z.string() }).nullable(), step: z.string().nullable(), came_back: z.boolean(),
});
export const peopleSchema = z.object({
  ...envelope, total: count,
  facets: z.object({ what: z.object({ all: count, moved_on: count, moved_back: count, left: count, here: count, ended: count, hired: count, over_limit: count, here_now: count, stalled: count }) }),
  applied_filters: appliedFiltersSchema.extend({ column: z.object({ key: text, name: z.string(), kind: z.string(), limit }) }),
  items: z.array(personRowSchema).max(100), next_cursor: z.string().nullable(),
});

export type ProcessReport = z.infer<typeof reportSchema>;
export type ProcessColumn = z.infer<typeof columnSchema>;
export type ProcessPieces = z.infer<typeof piecesSchema>;
export type ProcessFigure = ProcessReport["processes"][number];
export type PersonRow = z.infer<typeof personRowSchema>;
export type PeoplePage = z.infer<typeof peopleSchema>;
export type What = (typeof WHATS)[number];
/** What the report answers, with the process it is about: the one asked for, or the one with more people when nobody chose. */
export type ShownReport = { report: ProcessReport; template: string };
