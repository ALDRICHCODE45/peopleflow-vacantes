import { z } from "zod";
import { interviewSchema } from "@/features/interview-guest/model";

const id = z.string().uuid();
/** An interview where this contact is invited (interviews-v1 §7), beside the candidate they were sent. */
export const mineSchema = interviewSchema.extend({ id, submission_id: id.nullable(), batch_id: id.nullable() });
export type Mine = z.infer<typeof mineSchema>;

/** One that cannot be read never hides the others, nor the page: its email says the same. */
export const mineListSchema = z.object({ items: z.array(z.unknown()).transform(items => items.flatMap(item => {
  const read = mineSchema.safeParse(item);
  return read.success ? [read.data] : [];
})) });
