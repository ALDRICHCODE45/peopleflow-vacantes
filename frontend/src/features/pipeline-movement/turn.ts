import { givenName } from "@/features/client-portal/model";
import { whyNot } from "@/features/approvals/model";
import { recipientsText } from "@/features/client-submissions/compose";
import { REASON_TEXT, type Submission } from "@/features/client-submissions/model";
import { sinceOf } from "./helpers";
import type { Board, Participation } from "./model";

export type Turn = {
  kind: "answer" | "send" | "move" | "undelivered" | "declined" | "late" | "stale" | "schedule";
  /** What is asked of the recruiter, and why. */
  text: string; detail: string; action: "Responder" | "Enviar" | "Mover" | "Revisar" | "Agendar";
};

const DAY = 86_400_000;
const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
/** Days on the calendar, not periods of 24 hours: what arrived last night arrived yesterday. */
export const daysSince = (iso: string, now = new Date()) => Math.max(0, Math.round((midnight(now) - midnight(new Date(iso))) / DAY));
export const stayText = (days: number) => days === 0 ? "Hoy" : days === 1 ? "1 día" : `${days} días`;

/** Whether the ball is in the recruiter's court. Null when somebody else has it, or nobody. */
export function turnOf(item: Participation, board: Board, submission: Submission | undefined, now = new Date()): Turn | null {
  if (item.discard || board.lifecycle.process === "finished") return null;
  if (submission && submission.status !== "withdrawn") {
    const who = givenName(submission.decided_by_name ?? submission.recipients[0]?.full_name ?? "El cliente");
    if (submission.has_unanswered_messages) return { kind: "answer", text: `${who} te preguntó algo`, detail: "Espera tu respuesta", action: "Responder" };
    if (submission.status === "sent") {
      const lost = submission.recipients.filter(recipient => recipient.undelivered);
      if (lost.length > 0 && lost.length === submission.recipients.length) return { kind: "undelivered", text: `A ${recipientsText({ ...submission, recipients: lost })} no le${lost.length === 1 ? "" : "s"} llegó`, detail: "Confirma su correo", action: "Revisar" };
      if (submission.due_at && Date.parse(submission.due_at) < now.getTime()) return { kind: "late", text: `${who} no ha respondido`, detail: `Venció hace ${stayText(Math.max(1, daysSince(submission.due_at, now)))}`, action: "Revisar" };
      return null; // Waiting for the client, however long they have been in the stage.
    }
    // Once the ten minutes are over, and until somebody moves them.
    if (submission.outcome && !(Date.parse(item.moved_at) > Date.parse(submission.effective_at ?? ""))) {
      if (submission.status === "rejected") return { kind: "declined", text: `${who} prefiere no avanzar`, detail: REASON_TEXT[submission.decision_reason_code ?? ""] ?? "Decide qué sigue", action: "Revisar" };
      if (submission.outcome.reason === "manual" || submission.outcome.reason === "next_is_placement") return { kind: "move", text: "Te toca moverlo", detail: `Le interesa a ${who}`, action: "Mover" };
    }
  }
  // In the column of the client, and the client does not know it yet; what they answered before they came back does not count.
  if (board.client_stage_ids?.includes(item.stage_id) && submission?.outcome?.reason !== "undone" && !(submission && submission.status !== "withdrawn" && Date.parse(submission.decided_at ?? submission.effective_at ?? "") >= Date.parse(sinceOf(item))))
    return { kind: "send", text: "Falta enviarlo al cliente", detail: "Todavía no lo ve", action: "Enviar" };
  // The interview of the column goes before the approval: it is what whoever is in charge will want to know. A question, or an answer already given, goes first.
  if (item.interview_due && !(item.approval && (item.approval.question || item.approval.status !== "waiting" && item.approval.settled)))
    return { kind: "schedule", text: "Falta agendar su entrevista", detail: { recruiter: "Contigo", client: "Con tu cliente", both: "Contigo y con tu cliente" }[item.interview_due.with] ?? "Todavía no tiene hora", action: "Agendar" };
  // Whoever is in charge has it; once they answer and nobody moved them, it is the recruiter's again.
  if (item.approval) {
    const { status, settled, answerer_name, answered_by_name, reason_code, comment, question } = item.approval, who = givenName(answered_by_name ?? "El encargado");
    if (question) return { kind: "answer", text: answerer_name ? `${givenName(answerer_name)} te preguntó algo` : "Te preguntaron algo", detail: "Espera tu respuesta", action: "Responder" };
    if (status === "waiting" || !settled) return null;
    return status === "approved" ? { kind: "move", text: "Te toca moverlo", detail: `${who} dio el visto bueno`, action: "Mover" } : { kind: "declined", text: `${who} dice que no avanza`, detail: whyNot(reason_code, comment) || "Decide qué sigue", action: "Revisar" };
  }
  // Back in an earlier column because of a no: somebody has to decide what is next, and should not have to look for the reason.
  if (item.team_declined) return { kind: "declined", text: `${givenName(item.team_declined.by_name)} dijo que no avanza`, detail: whyNot(item.team_declined.reason_code, item.team_declined.comment) || "No dijo el motivo", action: "Revisar" };
  // The server says who is stalled: the same rule in the board, the inbox and the metrics.
  const days = item.business_days_in_stage ?? 0;
  return item.stalled ? { kind: "stale", text: `Lleva ${days} días hábiles sin moverse`, detail: "Revisa si avanza", action: "Revisar" } : null;
}
