"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Failure } from "@/features/clients/model";
import { reach } from "@/features/clients/reach";
import { loadCalendarAction } from "./actions";
import type { Calendar, Interview } from "./model";
import { addDays, instant, monday } from "./time";

export const CALENDAR_REFRESH_MS = 60_000;
/** Six weeks: the month that is drawn, with its edges. The API reads 45 days at most. */
const DAYS = 42;
export const monthStart = (day: string) => monday(`${day.slice(0, 7)}-01`);

type State = { from: string; calendar: Calendar | null; failure: Failure | null };

/** The month around a day, kept fresh. A failed refresh keeps what is on screen; another month shows what is known until it is read. */
export function useCalendar(day: string | null) {
  const from = day ? monthStart(day) : null;
  const [state, setState] = useState<State>({ from: "", calendar: null, failure: null });
  const generation = useRef(0);
  const read = useCallback(async () => {
    if (!from) return;
    const mine = ++generation.current;
    const result = await reach(loadCalendarAction(instant(from, 0).toISOString(), instant(addDays(from, DAYS), 0).toISOString()));
    if (mine !== generation.current) return;
    setState(old => result.ok ? { from, calendar: result.data, failure: null } : old.calendar && old.from === from && result.code !== "unauthenticated" ? old : { from, calendar: null, failure: result });
  }, [from]);
  useEffect(() => {
    void read();
    const onVisible = () => { if (document.visibilityState === "visible") void read(); };
    const timer = setInterval(onVisible, CALENDAR_REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    const readings = generation;
    return () => { readings.current++; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [read]);
  /** Shows at once what the API has just answered, and reads the rest again. */
  const put = useCallback((next: Interview | null, id?: string) => {
    setState(old => {
      if (!old.calendar) return old;
      const items = old.calendar.items.filter(item => item.id !== (next?.id ?? id));
      return { ...old, calendar: { ...old.calendar, items: next && next.status === "scheduled" ? [...items, next] : items } };
    });
    void read();
  }, [read]);
  return { calendar: state.calendar, failure: state.failure, loading: state.from !== from && !state.failure, read, put };
}

/** The present, minute by minute. Null until the page is in the browser: the server's clock is not the reader's. */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
