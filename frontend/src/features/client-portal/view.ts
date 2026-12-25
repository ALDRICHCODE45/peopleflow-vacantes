import type { Submission } from "./model";

/** Where the reader is. It lives in the address, so the phone's own back button and a reload do what people expect. */
export type View = { page: "group" } | { page: "candidate"; id: string } | { page: "done" };

export function viewOf(search: { c?: string | null; fin?: string | null }, items: Submission[]): View {
  if (search.fin) return { page: "done" };
  if (search.c && items.some(item => item.id === search.c)) return { page: "candidate", id: search.c };
  // With one person there is no group to look at.
  return items.length === 1 ? { page: "candidate", id: items[0].id } : { page: "group" };
}
