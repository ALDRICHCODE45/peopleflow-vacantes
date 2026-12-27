import { z } from "zod";

/** Shapes of `docs/contracts/client-approval-v1.md` §5.1: who asks the agency for people, and the persons who look at them. */
const id = z.string().uuid();

export const clientSchema = z.object({ id, kind: z.enum(["client", "internal_area"]), name: z.string(), active_contacts: z.number().int().nonnegative() });
export type Client = z.infer<typeof clientSchema>;
export type ClientKind = Client["kind"];
export const KIND: Readonly<Record<ClientKind, string>> = { client: "Cliente", internal_area: "Área interna" };
/** A name as somebody looks for it: without accents or capitals. */
export const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export const byName = (a: Client, b: Client) => plain(a.name).localeCompare(plain(b.name), "es-MX");
export const clientPageSchema = z.object({ items: z.array(clientSchema), next_cursor: z.string().nullable() });

export const contactSchema = z.object({
  id, full_name: z.string(), email: z.string(), phone: z.string().nullable(), can_decide: z.boolean(), disabled_at: z.string().nullable(),
  // Only the list says these two.
  email_bounced: z.boolean().optional(), reminders_off: z.boolean().optional(),
});
export type Contact = z.infer<typeof contactSchema>;
export const contactListSchema = z.object({ items: z.array(contactSchema) });

/** The address is part of who they are: it is written once and cannot be edited. */
export const contactEditSchema = z.object({ full_name: z.string().trim().min(1).max(120), phone: z.string().trim().min(1).max(30).nullable(), can_decide: z.boolean() }).strict();
export type ContactEdit = z.infer<typeof contactEditSchema>;
export const contactBodySchema = contactEditSchema.extend({ email: z.string().trim().min(3).max(320) }).strict();
export type ContactBody = z.infer<typeof contactBodySchema>;

export const envelopeSchema = z.object({
  code: z.string(), fields: z.array(z.object({ field: z.string(), code: z.string() })).optional(),
  // Each conflict brings its own: whoever knows its code reads it from `Failure.data`.
  data: z.object({ items: z.array(z.object({ participation_id: id, reason: z.string() })).optional() }).passthrough().optional(),
});
export type Failure = {
  ok: false; code: string; fields?: { field: string; code: string }[]; rejected?: { participation_id: string; reason: string }[];
  /** What a conflict brings to go on, unread. */
  data?: unknown;
  /** For the technical line of an error, never for a decision. */
  reference: { status?: number; code?: string };
};
export type Result<T> = { ok: true; data: T } | Failure;
