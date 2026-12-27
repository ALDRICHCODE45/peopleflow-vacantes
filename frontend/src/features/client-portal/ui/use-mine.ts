"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Decline } from "@/features/interview-guest/api";
import { confirmMine, declineMine, failureText, fetchMine, type PortalResult } from "../api";
import type { Mine } from "../interviews";
import { buzz } from "./hooks";

const REFRESH_MS = 60_000;

/** The interviews of this contact, kept fresh: an hour moves, and entering is offered only when it is about to start. */
export function useMine(initial: Mine[], onExpired: () => void) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  /** Those that changed while they were looking. */
  const [moved, setMoved] = useState<ReadonlySet<string>>(new Set());
  /** What they said in this visit. */
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const working = useRef(false), shown = useRef(items);
  useEffect(() => { shown.current = items; }, [items]);

  const read = useCallback(async () => {
    const result = await fetchMine();
    if (!result.ok) { if (result.code === "unauthenticated") onExpired(); return; }
    const changed = result.data.items.filter(next => shown.current.some(old => old.id === next.id && old.sequence !== next.sequence)).map(next => next.id);
    if (changed.length > 0) setMoved(old => new Set([...old, ...changed]));
    setItems(result.data.items);
  }, [onExpired]);
  useEffect(() => {
    const look = () => { if (document.visibilityState === "visible" && !working.current) void read(); };
    const timer = setInterval(look, REFRESH_MS);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [read]);

  /** True once it was sent, or once there is something newer to look at. */
  const send = async (item: Mine, request: () => Promise<PortalResult<Mine>>): Promise<boolean> => {
    if (working.current) return false;
    working.current = true;
    setBusy(item.id); setErrors(old => ({ ...old, [item.id]: "" }));
    const result = await request();
    let done = result.ok;
    if (result.ok) {
      buzz(12);
      setAnswered(old => new Set([...old, item.id]));
      setItems(old => old.map(entry => entry.id === item.id ? result.data : entry));
      setMoved(old => new Set([...old].filter(id => id !== item.id)));
    } else if (result.code === "unauthenticated") onExpired();
    else if (["interview_changed", "interview_closed", "not_found"].includes(result.code)) { await read(); done = true; }
    else setErrors(old => ({ ...old, [item.id]: failureText(result.code, "tu respuesta") }));
    working.current = false;
    setBusy(null);
    return done;
  };
  return {
    items, busy, errors, moved, answered,
    confirm: (item: Mine) => send(item, () => confirmMine(item.id, item.sequence)),
    decline: (item: Mine, said: Omit<Decline, "sequence" | "leaves_process">) => send(item, () => declineMine(item.id, { ...said, sequence: item.sequence, leaves_process: false })),
  };
}
export type MineState = ReturnType<typeof useMine>;
