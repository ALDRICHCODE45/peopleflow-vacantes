import { z } from "zod";
import { processKindSchema } from "@/features/vacancy-lifecycle/model";
import { personSchema, requesterSchema } from "../model";

/** `docs/contracts/delivery-time-v1.md`: how long a vacancy takes until its last promised candidate arrives. */
const count = z.number().int().nonnegative().safe();
const median = z.number().nonnegative().finite();
const text = z.string().min(1);
const timestamp = z.string().datetime({ offset: true });
const vacancy = z.object({ draft_id: text, title: z.string().nullable(), kind: processKindSchema.optional(), root_draft_id: text.optional(), sequence: z.number().int().positive().nullable().optional() });
const line = z.array(z.object({ date: text, median_business_days: median }));
const stretch = z.object({ from: text, to: text, deliveries: count, median_business_days: median.nullable() });
const kind = z.array(z.object({ id: z.string(), name: z.string(), deliveries: count, median_business_days: median }));

export const deliverySchema = z.object({
  vacancy, requester: requesterSchema, people: z.array(text), template: z.object({ id: text, name: z.string() }).nullable(), area: z.string(), level: z.string(),
  published_at: timestamp, first_at: timestamp, delivered_at: timestamp,
  business_days: count, business_days_to_first: count, stopped_business_days: count, target: count, business_days_late: count.nullable(),
});
export const deliveryTimeSchema = z.object({
  definitions_version: text, period: z.object({ from: text, to: text, time_zone: text }), as_of: timestamp,
  total: z.object({ deliveries: count, median_business_days: median.nullable(), median_business_days_to_first: median.nullable(), on_time: count, stopped: count, without_goal: count }),
  trend: z.object({ recent: stretch, before: stretch }),
  line, deliveries: z.array(deliverySchema),
  people: z.array(z.object({ person: personSchema, deliveries: count, median_business_days: median, mostly: z.string().nullable(), line })),
  kinds: z.object({ area: kind, level: kind, template: kind, requester: kind }),
  pending: z.array(z.object({
    vacancy, requester: requesterSchema, people: z.array(text), published_at: timestamp, business_days: count, commitment_date: text,
    business_days_left: z.number().int(), delivered: count, target: count, stopped: z.boolean(),
  })),
  names: z.array(personSchema),
  choices: z.object({ processes: z.array(z.object({ template_id: z.string().nullable(), name: z.string() })) }),
});

export type DeliveryTime = z.infer<typeof deliveryTimeSchema>;
export type Delivery = z.infer<typeof deliverySchema>;
export type Undelivered = DeliveryTime["pending"][number];
export type PersonTime = DeliveryTime["people"][number];
export const KINDS = ["area", "level", "template", "requester"] as const;
export type Kind = (typeof KINDS)[number];
