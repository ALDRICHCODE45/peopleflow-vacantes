import { calendarDay } from "@/features/client-portal/dates";
import { givenName, listNames, type Group, type Submission as PortalSubmission } from "@/features/client-portal/model";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { formatUnits, monthlyAmount, type SalaryCurrency } from "@/lib/expected-salary";
import { allowedMoveTargets } from "@/features/pipeline-movement/helpers";
import { evaluateCriterion } from "@/features/vacancy-checklist/evaluate";
import type { Criterion, Mark } from "@/features/vacancy-checklist/model";
import type { ClientSettings } from "@/features/process-templates/model";
import type { Contact, Known, Overview, SendBody, Submission } from "./model";

/** What the recruiter decides in the dialog. Everything else is read from the board or from the server. */
export type Draft = {
  batchId: string;
  contacts: string[];
  /** Null while the suggested message is untouched: it follows the chosen people. */
  message: string | null;
  notes: Record<string, string>;
  starts: Record<string, string>;
  salaries: Record<string, string>;
  /** `notes` are the recruiter's own words on each criterion. They were written for the team, so showing them is a decision, never the default. */
  share: { checklist: boolean; notes: boolean; cv: boolean; salary: boolean; contact: boolean };
  due: "soon" | "week" | "custom" | "none";
  /** The custom day chosen in the calendar, as YYYY-MM-DD. */
  customDate: string | null;
  autoAdvance: boolean;
  /** Null is «each one to its next stage». */
  target: string | null;
  consent: boolean;
};

/** A weekend is not a day to ask for an answer. */
function skipWeekend(day: Date): void {
  while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
}

