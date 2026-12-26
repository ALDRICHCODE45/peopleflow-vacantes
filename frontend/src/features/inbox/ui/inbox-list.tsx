"use client";
import { Fragment } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ActionStatus } from "@/components/feedback/action-status";
import { dateOf, detailOf, groupOf, titleOf } from "../copy";
import type { InboxItem, View } from "../model";
import { markOf } from "./marks";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const rowId = (item: string) => `inbox-${item}`;

export function InboxList({ items, view, selected, onSelect, more, loadingMore, moreFailed, onMore }: {
  items: InboxItem[]; view: View; selected: string | null; onSelect: (item: InboxItem) => void; more: boolean; loadingMore: boolean; moreFailed: boolean; onMore: () => void;
}) {
  const here = zone();
  const groups = new Map<string | null, InboxItem[]>();
  for (const item of items) { const group = groupOf(item, view); groups.set(group, [...(groups.get(group) ?? []), item]); }
  return <div className="flex flex-col">
    {[...groups].map(([group, entries]) => <Fragment key={group ?? "all"}>
      {/* A single group needs no name unless it says something: that these are late. */}
      {group && (groups.size > 1 || entries[0].late) && <h2 className="px-5 pt-5 pb-2 text-[13px] font-medium text-muted-foreground">{group}</h2>}
      <ul className="flex flex-col">{entries.map(item => <Row key={item.id} item={item} zone={here} current={item.id === selected} onSelect={onSelect} />)}</ul>
    </Fragment>)}
    {more && <div className="flex flex-col items-center gap-2 p-4">
      {moreFailed && <ActionStatus id="inbox-more-failed" tone="error" text="No pudimos cargar más. Vuelve a intentar." />}
      <Button type="button" variant="outline" className="min-h-10" disabled={loadingMore} aria-busy={loadingMore} onClick={onMore}>{loadingMore && <Spinner aria-hidden="true" data-icon="inline-start" />}{loadingMore ? "Cargando" : "Ver más"}</Button></div>}
  </div>;
}

/** The title is the button and covers the whole row. */
function Row({ item, zone, current, onSelect }: { item: InboxItem; zone: string; current: boolean; onSelect: (item: InboxItem) => void }) {
  const { icon: Icon, className } = markOf(item);
  return <li className={cn("relative flex gap-3 px-5 py-3.5 transition-colors hover:bg-muted/50", current && "bg-brand-selected/60 hover:bg-brand-selected/60 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:bg-primary")}>
    <span aria-hidden="true" className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl", className)}><Icon className="size-[18px]" /></span>
    <div className="min-w-0 flex-1">
      <button type="button" id={rowId(item.id)} aria-current={current ? "true" : undefined} onClick={() => onSelect(item)}
        className="block w-full cursor-pointer text-left text-[15px] leading-snug font-semibold break-words outline-none after:absolute after:inset-0 focus-visible:after:pf-focus-outline-inset">{titleOf(item)}</button>
      <p className="mt-0.5 line-clamp-2 text-sm break-words text-muted-foreground">{detailOf(item)}</p>
      <p className="mt-1.5 flex items-baseline gap-3 text-[13px] text-muted-foreground"><span className="min-w-0 flex-1 truncate">{item.vacancy.title}</span>
        <span className={cn("shrink-0 tabular-nums", item.late && !item.done && !item.snoozed_until && "font-medium text-status-review")}>{dateOf(item, zone)}</span></p>
    </div>
  </li>;
}

export const Total = ({ children }: { children: number }) => <Badge variant="secondary" className="tabular-nums">{new Intl.NumberFormat("es-MX").format(children)}</Badge>;
