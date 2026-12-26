import { givenName } from "@/features/client-portal/model";
import { recipientsText } from "@/features/client-submissions/compose";
import { REASON_TEXT, type Submission } from "@/features/client-submissions/model";
import type { Board, Participation } from "./model";

/** This many days in the same stage without waiting for anybody, and the card asks for attention. */
export const STALE_DAYS = 10;

export type Turn = {
  kind: "answer" | "move" | "undelivered" | "declined" | "late" | "stale";
  /** What is asked of the recruiter, and why. */
  text: string; detail: string; action: "Responder" | "Mover" | "Revisar";
};

const DAY = 86_400_000;
const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
/** Days on the calendar, not periods of 24 hours: what arrived last night arrived yesterday. */
export const daysSince = (iso: string, now = new Date()) => Math.max(0, Math.round((midnight(now) - midnight(new Date(iso))) / DAY));
export const stayText = (days: number) => days === 0 ? "Hoy" : days === 1 ? "1 día" : `${days} días`;

/** Whether the ball is in the recruiter's court. Null when somebody else has it, or nobody. */
export function turnOf(item: Participation, board: Board, submission: Submission | undefined, now = new Date()): Turn | null {
  if (item.discard || board.lifecycle.process === "finished") return null;
  const stage = board.stages.find(stage => stage.id === item.stage_id);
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
  const days = daysSince(item.moved_at, now);
  return stage && stage.kind !== "placement" && days >= STALE_DAYS ? { kind: "stale", text: `Lleva ${days} días sin moverse`, detail: "Revisa si avanza", action: "Revisar" } : null;
}
