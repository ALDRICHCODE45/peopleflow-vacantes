"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { reach } from "@/features/clients/reach";
import { loadCalendarAction } from "@/features/interviews/actions";
import type { Calendar, Interview } from "@/features/interviews/model";
import { addDays, dayOf, instant } from "@/features/interviews/time";
import type { InboxItem } from "./model";

/** What the API reads at once is 45 days: enough to warn about what overlaps when another hour is chosen. */
const DAYS = 42;

/** The interview of a pending item, whole and fresh: the list only brings what it needs to say it. */
export function useInterview(item: InboxItem, at: string) {
  const [calendar, setCalendar] = useState<Calendar | null>(null), [failed, setFailed] = useState(false);
  const live = useRef(true);
  const id = item.interview!.id, read = useCallback(async () => {
    setFailed(false);
    const today = dayOf(new Date()), day = dayOf(new Date(at)), from = day < today || day > addDays(today, DAYS - 2) ? day : today;
    const result = await reach(loadCalendarAction(instant(from, 0).toISOString(), instant(addDays(from, DAYS), 0).toISOString()));
    if (!live.current) return;
    if (!result.ok || (result.data.unreadable_items && !result.data.items.some(entry => entry.id === id))) return setFailed(true);
    setCalendar(result.data);
  }, [at, id]);
  useEffect(() => { live.current = true; void read(); return () => { live.current = false; }; }, [read]);
  const put = (next: Interview) => setCalendar(old => old && { ...old, items: [...old.items.filter(entry => entry.id !== next.id), next] });
  return { calendar, interview: calendar?.items.find(entry => entry.id === id) ?? null, failed, read, put };
}
