"use client";

import { useEffect, useRef } from "react";
import { useIdentity } from "@/features/identity/identity-session";
import { useCompanyMembership } from "@/features/employer-company/use-company-membership";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { useBoardChecklist } from "@/features/vacancy-checklist/board/state";
import { useSubmissions } from "../state";
import { SendDialog } from "./send-dialog";

/** Opens the dialog for the chosen cards, in the order they were chosen, with what the board already knows. */
export function SendHost({ vacancyId, title, board, onMoved }: { vacancyId: string; title: string; board: Board; onMoved: () => void }) {
  const state = useSubmissions();
  const checklist = useBoardChecklist();
  const { result } = useIdentity();
  const user = result?.ok ? result.data.user : null;
  const membership = useCompanyMembership(user?.id ?? null);
  // A client's approval moves cards while the board is open. The list says so; the board then reads itself again, once.
  const seen = useRef(new Set<string>());
  const behind = [...(state?.latest.values() ?? [])].filter(submission => submission.outcome?.moved && board.participations.some(item => item.id === submission.participation_id && item.stage_id === submission.outcome?.from_stage_id)).map(submission => submission.id).join();
  const moves = state?.moves ?? 0;
  const reload = useRef(onMoved);
  useEffect(() => { reload.current = onMoved; });
  useEffect(() => { if (moves > 0) reload.current(); }, [moves]);
  useEffect(() => {
    if (!behind || seen.current.has(behind)) return;
    seen.current.add(behind);
    reload.current();
  }, [behind]);
  if (!state?.composing || !state.overview) return null;
  const items = state.composing.map(id => board.participations.find(item => item.id === id)).filter((item): item is Participation => item !== undefined);
  if (items.length === 0) return null;
  return <SendDialog key={state.composing.join()} vacancyId={vacancyId} title={title} board={board} overview={state.overview} items={items} criteria={checklist?.checklist?.criteria ?? []} marks={checklist?.marks ?? []}
    agency={membership?.company.name ?? "Tu empresa"} recruiter={user?.full_name ?? "Tú"} onClose={state.closeComposer} onSent={moved => { state.finishSend(); if (moved) onMoved(); }} />;
}
