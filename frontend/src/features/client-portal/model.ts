import { z } from "zod";

/** Shapes of `docs/contracts/client-approval-v1.md` §6: what a contact of a client reads inside the portal. */
const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });

export const entrySchema = z.object({
  state: z.enum(["valid", "expired", "consumed"]),
  batch_id: id, contact_first_name: z.string(), recruiter_name: z.string(), agency_name: z.string(), vacancy_title: z.string(),
  count: z.number().int(), masked_email: z.string(),
});
export type Entry = z.infer<typeof entrySchema>;

export const newSessionSchema = z.object({ session_token: z.string().min(32), expires_at: instant, batch_id: id });

export const meSchema = z.object({ contact_name: z.string(), agency_name: z.string(), can_decide: z.boolean() });
export type Me = z.infer<typeof meSchema>;

export const batchSchema = z.object({
  id, vacancy_id: id.optional(), vacancy_title: z.string(), recruiter_name: z.string(), message: z.string(), sent_at: instant, due_at: instant.nullable(),
  total: z.number().int(), answered: z.number().int(), candidate_names: z.array(z.string()).optional(), availability_days: z.array(z.string()), client_note: z.string().nullable(),
});
export type Batch = z.infer<typeof batchSchema>;
export const batchListSchema = z.object({ items: z.array(batchSchema) });

const criterionSchema = z.object({
  label: z.string(), importance: z.enum(["required", "desirable"]), result: z.enum(["met", "not_met", "unknown"]), note: z.string().nullable(),
});
export type Criterion = z.infer<typeof criterionSchema>;

const messageSchema = z.object({
  author_kind: z.enum(["recruiter", "client_contact"]), author_name: z.string(), mine: z.boolean(), body: z.string(), created_at: instant,
});

export const submissionSchema = z.object({
  id, batch_id: id, vacancy_title: z.string(), recruiter_name: z.string(),
  status: z.enum(["sent", "approved", "rejected", "withdrawn"]),
  candidate_name: z.string(), candidate_role: z.string().nullable(), candidate_current_employer: z.string().nullable(),
  candidate_city: z.string().nullable(), candidate_experience_years: z.string().nullable(), candidate_can_start: z.string().nullable(),
  candidate_salary: z.object({ amount: z.number(), currency: z.string(), period: z.string() }).nullable(),
  candidate_phone: z.string().nullable(), candidate_email: z.string().nullable(),
  recruiter_note: z.string().nullable(), checklist: z.array(criterionSchema), has_cv: z.boolean(), cv_type: z.string().nullable(),
  decided_by: z.string().nullable(), decided_by_me: z.boolean(), decided_at: instant.nullable(), effective_at: instant.nullable(),
  can_change: z.boolean(), withdrawn_at: instant.nullable(), messages: z.array(messageSchema),
});
export type Submission = z.infer<typeof submissionSchema>;

export const groupSchema = z.object({ batch: batchSchema, items: z.array(submissionSchema) });
export type Group = z.infer<typeof groupSchema>;

export const REASONS = [
  { value: "lacks_experience", title: "Le falta experiencia" },
  { value: "wrong_profile", title: "El perfil no es lo que busco" },
  { value: "location_availability", title: "Por ubicación o disponibilidad" },
  { value: "already_have_someone", title: "Ya tengo a alguien más" },
  { value: "other", title: "Otro motivo" },
] as const;

export const MAX_MESSAGE = 2000;
export const MAX_COMMENT = 500;
export const MAX_DAYS = 10;

export const answered = (item: Submission) => item.status === "approved" || item.status === "rejected";
export const waiting = (item: Submission) => item.status === "sent";
export const visible = (items: Submission[]) => items.filter(item => item.status !== "withdrawn");

/** The next candidate without an answer after `from`, going around once. */
export function nextWaiting(items: Submission[], from?: string): Submission | undefined {
  const start = items.findIndex(item => item.id === from) + 1;
  return [...items.slice(start), ...items.slice(0, start)].find(item => waiting(item) && item.id !== from);
}

const PARTICLES = new Set(["de", "del", "la", "las", "los", "y"]);
const isParticle = (word: string | undefined) => word !== undefined && PARTICLES.has(word.toLocaleLowerCase("es-MX"));

/**
 * How people are called: with four words or more the second one is a given name («Ana Sofía», «Jorge Luis»), unless a
 * particle says that the family name has already started («Óscar de la Garza», «Regina Cruz de Alba»).
 */
export function givenName(full: string): string {
  const words = full.trim().split(/\s+/);
  const two = words.length >= 4 && !isParticle(words[1]) && !(words.length === 4 && isParticle(words[2]));
  return two ? words.slice(0, 2).join(" ") : words[0] ?? "";
}

export function initials(full: string): string {
  const rest = full.trim().slice(givenName(full).length).split(/\s+/).filter(word => word && !isParticle(word));
  return `${full.trim()[0] ?? ""}${rest[0]?.[0] ?? ""}`.toLocaleUpperCase("es-MX");
}

export function listNames(names: string[]): string {
  return new Intl.ListFormat("es", { type: "conjunction" }).format(names);
}

/** Who is in a group: «Ana Sofía Beltrán», «Ana Sofía y Jorge Luis», «Ana Sofía, Jorge Luis y 3 más». Empty while nobody says it. */
export function groupPeople({ candidate_names: names = [], total }: Pick<Batch, "candidate_names" | "total">): string {
  if (names.length === 0) return "";
  if (total === 1) return names[0];
  return total <= names.length ? listNames(names.map(givenName)) : `${names.slice(0, 2).map(givenName).join(", ")} y ${total - Math.min(2, names.length)} más`;
}

/** How many and how far, when the names do not already say it. */
export function groupProgress({ candidate_names: names = [], total, answered }: Pick<Batch, "candidate_names" | "total" | "answered">): string {
  const some = answered > 0 && answered < total;
  if (names.length > 0 && total <= names.length) return some ? `Respondiste ${answered} de ${total}` : "";
  return `${total} ${total === 1 ? "candidato" : "candidatos"}${some ? `, respondiste ${answered}` : ""}`;
}

const PERIODS: Readonly<Record<string, string>> = { monthly: "al mes", annual: "al año" };

/** Amounts travel in cents. */
export function salaryText(salary: NonNullable<Submission["candidate_salary"]>): string {
  const digits = salary.amount % 100 === 0 ? 0 : 2;
  const amount = new Intl.NumberFormat("es-MX", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(salary.amount / 100);
  const period = PERIODS[salary.period];
  return `Espera $${amount}${salary.currency === "MXN" ? "" : ` ${salary.currency}`}${period ? ` ${period}` : ""}`;
}

export function yearsText(years: string): string {
  if (years === "0") return "Sin experiencia previa";
  return `${years} ${years === "1" ? "año" : "años"} de experiencia`;
}

/** «en 2 semanas» reads on from «Puede empezar»; the rest is kept as the recruiter wrote it. */
export function startText(value: string): string {
  if (/^(inmediat[ao]|de inmediato|ya)\b/i.test(value)) return "Puede empezar ya";
  return `Puede empezar ${value.charAt(0).toLocaleLowerCase("es-MX")}${value.slice(1)}`;
}

/** Working days after `today` (a `YYYY-MM-DD` calendar day): the days a client can offer for an interview. */
export function workingDays(today: string, count: number): string[] {
  const day = new Date(`${today}T12:00:00Z`);
  const out: string[] = [];
  while (out.length < count) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) out.push(day.toISOString().slice(0, 10));
  }
  return out;
}
