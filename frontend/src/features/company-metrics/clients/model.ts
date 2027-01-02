import { z } from "zod";
import { processKindSchema } from "@/features/vacancy-lifecycle/model";
import { requesterSchema } from "../model";

/** `docs/contracts/clients-report-v1.md`: who asks for vacancies and how it goes with each one. */
const count = z.number().int().nonnegative().safe();
const median = z.number().nonnegative().finite().nullable();
const text = z.string().min(1);
const timestamp = z.string().datetime({ offset: true });
const vacancy = z.object({ draft_id: text, title: z.string().nullable(), kind: processKindSchema.optional(), root_draft_id: text.optional(), sequence: z.number().int().positive().nullable().optional() });
const dates = z.object({ from: text, to: text });

export const clientSchema = z.object({
  requester: requesterSchema, asked: count, seats: count, filled: count, open: count, closed: count, open_now: count, replacements: count, recent: count, before: count, areas: z.array(z.string()),
  delivery: z.object({ deliveries: count, median_business_days: median, on_time: count }),
  answers: z.object({
    total: count, yes: count, median_business_days: median, waiting: count,
    days: z.array(z.object({ business_days: count, answers: count })), reasons: z.array(z.object({ reason: z.string(), answers: count })),
  }).nullable(),
  hired: count, left: count,
  vacancies: z.array(z.object({ vacancy, published_at: timestamp, ended_at: timestamp.nullable(), state: z.enum(["open", "filled", "closed"]).catch("closed"), asked: z.boolean() })),
});
export const clientsReportSchema = z.object({
  definitions_version: text, period: z.object({ from: text, to: text, time_zone: text }), as_of: timestamp,
  total: z.object({ asked: count, seats: count, answers: count, median_business_days_to_answer: median, median_business_days_to_deliver: median }),
  stretches: z.object({ recent: dates, before: dates }),
  clients: z.array(clientSchema),
  waiting: z.array(z.object({ vacancy, requester: requesterSchema, candidates: count, since: timestamp, business_days: count })),
  choices: z.object({ processes: z.array(z.object({ template_id: z.string().nullable(), name: z.string() })) }),
});
export type ClientsReport = z.infer<typeof clientsReportSchema>;
export type ClientFigure = z.infer<typeof clientSchema>;
export type AskedVacancy = ClientFigure["vacancies"][number];
/** Which one it is, also the one that does not say who. */
export const clientKey = ({ requester }: Pick<ClientFigure, "requester">) => requester ? requester.id ?? requester.kind : "none";
