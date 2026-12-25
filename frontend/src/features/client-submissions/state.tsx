"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadOverviewAction } from "./actions";
import { latestByCandidate } from "./compose";
import type { Overview, Submission } from "./model";

const REFRESH_MS = 60_000;

/** Who was sent to the client and what came back, for the whole board; and which cards are being chosen to send. */
function useSubmissionsState(vacancyId: string) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [composing, setComposing] = useState<string[] | null>(null);
  const live = useRef(true);
  const reading = useRef(false);
  const refresh = useCallback(async () => {
    if (reading.current) return;
    reading.current = true;
    try {
      const result = await loadOverviewAction(vacancyId);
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
  const latest = useMemo(() => latestByCandidate(overview?.items ?? []), [overview]);
  const adopt = useCallback((next: Submission) => setOverview(old => old && { ...old, items: old.items.map(item => item.id === next.id ? next : item) }), []);
  return {
    overview, failed, latest, refresh, adopt, selecting, selection, composing,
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
