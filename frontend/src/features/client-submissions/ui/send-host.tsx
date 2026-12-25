"use client";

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
  if (!state?.composing || !state.overview) return null;
  const items = state.composing.map(id => board.participations.find(item => item.id === id)).filter((item): item is Participation => item !== undefined);
  if (items.length === 0) return null;
  return <SendDialog key={state.composing.join()} vacancyId={vacancyId} title={title} board={board} overview={state.overview} items={items} criteria={checklist?.checklist?.criteria ?? []} marks={checklist?.marks ?? []}
    agency={membership?.company.name ?? "Tu empresa"} recruiter={user?.full_name ?? "Tú"} onClose={state.closeComposer} onSent={moved => { state.finishSend(); if (moved) onMoved(); }} />;
}
