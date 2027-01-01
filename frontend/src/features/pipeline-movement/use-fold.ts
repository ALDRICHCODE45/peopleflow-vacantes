import { useCallback, useEffect, useState } from "react";

const KEY = "pf:board-fold-empty";
/** With more than these, what is empty is folded unless somebody said otherwise. */
const MANY = 8;

/** Whether the empty columns are folded, remembered in this device, and the ones that were opened meanwhile. */
export function useFold(columns: number) {
  const [said, setSaid] = useState<boolean | null>(null), [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => { try { const was = localStorage.getItem(KEY); if (was) setSaid(was === "1"); } catch { /* Nothing is remembered in a private window. */ } }, []);
  const choose = useCallback((next: boolean) => { setSaid(next); setOpen(new Set()); try { localStorage.setItem(KEY, next ? "1" : "0"); } catch { /* The same. */ } }, []);
  const turn = useCallback((id: string) => setOpen(now => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; }), []);
  return { fold: said ?? columns > MANY, choose, open, turn };
}
