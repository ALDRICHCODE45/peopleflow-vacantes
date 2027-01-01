import { Bell, Brain, CalendarDays, ListChecks, ShieldCheck, ThumbsUp, UserStar, Zap, type LucideIcon } from "lucide-react";
import { discardCatalog } from "@/features/pipeline-movement/discard-text";
import { columnIcon } from "@/features/process-templates/icons";
import { number, plural } from "../model";
import type { ProcessColumn, ProcessFigure, ProcessPieces, ProcessReport, What } from "./model";

/** The words of the report: what each figure says, always with the names the company gave to its own process. */
export const people = (count: number) => plural(count, "persona", "personas");
/** «6 días». They are business days; leaving the day they arrived is not «0 días». */
export const days = (value: number) => value === 0 ? "El mismo día" : plural(value, "día", "días");
/** The same inside a sentence. */
const inDays = (value: number) => value === 0 ? "el mismo día" : `en ${plural(value, "día", "días")}`;
export const percent = (part: number, whole: number) => whole > 0 ? `${Math.round(part / whole * 100)}%` : null;

export const WITHOUT_TEMPLATE_NAME = "Sin plantilla";
export const EVERY_PROCESS_NAME = "Todos tus procesos";
export const processName = (process: Pick<ProcessFigure, "template_id" | "name">) => process.template_id === null ? WITHOUT_TEMPLATE_NAME : process.name.trim() || "Plantilla sin nombre";

/** The last column: whoever is there was hired. */
export const isLast = (column: Pick<ProcessColumn, "kind">) => column.kind === "placement";
/** The client takes part in it. */
export const isClients = ({ pieces }: Pick<ProcessColumn, "pieces">) => Boolean(pieces.client?.configured || (pieces.interviews?.configured && pieces.interviews.with === "client"));
/** It usually takes more than what the company asked for: the same measure as «donde más se detiene tu gente». */
export const isSlow = (column: Pick<ProcessColumn, "kind" | "median_business_days" | "limit">) => !isLast(column) && column.median_business_days !== null && column.median_business_days > column.limit.max;
/** One limit, or from which to which when the vacancies differ. */
export const limitText = ({ min, max }: ProcessColumn["limit"]) => min === max ? plural(max, "día", "días") : `${number.format(min)} a ${plural(max, "día", "días")}`;
export const finished = (column: ProcessColumn) => column.moved_on + column.moved_back + column.left;

/** The same drawing as in the map of the process. */
export function iconOf(column: Pick<ProcessColumn, "kind" | "pieces">): LucideIcon {
  if (column.kind !== "custom") return columnIcon({ key: column.kind } as Parameters<typeof columnIcon>[0]);
  if (column.pieces.client?.configured) return ThumbsUp;
  if (column.pieces.team?.configured) return ShieldCheck;
  if (column.pieces.interviews?.configured) return CalendarDays;
  return columnIcon({ key: "own_1" } as Parameters<typeof columnIcon>[0]);
}

/** Why they left; «Otro» says of whom, because both sides have it. */
export function reasonLabel({ group, key: reason }: { group: string; key: string }): string {
  if (reason === "other") return group === "candidate" ? "Otro motivo del candidato" : "Otro motivo de la empresa";
  const reasons: readonly { key: string; label: string }[] = discardCatalog.find(side => side.group === group)?.reasons ?? [];
  return reasons.find(({ key }) => key === reason)?.label ?? "Sin motivo anotado";
}

export type Tone = "good" | "bad" | "moved" | "quiet";
export type Row = { label: string; value: number; tone: Tone };
/** One thing the company configured in a column, with what came of it. `short` is what the river has room for. */
export type Piece = { id: string; icon: LucideIcon; title: string; detail: string; rows: Row[]; notes: string[]; short: string };
const row = (label: string, value: number, tone: Tone): Row => ({ label, value, tone });
const some = (rows: Row[]) => rows.filter(({ value }) => value > 0);
const only = (notes: (string | false | null | undefined)[]) => notes.filter((note): note is string => Boolean(note));
const counted = (count: number, one: string, many: string) => `${number.format(count)} ${count === 1 ? one : many}`;

