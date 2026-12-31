"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { listCandidatesAction } from "../actions";
import type { CandidateFailure, CandidatePage, CandidateResult } from "../model";
import type { OrgCandidateDetail } from "../detail/detail-model";
import { parseUrlState, serializeFilters, serializeUrlState, toListQuery, type UrlState } from "../url-state";
import { together } from "@/lib/reads/together";
const changed = "org-candidates-url-change";
function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener); window.addEventListener(changed, listener);
  return () => { window.removeEventListener("popstate", listener); window.removeEventListener(changed, listener); };
}
export function useCandidates() {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  const state = useMemo(() => parseUrlState(new URLSearchParams(search)), [search]);
  const stateRef = useRef(state); stateRef.current = state;
  const filterKey = serializeFilters(state.filters).toString();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; cursor?: string; page: CandidatePage; loadedAt: string } | null>(null);
  const loadedRef = useRef(loaded); loadedRef.current = loaded;
  // A confirmed edit updates only its row, preserving accumulated pages and URL cursors.
  // Keep patches during an in-flight page read so an older response cannot undo a save.
  const patches = useRef(new Map<string, OrgCandidateDetail>());
  const patchItems = useCallback((page: CandidatePage): CandidatePage => ({ ...page, items: page.items.map(item => {
    const detail = patches.current.get(`${item.kind}:${item.id}`);
    return detail ? { ...item, full_name: detail.full_name, professional_title: detail.professional_title,
      current_company: detail.current_company, corrected_fields: detail.corrected_fields, profile: { ...detail.profile, skills: detail.skills },
      unreadable: detail.unreadable?.map(field => field === "skills" ? "profile.skills" : field) } : item;
  }) }), []);
  const patchCandidate = useCallback((detail: OrgCandidateDetail) => {
    patches.current.set(`${detail.kind}:${detail.id}`, detail);
    setLoaded(previous => previous ? { ...previous, page: patchItems(previous.page) } : previous);
  }, [patchItems]);
  const [pending, setPending] = useState(true);
  const [failure, setFailure] = useState<CandidateFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const clearNotice = useCallback(() => setNotice(null), []);
  const update = useCallback((next: UrlState, replace = false) => {
    const query = serializeUrlState(next).toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    window.dispatchEvent(new Event(changed));
  }, []);
  useEffect(() => {
    let current = true;
    const requestState = stateRef.current;
    // Reads started after a save are authoritative; only protect reads already in flight.
    patches.current.clear();
    setPending(true); setFailure(null);
    async function load() {
      let result: CandidateResult;
      try { result = await together(listCandidatesAction, toListQuery(requestState)); }
      catch { result = { ok: false, reason: "no_response", reference: {} }; }
      if (!current) return;
      if (!result.ok && result.reason === "invalid_cursor" && requestState.cursor) {
        setLoaded(null); setNotice("La lista se actualizó. Volvimos a la primera página.");
        update({ ...stateRef.current, cursor: undefined }, true); return;
      }
      if (!result.ok && result.reason === "invalid_filter" && result.fields?.some(issue => issue.field === "vacancy" && issue.code === "not_found") && requestState.filters.vacancy?.length) {
        setNotice("Esa vacante ya no está disponible");
        // L7 identifies the key, not the offending id: clear the vacancy key only.
        update({ ...stateRef.current, cursor: undefined, filters: { ...stateRef.current.filters, vacancy: undefined } }, true); return;
      }
      setPending(false);
      if (!result.ok) { setFailure(result); return; }
      const previous = loadedRef.current;
      const append = requestState.cursor && previous?.key === filterKey && previous.page.next_cursor === requestState.cursor;
      const items = append ? [...previous.page.items, ...result.data.items] : result.data.items;
      const unreadable = (append ? previous.page.unreadable_items ?? 0 : 0) + (result.data.unreadable_items ?? 0);
      const seen = new Set<string>();
      setLoaded({ key: filterKey, cursor: requestState.cursor, loadedAt: new Date(Date.now()).toISOString(), page: patchItems({ ...result.data, unreadable_items: unreadable || undefined, items: items.filter(item => {
        const identity = `${item.kind}:${item.id}`; if (seen.has(identity)) return false; seen.add(identity); return true;
      }) }) });
    }
    void load(); return () => { current = false; };
  }, [filterKey, state.cursor, attempt, update, patchItems]);
  const page = loaded?.key === filterKey ? loaded.page : null;
  return { state, update, page, lastLoadedAt: loaded?.key === filterKey ? loaded.loadedAt : null, pending: pending || (!failure && loaded?.key !== filterKey), failure, notice,
    retry: () => setAttempt(value => value + 1), clearNotice, patchCandidate,
    loadMore: () => { if (!pending && page?.next_cursor) update({ ...stateRef.current, cursor: page.next_cursor }, true); },
  };
}
