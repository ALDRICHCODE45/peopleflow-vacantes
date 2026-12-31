"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Failure, Result } from "@/features/clients/model";
import { reach } from "@/features/clients/reach";
import { loadInboxAction } from "./actions";
import type { Asked, Inbox, InboxItem } from "./model";
import { useNews } from "@/lib/news";
import { tellCount } from "./use-inbox-count";
import { together } from "@/lib/reads/together";

export const INBOX_REFRESH_MS = 60_000;

/** Something may arrive between two pages and push the last of one into the next. */
const joined = (shown: InboxItem[], next: InboxItem[]) => [...shown, ...next.filter(item => !shown.some(entry => entry.id === item.id))];

/** The list of one view, kept fresh. A failed refresh keeps what is on screen. */
export function useInbox({ view, type, client, search }: Omit<Asked, "cursor">) {
  const asked = JSON.stringify([view, type, client, search]);
  const [state, setState] = useState<{ asked: string; inbox: Inbox | null; failure: Failure | null }>({ asked, inbox: null, failure: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const generation = useRef(0);
  const pages = useRef(1);

  const read = useCallback(async () => {
    const mine = ++generation.current;
    let items: InboxItem[] = [];
    let last = null as Inbox | null, unreadable = 0;
    // As many pages as are on screen, so that a refresh never shortens the list.
    for (let page = 0; page < pages.current; page++) {
      const cursor: string | null = last?.next_cursor ?? null;
      const result: Result<Inbox> = await reach(together(loadInboxAction, { view, type, client, search, cursor }));
      if (mine !== generation.current) return;
      if (!result.ok) return setState(old => old.asked === asked && old.inbox && result.code !== "unauthenticated" ? old : { asked, inbox: null, failure: result });
      items = joined(items, result.data.items);
      last = result.data;
      unreadable += last.unreadable_items ?? 0;
      if (!last.next_cursor) break;
    }
    if (!last) return;
    setState({ asked, inbox: { ...last, items, unreadable_items: unreadable || undefined }, failure: null });
    if (!client) tellCount(last.counts.todo);
  }, [asked, view, type, client, search]);

  useEffect(() => {
    pages.current = 1;
    setMoreFailed(false);
    void read();
    const onVisible = () => { if (document.visibilityState === "visible") void read(); };
    const timer = setInterval(onVisible, INBOX_REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    const readings = generation;
    return () => { readings.current++; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [read]);

  useNews(() => void read());

  async function more() {
    const cursor = state.inbox?.next_cursor;
    if (!cursor || loadingMore) return;
    const mine = ++generation.current;
    setLoadingMore(true); setMoreFailed(false);
    const result = await reach(together(loadInboxAction, { view, type, client, search, cursor }));
    setLoadingMore(false);
    if (mine !== generation.current) return;
    if (!result.ok) return setMoreFailed(true);
    pages.current++;
    setState(old => old.asked === asked && old.inbox ? { ...old, inbox: { ...result.data, items: joined(old.inbox.items, result.data.items), unreadable_items: (old.inbox.unreadable_items ?? 0) + (result.data.unreadable_items ?? 0) || undefined } } : old);
  }

  /** Takes one out at once, without waiting for the next reading. */
  const drop = useCallback((item: string) => setState(old => {
    if (!old.inbox?.items.some(entry => entry.id === item)) return old;
    const counts = view === "done" ? old.inbox.counts : { ...old.inbox.counts, [view]: Math.max(0, old.inbox.counts[view] - 1) };
    return { ...old, inbox: { ...old.inbox, counts, items: old.inbox.items.filter(entry => entry.id !== item) } };
  }), [view]);

  // What belongs to another view is never shown as this one's.
  const mine = state.asked === asked;
  return { inbox: mine ? state.inbox : null, failure: mine ? state.failure : null, counts: state.inbox?.counts, types: state.inbox?.types, clients: state.inbox?.clients ?? [], read, more, loadingMore, moreFailed, drop };
}
