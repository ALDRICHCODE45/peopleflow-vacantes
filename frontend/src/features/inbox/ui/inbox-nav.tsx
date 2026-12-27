"use client";
import type { ReactNode } from "react";
import { cn } from "cn";
import { ArrowRight, CalendarDays, Check, Clock3, Hourglass, Inbox as InboxIcon, MailWarning, MessageSquare, type LucideIcon } from "lucide-react";
import { initials } from "@/features/client-portal/model";
import { TYPE_LABEL, VIEW_LABEL } from "../copy";
import { TYPES, VIEWS, type Inbox, type ItemType, type View } from "../model";

export const VIEW_ICON: Readonly<Record<View, LucideIcon>> = { todo: InboxIcon, waiting: Hourglass, snoozed: Clock3, done: Check };
const TYPE_ICON: Readonly<Record<ItemType, LucideIcon>> = { question: MessageSquare, decide: ArrowRight, delivery: MailWarning, stalled: Clock3, interview: CalendarDays };
const number = new Intl.NumberFormat("es-MX");

function Entry({ icon, label, count, current, onClick }: { icon: ReactNode; label: string; count?: number; current: boolean; onClick: () => void }) {
  return <li><button type="button" aria-current={current ? "true" : undefined} onClick={onClick}
    className={cn("flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:pf-focus-outline md:min-h-9.5", current && "bg-brand-selected font-semibold text-brand-selected-foreground hover:bg-brand-selected")}>
    <span aria-hidden="true" className={cn("grid size-6 shrink-0 place-items-center [&>svg]:size-[18px]", !current && "text-muted-foreground")}>{icon}</span>
    <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
    {!!count && <span className={cn("text-[13px] tabular-nums", !current && "text-muted-foreground")}>{number.format(count)}</span>}
  </button></li>;
}
const Title = ({ children }: { children: string }) => <h2 className="px-2.5 pt-5 pb-1.5 text-[13px] font-semibold text-muted-foreground">{children}</h2>;

export type NavProps = {
  view: View; type: ItemType | null; client: string | null; counts?: Inbox["counts"]; types?: Inbox["types"]; clients: Inbox["clients"];
  onView: (view: View) => void; onType: (type: ItemType | null) => void; onClient: (client: string | null) => void;
};

export function InboxViews({ view, type, counts, onView }: Pick<NavProps, "view" | "type" | "counts" | "onView">) {
  return <ul className="flex flex-col gap-0.5">{VIEWS.map(entry => { const Icon = VIEW_ICON[entry]; return <Entry key={entry} icon={<Icon />} label={VIEW_LABEL[entry]} count={entry === "done" ? undefined : counts?.[entry]} current={view === entry && !type} onClick={() => onView(entry)} />; })}</ul>;
}

/** Choosing again what is chosen takes it out. */
export function InboxFilters({ type, client, types, clients, onType, onClient }: Omit<NavProps, "view" | "counts" | "onView">) {
  return <>
    <Title>Por tipo</Title>
    <ul className="flex flex-col gap-0.5">{TYPES.map(entry => { const Icon = TYPE_ICON[entry]; return <Entry key={entry} icon={<Icon />} label={TYPE_LABEL[entry]} count={types?.[entry]} current={type === entry} onClick={() => onType(type === entry ? null : entry)} />; })}</ul>
    {clients.length > 0 && <><Title>Clientes</Title>
      <ul className="flex flex-col gap-0.5">{clients.map(entry => <Entry key={entry.id} label={entry.name} count={entry.count} current={client === entry.id} onClick={() => onClient(client === entry.id ? null : entry.id)}
        icon={<span className="grid size-6 place-items-center rounded-md bg-muted text-[10px] font-bold text-foreground">{initials(entry.name)}</span>} />)}</ul></>}
  </>;
}
