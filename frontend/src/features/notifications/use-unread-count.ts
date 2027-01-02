"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { tellNews } from "@/lib/news";
import type { NotificationScope, UnreadCountResult } from "./model";
import { notificationActions } from "./ui/scope";

export const POLL_INTERVAL_MS = 30_000;
const noResponse: UnreadCountResult = { ok: false, reason: "no_response", reference: {} };
/** Each page draws its own bell: it starts with what the one before knew, so the count does not blink. Written only in the browser. */
const lastKnown = new Map<NotificationScope, number>();
/** Tests only. */
export const forgetUnread = () => lastKnown.clear();
const visible = () => typeof document === "undefined" || document.visibilityState === "visible";

/**
 * Bell counter (unread groups). Reads on mount, every 30 s while the tab is visible, and right away when the tab
 * becomes visible or the window gets focus. A failed read keeps the last value; a lost session stops polling, and so
 * does `forbidden` (a candidate route answering `account_required` / `wrong_role`). `scope` picks the inbox.
 */
export function useUnreadCount(scope: NotificationScope = "company") {
  const [unread, setUnread] = useState<number | null>(() => lastKnown.get(scope) ?? null);
  const generation = useRef(0);
  const stopped = useRef(false);
  const known = useRef<number | null>(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    if (stopped.current) return;
    const mine = ++generation.current;
    let result: UnreadCountResult;
    try { result = await notificationActions(scope).unreadCount(); } catch { result = noResponse; }
    if (mine !== generation.current || !mounted.current) return;
    if (result.ok) {
      setUnread(result.data.unread_count);
      lastKnown.set(scope, result.data.unread_count);
      // Notices and not groups: one more in a group that was already unread is new too.
      const before = known.current;
      known.current = result.data.unread_notifications;
      if (before !== null && known.current > before) tellNews();
    }
    else if (result.reason === "unauthenticated" || result.reason === "forbidden") { stopped.current = true; lastKnown.delete(scope); }
  }, [scope]);

  /** A fresher count from the inbox wins over any read still in flight. */
  const set = useCallback((value: number) => { generation.current += 1; setUnread(value); lastKnown.set(scope, value); }, [scope]);

  useEffect(() => {
    mounted.current = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => { if (timer !== undefined) clearInterval(timer); timer = undefined; };
    const start = () => {
      stop();
      if (stopped.current) return;
      timer = setInterval(() => { if (stopped.current) stop(); else if (visible()) void refresh(); }, POLL_INTERVAL_MS);
    };
    const onVisibility = () => {
      if (!visible()) { stop(); return; }
      void refresh();
      start();
    };
    const onFocus = () => { if (visible()) void refresh(); };

    void refresh();
    if (visible()) start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      mounted.current = false;
      generation.current += 1;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  return { unread, set, refresh };
}