const WITH: Record<NonNullable<ProcessPieces["interviews"]>["with"], string> = {
  recruiter: "Entrevista con tu equipo", client: "Entrevista con tu cliente", both: "Entrevista con tu equipo y tu cliente", "": "Entrevistas",
};
const WHEN: Record<ProcessPieces["automations"][number]["when"], string> = {
  answers_wanted: "Cuando alguien contesta lo que buscas.", checklist_done: "Cuando se completa lo obligatorio de la checklist.",
  test_finished: "Cuando alguien termina su evaluación.", interview_done: "Cuando la entrevista ya se hizo.",
};
/** «Después del no, 3 volvieron a una columna anterior y 4 salieron del proceso.» */
function afterNo({ moved_on, moved_back, left, here }: NonNullable<ProcessPieces["client"]>["after_no"]): string | null {
  const parts = only([
    moved_back > 0 && counted(moved_back, "volvió a una columna anterior", "volvieron a una columna anterior"), left > 0 && counted(left, "salió del proceso", "salieron del proceso"),
    moved_on > 0 && counted(moved_on, "siguió adelante", "siguieron adelante"), here > 0 && counted(here, "sigue aquí", "siguen aquí"),
  ]);
  return parts.length ? `Después del no, ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}` : parts[0]}.` : null;
}
const alone = (count: number) => count > 0 && `${counted(count, "pasó sola", "pasaron solas")} a la siguiente columna.`;
/** At most three clients, the ones who answered most. */
function byClient(client: NonNullable<ProcessPieces["client"]>): string | null {
  const told = client.by_client.filter(({ name, median_business_days }) => median_business_days !== null && name?.trim()).slice(0, 3);
  if (told.length > 1) return told.map(({ name, median_business_days }) => `${name!.trim()} contesta ${inDays(median_business_days!)}.`).join(" ");
  return client.median_business_days_to_answer === null ? null : `${told[0]?.name?.trim() ?? "Tu cliente"} contesta ${inDays(client.median_business_days_to_answer)}.`;
}

/** What was configured in the column and its figures, in the order things happen. `next`: the column that follows, when there is one process. */
export function piecesOf({ pieces }: Pick<ProcessColumn, "pieces">, next?: string): Piece[] {
  const out: Piece[] = [];
  const { tests, requirements, interviews, team, client, automations, notices } = pieces;
  if (tests) out.push({
    id: "tests", icon: Brain, title: "Evaluación", detail: tests.sent ? `Se ${tests.sent === 1 ? "mandó 1" : `mandaron ${number.format(tests.sent)}`}.` : "Todavía no se ha mandado ninguna.",
    rows: some([row("La terminaron", tests.finished, "good"), row("Sin terminar", tests.waiting, "quiet"), row("Canceladas", tests.cancelled, "quiet")]),
    notes: only([tests.median_business_days_to_finish !== null && `La terminan ${inDays(tests.median_business_days_to_finish)}, la mitad de las veces.`]),
    short: tests.sent ? `${number.format(tests.finished)} de ${number.format(tests.sent)}` : "Evaluación",
  });
  if (requirements) out.push({
    id: "requirements", icon: ListChecks, title: "Checklist", detail: requirements.people ? `Se revisó a ${people(requirements.people)}.` : "Todavía no se ha revisado a nadie.",
    rows: some([row("Requisitos que sí cumplen", requirements.met, "good"), row("Requisitos que no cumplen", requirements.not_met, "bad")]), notes: [],
    short: requirements.people ? counted(requirements.people, "revisada", "revisadas") : "Checklist",
  });
  if (interviews) out.push({
    id: "interviews", icon: CalendarDays, title: WITH[interviews.with], detail: interviews.scheduled ? `${counted(interviews.scheduled, "agendada", "agendadas")}.` : "Todavía no se ha agendado ninguna.",
    rows: some([
      row("Se hicieron", interviews.took_place, "good"), row("No llegaron", interviews.no_show, "bad"), row("Hay que cambiarlas de día", interviews.to_reschedule, "moved"),
      row("Por venir", interviews.upcoming, "quiet"), row("Falta decir cómo fueron", interviews.unrecorded, "moved"), row("Canceladas", interviews.cancelled, "quiet"),
    ]),
    notes: only([interviews.median_business_days_to_schedule !== null && (interviews.median_business_days_to_schedule === 0 ? "Se agendan el mismo día que llegan aquí."
      : `Entre que llegan aquí y se agenda su entrevista ${interviews.median_business_days_to_schedule === 1 ? "pasa" : "pasan"} ${plural(interviews.median_business_days_to_schedule, "día", "días")}.`)]),
    short: interviews.scheduled ? `${number.format(interviews.took_place)} de ${number.format(interviews.scheduled)}` : "Entrevista",
  });
  if (team) out.push({
    id: "team", icon: UserStar, title: "Visto bueno de tu equipo", detail: team.asked ? `Se pidió ${counted(team.asked, "vez", "veces")}.` : "Todavía no se ha pedido ninguno.",
    rows: some([row("Dijeron que sí", team.approved, "good"), row("Dijeron que no", team.rejected, "bad"), row("Sin contestar", team.waiting, "quiet"), row("Ya no hizo falta", team.closed, "quiet")]),
    notes: only([team.median_business_days_to_answer !== null && `Tu equipo contesta ${inDays(team.median_business_days_to_answer)}.`, alone(team.moved_alone), afterNo(team.after_no)]),
    short: team.asked ? `${number.format(team.approved)} sí` : "Visto bueno",
  });
  if (client) out.push({
    id: "client", icon: ThumbsUp, title: "Visto bueno de tu cliente", detail: client.asked ? `Se pidió ${counted(client.asked, "vez", "veces")}.` : "Todavía no se ha pedido ninguno.",
    rows: some([row("Le interesa", client.approved, "good"), row("Dijo que no", client.rejected, "bad"), row("Sin contestar", client.waiting, "quiet"), row("Las retiraste antes", client.withdrawn, "quiet")]),
    notes: only([byClient(client), alone(client.moved_alone), afterNo(client.after_no)]),
    short: client.asked ? `${number.format(client.approved)} sí` : "Cliente",
  });
  for (const { moved, undone, proposed, accepted, dismissed, waiting, when } of automations) {
    const proposes = proposed > 0 && moved === 0, to = next ? `a ${next}` : "a la siguiente columna";
    out.push({
      id: `automation-${when}`, icon: Zap, title: proposes ? `Te propone pasarlas ${to}` : moved > 0 ? `Pasan solas ${to}` : "Automatización", detail: WHEN[when],
      rows: some([row("Pasaron solas", moved - undone, "good"), row("Lo deshiciste", undone, "moved"), row("Aceptaste", accepted, "good"), row("Descartaste", dismissed, "quiet"), row("Por decidir", waiting, "moved")]),
      notes: moved + proposed ? [] : ["Está encendida, pero todavía no le ha tocado a nadie."],
      short: moved ? counted(moved, "sola", "solas") : proposed ? `${number.format(accepted)} de ${number.format(proposed)}` : "Automática",
    });
  }
  if (notices) out.push({
    id: "notices", icon: Bell, title: "Aviso al llegar", detail: notices.told ? `Se avisó de ${people(notices.told)}.` : "Todavía no se ha avisado de nadie.",
    rows: some([row("Atendidos", notices.done, "good"), row("Sin atender", notices.waiting, "moved"), row("Ya no hicieron falta", Math.max(0, notices.told - notices.done - notices.waiting), "quiet")]), notes: [],
    short: notices.told ? `${number.format(notices.done)} de ${number.format(notices.told)}` : "Aviso",
  });
  return out;
}

/** What happened with everybody who arrived (PR3): it adds up to them. */
export function fateOf(column: ProcessColumn): (Row & { what: What })[] {
  const all: (Row & { what: What })[] = [
    { what: "hired", ...row("Contratadas", column.hired, "good") }, { what: "moved_on", ...row("Siguieron", column.moved_on, "good") },
    { what: "moved_back", ...row("Volvieron a una columna anterior", column.moved_back, "moved") }, { what: "left", ...row("Salieron del proceso", column.left, "bad") },
    { what: "here", ...row("Siguen aquí", column.here, "quiet") }, { what: "ended", ...row("Seguían aquí cuando cerró la vacante", column.ended, "quiet") },
  ];
  return all.filter(({ value }) => value > 0);
}

/** What matters most, said in words. `strong` is the column it names. */
export function headline({ total, columns }: Pick<ProcessReport, "total" | "columns">): { before: string; strong?: string; after?: string } {
  const { slowest } = total;
  if (slowest) return { before: "Donde más se detiene tu gente es en ", strong: slowest.name, after: `: tarda ${plural(slowest.median_business_days, "día", "días")} y tu límite es de ${number.format(slowest.limit)}.` };
  const stalled = columns.reduce((sum, column) => sum + column.stalled, 0);
  if (stalled) return { before: `En general tu gente avanza dentro de tus límites, pero hoy hay ${plural(stalled, "persona detenida", "personas detenidas")}.` };
  return { before: columns.some(column => finished(column) > 0) ? "Tu gente avanza dentro de tus límites." : "Tu gente apenas empieza a moverse: aquí vas a ver dónde se detiene." };
}
/** «212 personas entraron y 8 se contrataron. De que entran a que se contratan pasan 27 días hábiles.» */
export function underHeadline({ people: entered, hired, median_business_days_to_hire: toHire }: ProcessReport["total"]): string {
  const first = `${people(entered)} ${entered === 1 ? "entró" : "entraron"} y ${hired === 0 ? "ninguna se ha contratado" : counted(hired, "se contrató", "se contrataron")}.`;
  return toHire ? `${first} De que entran a que se contratan pasan ${plural(toHire, "día hábil", "días hábiles")}.` : first;
}

export const WHAT_LABEL: Record<What, string> = {
  moved_on: "Siguieron", moved_back: "Volvieron", left: "Salieron", here: "Siguen aquí", ended: "Hasta el cierre", hired: "Contratadas",
  over_limit: "Llegaron al límite", here_now: "Están hoy", stalled: "Detenidas hoy",
};