/** A send starts as its vacancy says. The notes, the salary and the contact are a decision of each send, never a starting value. */
export function newDraft(batchId: string, client: ClientSettings, now = new Date()): Draft {
  const day = new Date(now);
  day.setDate(day.getDate() + client.days);
  skipWeekend(day);
  const due = client.days === 7 ? "week" : client.days === 2 ? "soon" : "custom";
  return {
    batchId, contacts: [], message: client.message, notes: {}, starts: {}, salaries: {},
    share: { checklist: client.requirements, notes: false, cv: client.cv, salary: false, contact: false },
    due, customDate: due === "custom" ? [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join("-") : null,
    autoAdvance: client.auto_advance, target: null, consent: false,
  };
}

export function suggestedMessage(contacts: Contact[], items: Participation[], title: string): string {
  const who = contacts.length > 0 && contacts.length <= 3 ? `${listNames(contacts.map(contact => givenName(contact.full_name)))}, ` : "";
  const people = items.length === 1 ? givenName(items[0].candidate.full_name) : `estos ${items.length} candidatos`;
  const text = `te ${items.length === 1 ? "presento a" : "comparto"} ${people} para ${title}.`;
  return who ? `${who}${text}` : text.replace(/^t/, "T");
}

/** The end of the day, in the recruiter's own time: «el viernes» includes the whole Friday. */
export function dueDate(due: Draft["due"], now = new Date(), customDate: string | null = null): Date | null {
  if (due === "none") return null;
  if (due === "custom") {
    if (!customDate) return null;
    const [y, m, d] = customDate.split("-").map(Number);
    const day = new Date(y, m - 1, d, 23, 59, 0, 0);
    return day;
  }
  const day = new Date(now);
  day.setDate(day.getDate() + (due === "soon" ? 2 : 7));
  skipWeekend(day);
  day.setHours(23, 59, 0, 0);
  return day;
}

export type StageChoice = { id: string; name: string; detail: string; blocked: boolean };
export type StagePlan =
  | { kind: "same"; current: string; next: string | null; choices: StageChoice[] }
  /** They come from different stages, so there is one thing to say: each one goes to its own next. `stays` is where some already wait for the client. */
  | { kind: "mixed"; blocked: string[]; stays: string | null };

/**
 * One step forward, staying, or going back; the pipeline never skips a stage, and nobody is hired by sending them. Whoever is
 * already in a column where the client is waited for stays there: moving them would skip the answer that the column is for.
 */
export function stagePlan(board: Board, items: Participation[], awaits: ReadonlySet<string> = new Set()): StagePlan {
  const next = (item: Participation) => {
    if (awaits.has(item.stage_id)) return board.stages.find(entry => entry.id === item.stage_id);
    const stage = board.stages[board.stages.findIndex(entry => entry.id === item.stage_id) + 1];
    return stage && stage.kind !== "placement" ? stage : undefined;
  };
  const stages = new Set(items.map(item => item.stage_id));
  if (stages.size !== 1) return { kind: "mixed", blocked: items.filter(item => !next(item)).map(item => item.candidate.full_name), stays: board.stages.find(stage => awaits.has(stage.id) && stages.has(stage.id))?.name ?? null };
  const [current] = stages;
  const here = board.stages.findIndex(stage => stage.id === current), waiting = awaits.has(current);
  const allowed = new Set(allowedMoveTargets(board, items[0]).map(stage => stage.id));
  const choices = board.stages.filter(stage => stage.kind !== "placement").map(stage => {
    const index = board.stages.indexOf(stage);
    const blocked = index !== here && !allowed.has(stage.id);
    return {
      id: stage.id, name: stage.name, blocked,
      detail: blocked ? `Antes tienen que pasar por «${board.stages[here + 1]?.name ?? ""}»` : index === here ? waiting ? "Aquí esperan su respuesta. Recomendada" : "No se mueven" : index === here + 1 ? waiting ? "La que sigue" : "La que sigue. Recomendada" : "Los regresa",
    };
  });
  return { kind: "same", current, next: next(items[0])?.id ?? null, choices };
}

/** The stage a send will ask for: the choice, or the proposed one. Undefined means that there is no valid one yet. */
export function effectiveTarget(plan: StagePlan, target: string | null): string | null | undefined {
  if (plan.kind === "mixed") return plan.blocked.length ? undefined : null;
  const chosen = target ?? plan.next;
  return chosen && plan.choices.some(choice => choice.id === chosen && !choice.blocked) ? chosen : undefined;
}

export function nextAfter(board: Board, stage: string): Board["stages"][number] | undefined {
  return board.stages[board.stages.findIndex(entry => entry.id === stage) + 1];
}

/** Pesos as a person types them: «32,000», «$32000», «32000.50». Null when it is not an amount. */
export function cents(value: string): number | null {
  const clean = value.replace(/[$,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const amount = Math.round(Number(clean) * 100);
  return amount > 0 ? amount : null;
}

/** The monthly amount in the box: what the recruiter wrote (an emptied box stays empty) or what the candidate said when applying. */
export const salaryText = (draft: Draft, item: Participation): string => draft.salaries[item.id] ?? (item.expected_salary ? formatUnits(monthlyAmount(item.expected_salary)) : "");
/** Each person keeps their own currency: one group may mix them. */
export const salaryCurrency = (item: Participation): SalaryCurrency => item.expected_salary?.currency ?? "MXN";

export type Problem = { field: "contacts" | "message" | "stage" | "consent" | "salary"; participation?: string; text: string };

/** Everything that keeps the send from going out, in the order of the form. */
export function problems(draft: Draft, contacts: Contact[], items: Participation[], plan: StagePlan, message: string): Problem[] {
  const out: Problem[] = [];
  const chosen = contacts.filter(contact => draft.contacts.includes(contact.id));
  if (chosen.length === 0) out.push({ field: "contacts", text: "Elige quién los recibe" });
  else if (!chosen.some(contact => contact.can_decide)) out.push({ field: "contacts", text: "Elige al menos a una persona que pueda responder" });
  if (!message.trim()) out.push({ field: "message", text: "Escribe un mensaje" });
  if (draft.share.salary) {
    for (const item of items) if (salaryText(draft, item).trim() && cents(salaryText(draft, item)) === null) out.push({ field: "salary", participation: item.id, text: "Escribe solo la cantidad, por ejemplo 32,000" });
    if (!items.some(item => salaryText(draft, item).trim())) out.push({ field: "salary", participation: items[0]?.id, text: "Escribe cuánto espera al menos una persona, o no lo muestres" });
  }
  if (effectiveTarget(plan, draft.target) === undefined) out.push({ field: "stage", text: plan.kind === "mixed" ? `${listNames(plan.blocked.map(givenName))} no ${plan.blocked.length === 1 ? "tiene" : "tienen"} una etapa siguiente. Envíalos por separado para elegirla` : "Elige una etapa" });
  if (!draft.consent) out.push({ field: "consent", text: "Confírmalo para poder enviar. Si alguien no lo sabe, avísale primero" });
  return out;
}

const checklistOf = (item: Participation, criteria: readonly Criterion[], marks: readonly Mark[]) => criteria.map(criterion => {
  const mark = marks.find(entry => entry.participation_id === item.id && entry.criterion_id === criterion.id);
  return { criterion, mark, result: evaluateCriterion(criterion, item, mark).result };
});
const text = (value: string | undefined) => value?.trim() || null;

export function sendBody(draft: Draft, overview: Overview, items: Participation[], plan: StagePlan, message: string, criteria: readonly Criterion[], marks: readonly Mark[], now = new Date()): SendBody | null {
  const target = effectiveTarget(plan, draft.target);
  if (!overview.client || target === undefined) return null;
  return {
    batch_id: draft.batchId, client_id: overview.client.id, contact_ids: draft.contacts, message: message.trim(), due_at: dueDate(draft.due, now, draft.customDate)?.toISOString() ?? null, target_stage_id: target,
    consent_basis: draft.share.salary ? "explicit_consent" : "candidate_informed",
    share: { cv: draft.share.cv, salary: draft.share.salary, contact: draft.share.contact },
    // Only when it says something: a page newer than the API must still be able to send.
    ...(!draft.autoAdvance ? { auto_advance: false } : {}),
    // The pay is financial data: showing it needs their written permission, not only that they know.
    candidates: items.map(item => {
      const amount = draft.share.salary ? cents(salaryText(draft, item)) : null;
      return {
        participation_id: item.id, recruiter_note: text(draft.notes[item.id]), can_start: text(draft.starts[item.id]), expected_salary: amount === null ? null : { amount, currency: salaryCurrency(item), period: "monthly" },
        checklist: draft.share.checklist && criteria.length ? checklistOf(item, criteria, marks).map(({ criterion, mark, result }) => ({ id: criterion.id, result, share_note: draft.share.notes && Boolean(mark?.note) })) : null,
      };
    }),
  };
}

/** The group exactly as the client's own screen takes it. What the server has not answered yet is simply not there. */
export function previewGroup(draft: Draft, items: Participation[], known: readonly Known[], message: string, title: string, recruiter: string, criteria: readonly Criterion[], marks: readonly Mark[], now = new Date()): Group {
  const batch = "00000000-0000-4000-8000-000000000000";
  const people = items.map((item): PortalSubmission => {
    const facts = known.find(entry => entry.participation_id === item.id);
    const amount = draft.share.salary ? cents(salaryText(draft, item)) : null;
    const word = item.cv.name.toLowerCase().endsWith(".docx");
    return {
      id: item.id, batch_id: batch, vacancy_title: title, recruiter_name: recruiter, status: "sent", candidate_name: facts?.disclosed.full_name ?? item.candidate.full_name,
      candidate_role: facts?.disclosed.professional_title ?? null, candidate_current_employer: facts?.disclosed.current_company ?? null, candidate_city: facts?.disclosed.location ?? null,
      candidate_experience_years: facts?.disclosed.years_of_experience ?? null, candidate_can_start: text(draft.starts[item.id]),
      candidate_salary: amount === null ? null : { amount, currency: salaryCurrency(item), period: "monthly" },
      candidate_phone: draft.share.contact ? facts?.disclosed.phone ?? null : null, candidate_email: draft.share.contact ? facts?.disclosed.email ?? null : null,
      recruiter_note: text(draft.notes[item.id]),
      checklist: draft.share.checklist ? checklistOf(item, criteria, marks).map(({ criterion, mark, result }) => ({ label: criterion.label, importance: criterion.importance, result, note: draft.share.notes ? mark?.note ?? null : null })) : [],
      has_cv: draft.share.cv && Boolean(facts?.has_cv), cv_type: draft.share.cv && facts?.has_cv ? word ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf" : null,
      decided_by: null, decided_by_me: false, decided_at: null, effective_at: null, can_change: false, withdrawn_at: null, messages: [],
    };
  });
  return { batch: { id: batch, vacancy_title: title, recruiter_name: recruiter, message, sent_at: now.toISOString(), due_at: dueDate(draft.due, now, draft.customDate)?.toISOString() ?? null, total: items.length, answered: 0, availability_days: [], client_note: null }, items: people };
}

/** The latest submission of each candidate: the list comes newest first. */
export function latestByCandidate(items: readonly Submission[]): Map<string, Submission> {
  const out = new Map<string, Submission>();
  for (const item of items) if (!out.has(item.participation_id)) out.set(item.participation_id, item);
  return out;
}

/** An advance can be taken back while the candidate is still where it left them; the server has the last word. */
export const canUndo = (submission: Submission, item: Participation) => submission.outcome?.moved === true && item.discard === null && item.stage_id === submission.outcome.to_stage_id;

/** What the client's answer did, in one line. Null while its ten minutes run, and for a rejection that moved nobody. */
export function outcomeText(submission: Submission, stageName: (id: string) => string, item?: Participation): string | null {
  const outcome = submission.outcome;
  if (outcome && submission.status === "rejected") {
    const to = `«${stageName(outcome.to_stage_id ?? "")}»`;
    return outcome.moved ? `Regresó solo a ${to}` : outcome.reason === "undone" ? `Lo dejaste en ${to}` : null;
  }
  if (!outcome || submission.status !== "approved") return null;
  if (outcome.moved) return `Avanzó solo a «${stageName(outcome.to_stage_id ?? "")}»`;
  switch (outcome.reason) {
    case "undone": return `Lo regresaste a «${stageName(outcome.to_stage_id ?? "")}»`;
    // Whoever moved or discarded them since has already done it.
    case "manual": return item && (item.discard || Date.parse(item.moved_at) > Date.parse(submission.effective_at ?? "")) ? "Elegiste moverlo tú" : "Te toca moverlo";
    case "next_is_placement": return "Lo que sigue es contratarlo, y eso lo decides tú";
    case "already_moved": return "Ya lo habías movido, así que se quedó donde estaba";
    case "candidate_discarded": return "Ya estaba descartado";
    case "vacancy_closed": return "La vacante ya había cerrado, así que no se movió";
    default: return null;
  }
}

/** Why a candidate cannot be chosen now, in the recruiter's words; null when they can. */
export function cannotSend(item: Participation, board: Board, latest: Submission | undefined): string | null {
  if (item.discard) return "Está descartado";
  if (board.stages.some(stage => stage.id === item.stage_id && stage.kind === "placement")) return "Ya está contratado";
  if (latest?.status === "sent") return `Ya lo tiene ${recipientsText(latest)}`;
  return null;
}

export function recipientsText(item: Submission): string {
  const names = item.recipients.map(recipient => givenName(recipient.full_name));
  return names.length > 2 ? `${names[0]} y ${names.length - 1} más` : listNames(names);
}

export const REJECTED_TEXT: Readonly<Record<string, string>> = {
  not_found: "ya no está en esta vacante", discarded: "fue descartado", submission_open: "ya lo tiene este cliente", stage_skip: "no puede saltarse una etapa",
  placement: "no puede pasar a contratación con un envío", invalid_stage: "no puede pasar a esa etapa", checklist_changed: "tiene una lista de requisitos que cambió mientras preparabas el envío",
  needs_pending: "todavía no tiene lo que pide su columna. Complétalo, o muévelo tú primero",
  own_contact: "tiene el mismo correo que una de las personas que revisan. Elige a otra persona o corrige el correo",
};

export const today = (now = new Date()) => calendarDay(now, Intl.DateTimeFormat().resolvedOptions().timeZone);
