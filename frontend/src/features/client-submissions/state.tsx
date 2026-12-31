"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { notifyActionResult } from "@/components/feedback/notify";
import { givenName } from "@/features/client-portal/model";
import { loadOverviewAction, undoAdvanceAction } from "./actions";
import { latestByCandidate } from "./compose";
import type { Overview, Submission } from "./model";
import { useNews } from "@/lib/news";
import { reach } from "@/features/clients/reach";
import { together } from "@/lib/reads/together";

const REFRESH_MS = 60_000;
/** The step that carries out an answer runs every 5 s; asking a little later finds it done. */
const AFTER_EFFECT_MS = 8_000;

/** Who was sent to the client and what came back, for the whole board; and which cards are being chosen to send. */
function useSubmissionsState(vacancyId: string) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [composing, setComposing] = useState<string[] | null>(null);
  const [undoing, setUndoing] = useState<string | null>(null);
  /** Grows when a candidate changed stage from here, so that the board reads itself again. */
  const [moves, setMoves] = useState(0);
  const live = useRef(true);
  const reading = useRef(false);
  const refresh = useCallback(async () => {
    if (reading.current) return;
    reading.current = true;
    try {
      const result = await reach(together(loadOverviewAction, vacancyId));
      if (!live.current) return;
      // A failed refresh keeps what is on screen: an older answer is better than an empty board.
      if (result.ok) setOverview(result.data);
      setFailed(!result.ok);
    } catch { if (live.current) setFailed(true); }
    finally { reading.current = false; }
  }, [vacancyId]);
  useEffect(() => {
    live.current = true;
    void refresh();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = setInterval(onVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => { live.current = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh]);
  useNews(() => void refresh());
  // An answer may move its candidate when its ten minutes end: look then, not up to a minute later.
  const due = overview?.items.filter(item => item.outcome === null && item.effective_at !== null && item.status !== "withdrawn").map(item => new Date(item.effective_at as string).getTime()).sort((a, b) => a - b)[0];
  useEffect(() => {
    if (due === undefined) return;
    const timer = setTimeout(() => void refresh(), Math.max(due - Date.now(), 0) + AFTER_EFFECT_MS);
    return () => clearTimeout(timer);
  }, [due, refresh]);
  const latest = useMemo(() => latestByCandidate(overview?.items ?? []), [overview]);
  const adopt = useCallback((next: Submission) => setOverview(old => old && { ...old, items: old.items.map(item => item.id === next.id ? next : item) }), []);
  const undo = async (submission: Submission) => {
    setUndoing(submission.id);
    const result = await reach(undoAdvanceAction(vacancyId, submission.id));
    if (!live.current) return;
    setUndoing(null);
    const name = givenName(submission.candidate_name);
    if (result.ok) {
      adopt(result.data);
      setMoves(value => value + 1);
      return notifyActionResult({ key: "client-undo", type: "success", person: submission.candidate_name, title: submission.status === "rejected" ? `${name} volvió a donde estaba` : `${name} regresó`, description: submission.status === "rejected" ? "La respuesta del cliente se conserva. Tú decides qué sigue." : "La respuesta del cliente se conserva. Solo cambió su etapa." });
    }
    void refresh();
    setMoves(value => value + 1);
    if (result.code === "undo_not_possible") return notifyActionResult({ key: "client-undo", type: "info", person: submission.candidate_name, title: "Ya no se puede deshacer", description: `Alguien movió a ${name} después. Muévelo desde el tablero.` });
    notifyActionResult({ key: "client-undo", type: "error", person: submission.candidate_name, title: "No se deshizo", description: "Actualizamos el tablero. Revisa dónde quedó antes de volver a intentar.", reference: { ...result.reference, at: new Date().toISOString() } });
  };
  return {
    undo, undoing, moves, overview, failed, latest, refresh, adopt, selecting, selection, composing,
    enabled: Boolean(overview?.sending_enabled),
    startSelection: () => setSelecting(true),
    cancelSelection: () => { setSelecting(false); setSelection([]); },
    toggle: (id: string) => setSelection(ids => ids.includes(id) ? ids.filter(entry => entry !== id) : [...ids, id]),
    compose: (ids: string[]) => setComposing(ids),
    closeComposer: () => setComposing(null),
    finishSend: () => { setComposing(null); setSelecting(false); setSelection([]); void refresh(); },
  };
}

export type Submissions = ReturnType<typeof useSubmissionsState>;
const Context = createContext<Submissions | null>(null);
/** Null outside a board: the pieces that read it simply do not show. */
export const useSubmissions = () => useContext(Context);

export function SubmissionsProvider({ vacancyId, children }: { vacancyId: string; children: ReactNode }) {
  return <Context.Provider value={useSubmissionsState(vacancyId)}>{children}</Context.Provider>;
}
