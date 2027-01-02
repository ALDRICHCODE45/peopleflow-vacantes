"use client";
import { LockKeyhole } from "lucide-react";
import { useVacancyInterviews } from "@/features/interviews/board/state";
import { isOver, starts } from "@/features/interviews/state";
import { clock, dayOf, minuteOf, nearDay } from "@/features/interviews/time";
import type { Help } from "@/features/process-locks/lock-dialog";
import { lacking, lacksText, type Need } from "@/features/process-locks/model";
import { pendingRequired } from "@/features/vacancy-checklist/board/fit";
import { useBoardChecklist, type BoardChecklist } from "@/features/vacancy-checklist/board/state";
import { summarize } from "@/features/vacancy-checklist/evaluate";
import type { Participation } from "./model";
import type { Turn } from "./turn";

/** What the board said of somebody, with the marks made here since then. The server has the last word when they move. */
export function needsNow(item: Participation, state: BoardChecklist | null): readonly Need[] {
  const { checklist, marks } = state ?? {};
  if (!item.needs || !checklist || !marks) return item.needs ?? [];
  const { required } = summarize(checklist.criteria, item, marks);
  return item.needs.map(need => need.kind === "checklist_done" ? { ...need, met: required.met > 0 && required.not_met + required.unknown === 0 } : need);
}

/** One quiet line on the card. What the card already says with its own words is not said twice. */
export function CardLock({ item, turn }: { item: Participation; turn: Turn | null }) {
  const state = useBoardChecklist(), interviews = useVacancyInterviews();
  const said = !!interviews?.nextOf(item.id), lacks = lacking(needsNow(item, state));
  // With «Falta agendar su entrevista» above and the checklist below, the card has already said it.
  if (item.discard || lacks.length === 0 || turn?.kind === "schedule" || said && lacks.every(need => need.kind === "interview_done")) return null;
  return <p data-pf-lock="" className="flex items-start gap-1.5 text-xs leading-4 text-muted-foreground"><LockKeyhole aria-hidden="true" className="mt-px size-3.5 shrink-0 text-status-review" />{lacksText(lacks)}</p>;
}

/** What solves each thing from the board: put the interview a time or say how it went, and open the sheet where the rest is done. */
export function useLockHelp(item: Participation, onSheet: (tab: string) => void, leave: () => void): Help {
  const state = useBoardChecklist(), interviews = useVacancyInterviews(), next = interviews?.nextOf(item.id);
  const waits = state?.checklist ? pendingRequired(state.checklist.criteria, item, state.marks, [item.stage_id], item.stage_id) : [];
  const failed = state?.checklist ? summarize(state.checklist.criteria, item, state.marks).required.not_met : 0;
  const names = waits.slice(0, 2).map(criterion => criterion.label), rest = waits.length - names.length;
  return {
    ...(interviews ? { interview_done: next && interviews.now
      ? isOver(next, interviews.now) ? { detail: "Ya pasó. Falta decir cómo fue", action: { label: "Decir cómo fue", onClick: () => { leave(); interviews.open(next); } } }
        : { detail: `Es ${nearDay(dayOf(starts(next)))} a las ${clock(minuteOf(starts(next)))}`, action: { label: "Verla", onClick: () => { leave(); interviews.open(next); } } }
      : { detail: "Todavía no tiene hora", action: { label: "Agendar", busy: interviews.preparing === item.id, onClick: () => { leave(); void interviews.schedule(item); } } } } : {}),
    checklist_done: { ...(names.length ? { detail: `Sin revisar: ${names.join(", ")}${rest > 0 ? ` y ${rest} más` : ""}` } : failed ? { detail: failed === 1 ? "No cumple 1 obligatorio" : `No cumple ${failed} obligatorios` } : {}), action: { label: "Revisarla", onClick: () => onSheet("checklist") } },
    test_finished: { action: { label: "Ver la prueba", onClick: () => onSheet("psychometrics") } },
  };
}
