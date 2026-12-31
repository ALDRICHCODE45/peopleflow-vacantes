"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { reach } from "@/features/clients/reach";
import { countInboxAction } from "./actions";
import type { NextInterview } from "./model";
import { together } from "@/lib/reads/together";

export const COUNT_REFRESH_MS = 60_000;
const CHANGED = "pf:inbox-count";
/** The page tells the menu what it has just read or solved. */
export const tellCount = (todo: number) => window.dispatchEvent(new CustomEvent(CHANGED, { detail: todo }));

/** How many things wait for this recruiter (null until it is known, or when this account has no inbox) and the interview about to start. */
export function useInboxCount(enabled: boolean): { todo: number | null; next: NextInterview | null } {
  const [todo, setTodo] = useState<number | null>(null);
  const [next, setNext] = useState<NextInterview | null>(null);
  const generation = useRef(0);
  const stopped = useRef(false);
  const refresh = useCallback(async () => {
    if (stopped.current || document.visibilityState !== "visible") return;
    const mine = ++generation.current;
    const result = await reach(together(countInboxAction));
    if (mine !== generation.current) return;
    if (result.ok) { setTodo(result.data.todo); setNext(result.data.next_interview); }
    else if (result.code === "unauthenticated" || result.code === "forbidden") stopped.current = true;
  }, []);
  useEffect(() => {
    if (!enabled) return;
    stopped.current = false;
    // Fresher than any read still on its way.
    const onChanged = (event: Event) => { generation.current++; setTodo((event as CustomEvent<number>).detail); };
    const onVisible = () => void refresh();
    onVisible();
    const timer = setInterval(onVisible, COUNT_REFRESH_MS);
    window.addEventListener(CHANGED, onChanged);
    document.addEventListener("visibilitychange", onVisible);
    const readings = generation;
    return () => { readings.current++; clearInterval(timer); window.removeEventListener(CHANGED, onChanged); document.removeEventListener("visibilitychange", onVisible); };
  }, [enabled, refresh]);
  return { todo: enabled ? todo : null, next: enabled ? next : null };
}
