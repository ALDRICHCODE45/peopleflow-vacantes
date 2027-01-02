"use client";
import { LockKeyhole } from "lucide-react";
import { givenName } from "@/features/client-portal/model";
import { recipientsText } from "@/features/client-submissions/compose";
import { useSubmissions } from "@/features/client-submissions/state";
import { useVacancyInterviews } from "@/features/interviews/board/state";
import { isOver, starts } from "@/features/interviews/state";
import { clock, dayOf, minuteOf, nearDay } from "@/features/interviews/time";
import type { Help } from "@/features/process-locks/lock-dialog";
import { lacking, lacksText, type Need } from "@/features/process-locks/model";
import { pendingRequired } from "@/features/vacancy-checklist/board/fit";
import { useBoardChecklist, type BoardChecklist } from "@/features/vacancy-checklist/board/state";
import { summarize } from "@/features/vacancy-checklist/evaluate";
import { sinceOf } from "./helpers";
import type { Participation } from "./model";
import type { Turn } from "./turn";

/** What the board said of somebody, with the marks made here since then. The server has the last word when they move. */
export function needsNow(item: Participation, state: BoardChecklist | null): readonly Need[] {
  const { checklist, marks } = state ?? {};
  if (!item.needs || !checklist || !marks) return item.needs ?? [];
  const { required } = summarize(checklist.criteria, item, marks);
  const some = required.met + required.not_met + required.unknown > 0;
  return item.needs.map(need => need.kind === "checklist_done" ? { ...need, met: some && required.not_met + required.unknown === 0 } : need.kind === "checklist_answered" ? { ...need, met: some && required.unknown === 0 } : need);
}

/** One quiet line on the card. What the card already says with its own words is not said twice. */
export function CardLock({ item, turn }: { item: Participation; turn: Turn | null }) {
  const state = useBoardChecklist(), interviews = useVacancyInterviews(), sent = useSubmissions()?.latest.get(item.id), lacks = lacking(needsNow(item, state));
  const said = (kind: string) => kind === "interview_done" ? !!interviews?.nextOf(item.id) : kind === "team_approved" ? !!item.approval : kind === "client_approved" && (turn?.kind === "send" || !!sent && sent.status !== "withdrawn");
  // With «Falta agendar su entrevista» above and the checklist below, the card has already said it.
  if (item.discard || lacks.length === 0 || turn?.kind === "schedule" || lacks.every(need => said(need.kind))) return null;
  return <p data-pf-lock="" className="flex items-start gap-1.5 text-xs leading-4 text-muted-foreground"><LockKeyhole aria-hidden="true" className="mt-px size-3.5 shrink-0 text-status-review" />{lacksText(lacks)}</p>;
}

/** What solves each thing from the board: put the interview a time or say how it went, and open the sheet where the rest is done. */
export function useLockHelp(item: Participation, onSheet: (tab: string) => void, leave: () => void): Help {
  const state = useBoardChecklist(), interviews = useVacancyInterviews(), next = interviews?.nextOf(item.id), submissions = useSubmissions(), sent = submissions?.latest.get(item.id);
  const waits = state?.checklist ? pendingRequired(state.checklist.criteria, item, state.marks, [item.stage_id], item.stage_id) : [];
  const failed = state?.checklist ? summarize(state.checklist.criteria, item, state.marks).required.not_met : 0;
  const review = { label: "Revisarla", onClick: () => onSheet("checklist") }, asked = item.approval, whom = givenName(asked?.answerer_name ?? "");
  // What they answered before the person came back to this column does not count.
  const toClient = sent && sent.status !== "withdrawn" && (sent.status === "sent" || Date.parse(sent.decided_at ?? "") >= Date.parse(sinceOf(item))) ? sent : undefined;
  const names = waits.slice(0, 2).map(criterion => criterion.label), rest = waits.length - names.length;
  return {
    ...(interviews ? { interview_done: next && interviews.now
      ? isOver(next, interviews.now) ? { detail: "Ya pasó. Falta decir cómo fue", action: { label: "Decir cómo fue", onClick: () => { leave(); interviews.open(next); } } }
        : { detail: `Es ${nearDay(dayOf(starts(next)))} a las ${clock(minuteOf(starts(next)))}`, action: { label: "Verla", onClick: () => { leave(); interviews.open(next); } } }
      : { detail: "Todavía no tiene hora", action: { label: "Agendar", busy: interviews.preparing === item.id, onClick: () => { leave(); void interviews.schedule(item); } } } } : {}),
    checklist_answered: { ...(names.length ? { detail: `Sin contestar: ${names.join(", ")}${rest > 0 ? ` y ${rest} más` : ""}` } : {}), action: review },
    team_approved: { detail: !asked ? "Todavía no se le pide" : asked.status === "rejected" ? `${givenName(asked.answered_by_name ?? "El encargado")} dijo que no` : whom ? `Espera a ${whom}` : "Espera a los dueños", action: { label: asked ? "Ver" : "Pedirlo", onClick: () => onSheet("summary") } },
    client_approved: !toClient ? { detail: sent?.status === "approved" ? "Su sí fue antes de llegar aquí" : "Todavía no se lo envías", ...(submissions?.enabled ? { action: { label: "Enviar", onClick: () => { leave(); submissions.compose([item.id]); } } } : {}) }
      : { detail: toClient.status === "rejected" ? "Dijo que no" : toClient.status === "approved" ? "Su sí fue antes de llegar aquí" : `Espera a ${recipientsText(toClient)}`, action: { label: "Ver", onClick: () => onSheet("client") } },
    checklist_done: { ...(names.length ? { detail: `Sin revisar: ${names.join(", ")}${rest > 0 ? ` y ${rest} más` : ""}` } : failed ? { detail: failed === 1 ? "No cumple 1 obligatorio" : `No cumple ${failed} obligatorios` } : {}), action: review },
    test_finished: { action: { label: "Ver la prueba", onClick: () => onSheet("psychometrics") } },
  };
}
