"use client";
import { useSettle } from "@/components/motion/settle";
import { MemberFace } from "@/features/avatars/ui/member-face";
import { Fragment, useRef } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ActionStatus } from "@/components/feedback/action-status";
import { initials } from "@/features/client-portal/model";
import { groupOf, rowOf, shortDateOf, titleOf } from "../copy";
import type { InboxItem, View } from "../model";
import { markOf } from "./marks";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const rowId = (item: string) => `inbox-${item}`;

export function InboxList({ items, view, selected, onSelect, more, loadingMore, moreFailed, onMore }: {
  items: InboxItem[]; view: View; selected: string | null; onSelect: (item: InboxItem) => void; more: boolean; loadingMore: boolean; moreFailed: boolean; onMore: () => void;
}) {
  const here = zone();
  const groups = new Map<string | null, InboxItem[]>();
  for (const item of items) { const group = groupOf(item, view, here); groups.set(group, [...(groups.get(group) ?? []), item]); }
  // What is solved leaves and the rest makes room.
  const list = useRef<HTMLDivElement>(null);
  useSettle(list);
  return <div ref={list} className="flex flex-col">
    {[...groups].map(([group, entries]) => <Fragment key={group ?? "all"}>
      {group && <h2 className={cn("sticky top-0 z-10 bg-background px-5 py-2 text-xs font-semibold text-muted-foreground max-md:px-4", entries[0].late && "text-status-review")}>{group}</h2>}
      <ul className="flex flex-col">{entries.map(item => <Row key={item.id} item={item} zone={here} current={item.id === selected} onSelect={onSelect} />)}</ul>
    </Fragment>)}
    {more && <div className="flex flex-col items-center gap-2 p-4">
      {moreFailed && <ActionStatus id="inbox-more-failed" tone="error" text="No pudimos cargar más. Vuelve a intentar." />}
      <Button type="button" variant="outline" className="min-h-10" disabled={loadingMore} aria-busy={loadingMore} onClick={onMore}>{loadingMore && <Spinner aria-hidden="true" data-icon="inline-start" />}{loadingMore ? "Cargando" : "Ver más"}</Button></div>}
  </div>;
}

/** Read like mail: who, what happens and the first words. The button covers the whole row and says it in one sentence. */
function Row({ item, zone, current, onSelect }: { item: InboxItem; zone: string; current: boolean; onSelect: (item: InboxItem) => void }) {
  const { icon: Icon, className } = markOf(item);
  const { who, subject, words } = rowOf(item);
  const late = item.late && !item.done && !item.snoozed_until && "font-semibold text-status-review";
  const face = item.candidates_total > 1 && (item.kind === "stalled" || item.kind === "arrived") && !item.done ? `${item.candidates_total}` : initials(who);
  // Only where somebody of the team asks or answers is the name of a colleague; anywhere else it is of a candidate or a client.
  const member = !!item.approval && who === item.contact_name;
  return <li data-settle={item.id} className={cn("relative flex gap-3.5 border-b border-border/70 px-5 py-3 transition-colors hover:bg-muted/50 max-md:px-4", current && "bg-brand-selected/60 hover:bg-brand-selected/60 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:bg-primary")}>
    <span aria-hidden="true" className="relative isolate mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{member ? <MemberFace name={who} className="size-9" fallbackClassName="bg-muted text-xs font-semibold text-foreground" /> : face}
      <span className="absolute -right-2 -bottom-2 z-10 rounded-full bg-card p-0.5"><span className={cn("grid size-[18px] place-items-center rounded-full", className)}><Icon className="size-2.5" strokeWidth={2.75} /></span></span></span>
    <div className="min-w-0 flex-1">
      <button type="button" id={rowId(item.id)} aria-current={current ? "true" : undefined} onClick={() => onSelect(item)}
        className="block w-full cursor-pointer text-left outline-none after:absolute after:inset-0 focus-visible:after:pf-focus-outline-inset"><span className="sr-only">{titleOf(item)}</span>
        <span aria-hidden="true" className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{who}{item.client && item.kind !== "stalled" && item.kind !== "proposed" && item.kind !== "arrived" && <span className="font-normal text-muted-foreground"> · {item.client.name}</span>}</span>
          <span className={cn("shrink-0 text-xs text-muted-foreground tabular-nums", late)}>{shortDateOf(item, zone)}</span></span>
        <span aria-hidden="true" className="line-clamp-2 text-sm leading-snug font-medium break-words">{subject}</span></button>
      <p className="mt-0.5 line-clamp-1 text-[13px] break-words text-muted-foreground">{words}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground"><span className="sr-only">{shortDateOf(item, zone)}. </span>{item.vacancy.title}</p>
    </div>
  </li>;
}
