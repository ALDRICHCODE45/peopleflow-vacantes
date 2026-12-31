"use client";
import { useEffect, useRef } from "react";
import { dismissActionResult, notifyActionResult } from "@/components/feedback/notify";
import { givenName } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import { loadInboxAction } from "@/features/inbox/actions";
import { loadHistoryAction } from "@/features/pipeline-movement/actions";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { loadVacancySettingsAction } from "@/features/process-templates/actions";
import { useBoardChecklist } from "@/features/vacancy-checklist/board/state";
import { summarize } from "@/features/vacancy-checklist/evaluate";
import { acceptRunAction, undoRunAction } from "./actions";
import { HAPPENED, refusalText, RULE_MS } from "./model";
import { together } from "@/lib/reads/together";

const TRIES = 3, AGAIN_MS = 5_000;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Marking the last thing a checklist asked for may set off a rule, and it acts seconds later, on the server. Then the
 * board is read again and says what happened, with its way back; or what is proposed, with its answer.
 */
export function useChecklistRule(vacancyId: string, state: { board: Board | null; reload: () => Promise<boolean> }, onActed?: () => void) {
  const checklist = useBoardChecklist(), { board } = state, criteria = checklist?.checklist?.criteria, marks = checklist?.marks, settled = checklist !== null && !checklist.reading && checklist.pending.size === 0;
  const now = useRef({ ...state, onActed }), seen = useRef<Map<string, string> | null>(null), turn = useRef(new Map<string, number>()), here = useRef(false);
  useEffect(() => { now.current = { ...state, onActed }; });
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  useEffect(() => {
    // Only what the server already has: a mark on its way may still go back.
    if (!criteria || !marks || !board || !settled) return;
    const before = seen.current, after = new Map(board.participations.map(({ id }) => [id, ""]));
    for (const mark of marks) after.set(mark.participation_id, `${after.get(mark.participation_id) ?? ""}|${mark.criterion_id} ${mark.verdict} ${mark.marked_at}`);
    seen.current = after;
    if (!before) return;
    for (const person of board.participations) {
      const old = before.get(person.id);
      if (old === undefined || old === after.get(person.id)) continue;
      // Another mark starts the count again, there and here.
      const mine = (turn.current.get(person.id) ?? 0) + 1;
      turn.current.set(person.id, mine);
      const { required } = summarize(criteria, person, marks);
      if (!person.discard && required.met > 0 && required.not_met + required.unknown === 0) void follow(person, () => here.current && turn.current.get(person.id) === mine);
    }

    async function follow(person: Participation, current: () => boolean) {
      const settings = await reach(together(loadVacancySettingsAction, vacancyId));
      const rule = settings.ok && settings.data.automations.find(one => one.stage_id === person.stage_id && one.when === "checklist_done" && one.enabled && one.applies);
      if (!rule) return;
      await wait(RULE_MS);
      for (let tries = 0; tries < TRIES && current(); tries++) {
        if (await now.current.reload()) break;
        // Something is being saved: later.
        await wait(AGAIN_MS);
      }
      if (!current()) return;
      now.current.onActed?.();
      const { full_name } = person.candidate, name = givenName(full_name), key = `pipeline-move-${person.id}`, title = `${name} ya está en «${rule.next_name}»`;
      const answer = async (action: typeof acceptRunAction, run: string, done: string) => {
        const result = await reach(action(vacancyId, run));
        notifyActionResult(result.ok ? { key, type: "success", person: full_name, title: done } : { key, type: "error", title: "No se pudo", description: refusalText(result.code), reference: { ...result.reference, at: new Date().toISOString() } });
        if (here.current) { await now.current.reload(); now.current.onActed?.(); }
      };
      if (rule.mode === "auto") {
        const history = await together(loadHistoryAction, vacancyId, person.id).catch(() => null);
        if (!current() || !history?.ok) return;
        const last = history.data.items.reduce((one, other) => Date.parse(other.at) >= Date.parse(one.at) ? other : one, history.data.items[0]);
        // The move that took them out of where they were, and not the one that brought them.
        if (last?.kind !== "move" || last.actor.kind !== "system" || !last.automation || last.from_stage_id !== person.stage_id) return;
        const { run_id, can_undo, trigger } = last.automation;
        return notifyActionResult({ key, type: "success", person: full_name, title: `${name} pasó en automático a «${rule.next_name}»`, description: HAPPENED[trigger], ...(can_undo ? { action: { title: "Deshacer", onClick: () => answer(undoRunAction, run_id, `${name} volvió a «${rule.stage_name}»`) } } : {}) });
      }
      // It is asked where they are, and stays in the inbox for whoever has to answer.
      const inbox = await reach(together(loadInboxAction, { view: "todo", type: "decide", client: null, search: full_name }));
      const run = current() && inbox.ok && inbox.data.items.find(item => item.kind === "proposed" && item.candidates.some(one => one.participation_id === person.id))?.proposal?.run_id;
      if (run) notifyActionResult({ key, type: "info", person: full_name, title: `¿Pasas a ${name} a «${rule.next_name}»?`, description: `${HAPPENED.checklist_done}. También está en tu bandeja.`, action: { title: "Sí, pasar", onClick: () => answer(acceptRunAction, run, title) } });
    }
  }, [criteria, marks, settled, board, vacancyId]);

  // What it says is about this board: it goes with it.
  useEffect(() => { const told = turn.current; return () => { for (const id of told.keys()) dismissActionResult(`pipeline-move-${id}`); }; }, []);
}
