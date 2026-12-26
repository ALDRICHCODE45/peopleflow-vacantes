"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "cn";
import { Check, CircleAlert, Clock3, Hourglass, Inbox as InboxIcon, ListChecks, LogIn, Lock } from "lucide-react";
import { notifyActionResult } from "@/components/feedback/notify";
import { SectionEmpty, StateCard } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { reach } from "@/features/clients/reach";
import { accentTab, accentTabCount } from "@/lib/accent";
import { bringBackAction, snoozeAction } from "../actions";
import { EMPTY, soon, VIEW_HELP, VIEW_LABEL } from "../copy";
import { VIEWS, type InboxItem, type View } from "../model";
import { useInbox } from "../use-inbox";
import { InboxDetail } from "./inbox-detail";
import { InboxList, rowId, Total } from "./inbox-list";

const EMPTY_ICON = { todo: ListChecks, waiting: Hourglass, snoozed: Clock3, done: InboxIcon } as const;
const ANY = "any";
const SAID_MS = 10_000;
const NONE: InboxItem[] = [];
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const FAILURES: Readonly<Record<string, { title: string; description: string; icon: typeof Lock }>> = {
  unauthenticated: { title: "Tu sesión expiró", description: "Inicia sesión para ver tu bandeja.", icon: LogIn },
  forbidden: { title: "No tienes acceso a la bandeja", description: "Es para quienes reclutan en la empresa.", icon: Lock },
};

/** Whether the list and what is open fit side by side. Null until the screen is measured. */
function useWide(): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const read = () => setWide(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  return wide;
}

/** What depends on this recruiter in all their vacancies, and the place to solve it. */
export function InboxPage() {
  const params = useSearchParams(), pathname = usePathname();
  const wide = useWide();
  const view = VIEWS.find(entry => entry === params.get("vista")) ?? "todo";
  const selected = params.get("pendiente");
  const [client, setClient] = useState<string | null>(null);
  const { inbox, failure, counts, clients, read, more, loadingMore, moreFailed, drop } = useInbox(view, client);
  const [busy, setBusy] = useState(false);
  // What was open stays open after it leaves the list, until the person goes on.
  const [kept, setKept] = useState<InboxItem | null>(null);
  // Beside the list and not as a toast, which would cover the actions of what opens next.
  const [said, setSaid] = useState<{ text: string; undo?: InboxItem } | null>(null);
  useEffect(() => { if (!said) return; const timer = setTimeout(() => setSaid(null), SAID_MS); return () => clearTimeout(timer); }, [said]);
  const place = useRef(0);
  const pushed = useRef(false);

  const go = useCallback((next: { view?: View; item?: string | null }, how: "push" | "replace" = "replace") => {
    const query = new URLSearchParams(window.location.search);
    if (next.view) { if (next.view === "todo") query.delete("vista"); else query.set("vista", next.view); }
    if (next.item !== undefined) { if (next.item) query.set("pendiente", next.item); else query.delete("pendiente"); }
    const url = query.size ? `${pathname}?${query}` : pathname;
    if (how === "push") window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
  }, [pathname]);

  const items = inbox?.items ?? NONE;
  const position = items.findIndex(item => item.id === selected);
  const item = position >= 0 ? items[position] : kept?.id === selected ? kept : null;
  useEffect(() => { if (position >= 0) { place.current = position; setKept(items[position]); } }, [position, items]);
  // Side by side something is always open; and an address with something that is no longer here opens the list.
  useEffect(() => {
    if (!inbox || wide === null || item) return;
    const first = wide ? inbox.items[0]?.id ?? null : null;
    if (first !== selected) go({ item: first });
  }, [inbox, wide, item, selected, go]);
  const others = items.filter(entry => entry.id !== item?.id);
  const next = others[Math.min(position >= 0 ? position : place.current, others.length - 1)] ?? null;

  function open(target: InboxItem) {
    if (wide) return go({ item: target.id });
    pushed.current = true;
    go({ item: target.id }, "push");
  }
  function back() {
    const from = item?.id;
    if (pushed.current) { pushed.current = false; window.history.back(); } else go({ item: null });
    setTimeout(() => (from && document.getElementById(rowId(from)) || document.getElementById("inbox-title"))?.focus(), 60);
  }
  function onNext() {
    if (next) go({ item: next.id }); else back();
  }
  const solved = useCallback((done: InboxItem) => { setKept(done); drop(done.id); void read(); }, [drop, read]);

  /** Out of this view: the next one takes its place, or on a phone the list. */
  function leave(done: InboxItem) {
    setKept(null);
    drop(done.id);
    if (wide) go({ item: next?.id ?? null }); else back();
    void read();
  }
  async function bringBack(target: InboxItem, undo = false) {
    setBusy(true);
    const result = await reach(bringBackAction(target.id));
    setBusy(false);
    if (!result.ok) return notifyActionResult({ key: "inbox-snooze", type: "error", title: "No se pudo traer", description: "Sigue pospuesto. Vuelve a intentar.", reference: { ...result.reference, at: new Date().toISOString() } });
    setSaid({ text: "Volvió a «Por hacer»" });
    if (undo) void read(); else leave(target);
  }
  async function snooze(target: InboxItem, until: Date) {
    setBusy(true);
    const result = await reach(snoozeAction(target.id, until.toISOString()));
    setBusy(false);
    if (!result.ok) {
      if (result.code === "not_found") { leave(target); return notifyActionResult({ key: "inbox-snooze", type: "info", title: "Ya no estaba pendiente", description: "Alguien lo resolvió mientras tanto." }); }
      return notifyActionResult({ key: "inbox-snooze", type: "error", title: "No se pospuso", description: "Sigue en «Por hacer». Vuelve a intentar.", reference: { ...result.reference, at: new Date().toISOString() } });
    }
    leave(target);
setSaid({ text: `Vuelve ${soon(until.toISOString(), zone())}`, undo: { ...target, snoozed_until: null } });
  }

  const reading = !inbox && !failure;
  const alone = wide === false && item !== null;
  const problem = failure && (FAILURES[failure.code] ?? { title: "No pudimos cargar tu bandeja", description: "Revisa tu conexión y vuelve a intentarlo.", icon: CircleAlert });
  const empty = inbox !== null && items.length === 0;
  const EmptyIcon = EMPTY_ICON[view];
  const waiting = counts?.waiting ?? 0;
  const clientName = clients.find(entry => entry.id === client)?.name;

  return <>
    <header className={cn("flex flex-col gap-1", alone && "sr-only")}>
      <h1 id="inbox-title" tabIndex={-1} className="font-heading text-2xl font-semibold tracking-tight outline-none">Bandeja</h1>
      <p className="text-sm text-pretty text-muted-foreground">Lo que depende de ti en todas tus vacantes. Se resuelve aquí mismo.</p>
    </header>
    {problem ? <StateCard icon={problem.icon} tone={failure.code === "forbidden" ? "forbidden" : "error"} title={problem.title} description={problem.description}
      primaryAction={failure.code === "unauthenticated" ? { label: "Iniciar sesión", href: "/empresa/login" } : { label: "Reintentar", onClick: () => void read() }} />
    : <Card className={cn("min-w-0 gap-0 overflow-hidden py-0 lg:h-[calc(100dvh-13.5rem)] lg:min-h-[34rem] relative", alone && "max-lg:-mb-4 max-lg:rounded-b-none min-h-[calc(100dvh-4rem)] overflow-visible")}>
      <div className={cn("flex flex-wrap items-center justify-between gap-x-4 border-b border-border px-2 pt-2 sm:px-5", alone && "hidden")}>
        <Tabs value={view} onValueChange={value => { setKept(null); setSaid(null); go({ view: value as View, item: null }); }} className="-mx-1 min-w-0 max-w-full overflow-x-auto px-1 pb-2 [scrollbar-width:none]">
          <TabsList variant="line" aria-label="Vistas de la bandeja" className="h-auto! w-max">{VIEWS.map(entry => <TabsTrigger key={entry} value={entry} className={cn("min-h-11 gap-1.5 px-1.5 max-sm:text-[13px] sm:px-2.5", accentTab)}>
            {VIEW_LABEL[entry]}{entry !== "done" && !!counts?.[entry] && <span className={cn("rounded-full", accentTabCount, entry !== "todo" && "max-sm:sr-only")}><Total>{counts[entry]}</Total></span>}</TabsTrigger>)}</TabsList>
        </Tabs>
        {(clients.length > 1 || client) && <Select items={[{ value: ANY, label: "Todos los clientes" }, ...clients.map(entry => ({ value: entry.id, label: entry.name }))]} value={client ?? ANY} onValueChange={value => { setKept(null); setClient(value === ANY || !value ? null : value); go({ item: null }); }}>
          <SelectTrigger aria-label="Filtrar por cliente" className="mx-2 mb-3 min-h-10 max-w-full max-sm:w-full sm:mx-0 sm:mb-2"><SelectValue /></SelectTrigger>
          <SelectContent alignItemWithTrigger={false}><SelectGroup><SelectItem value={ANY}>Todos los clientes</SelectItem>{clients.map(entry => <SelectItem key={entry.id} value={entry.id}>{entry.name}{entry.count > 0 && <span className="text-muted-foreground tabular-nums"> · {entry.count}</span>}</SelectItem>)}</SelectGroup></SelectContent></Select>}
      </div>
      <p role="status" className="sr-only">{inbox ? `${VIEW_LABEL[view]}: ${view === "done" ? items.length : counts?.[view] ?? 0}` : "Cargando tu bandeja"}</p>
      {empty && !item ? <div className="flex flex-1 items-center justify-center px-5 py-10"><SectionEmpty headingLevel={2} icon={EmptyIcon} tone="empty" title={clientName ? `Nada de ${clientName} aquí` : EMPTY[view].title} description={clientName ? "Prueba con todos los clientes o con otra vista." : EMPTY[view].description}
          primaryAction={clientName ? { label: "Ver todos los clientes", onClick: () => setClient(null) } : undefined}
          secondaryAction={!clientName && view === "todo" && waiting > 0 ? { label: `Ver lo que espera al cliente (${waiting})`, onClick: () => go({ view: "waiting", item: null }) } : undefined} /></div>
      : <div className="flex min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
        <div className={cn("min-w-0 flex-1 lg:overflow-y-auto lg:border-r lg:border-border", alone && "hidden")}>
          {view !== "todo" && <p className="px-5 pt-4 pb-1 text-[13px] text-pretty text-muted-foreground">{VIEW_HELP[view]}</p>}
          {reading ? <ListLoading /> : empty ? <p className="px-5 py-6 text-sm text-muted-foreground">{EMPTY[view].title}.</p>
            : <InboxList items={items} view={view} selected={item?.id ?? null} onSelect={open} more={!!inbox?.next_cursor} loadingMore={loadingMore} moreFailed={moreFailed} onMore={() => void more()} />}
        </div>
        {item && wide !== null && <InboxDetail item={item} busy={busy} next={next} onBack={back} onNext={onNext} onSolved={solved} onSnooze={(target, until) => void snooze(target, until)} onBringBack={target => void bringBack(target)} />}
        {!item && wide && reading && <div aria-hidden="true" className="flex-1 p-6"><Skeleton className="h-6 w-64" /><Skeleton className="mt-3 h-4 w-48" /></div>}
      </div>}
      <div role="status" className="pointer-events-none z-20 max-lg:fixed max-lg:inset-x-4 max-lg:bottom-[calc(--spacing(4)+env(safe-area-inset-bottom,0px))] lg:absolute lg:bottom-4 lg:left-4">
        {said && <div className="pointer-events-auto flex min-h-12 w-fit max-w-full items-center gap-3 rounded-xl bg-foreground py-1 pr-1 pl-4 text-sm text-background shadow-lg max-lg:mx-auto motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2">
          <Check aria-hidden="true" className="size-4 shrink-0" /><span className="min-w-0 py-1.5">{said.text}</span>
          {said.undo ? <Button type="button" variant="ghost" className="h-10 shrink-0 font-semibold text-background underline underline-offset-4 hover:bg-background/15 hover:text-background" disabled={busy} onClick={() => void bringBack(said.undo!, true)}>Deshacer</Button> : <span className="w-3" />}</div>}
      </div>
    </Card>}
  </>;
}

function ListLoading() {
  return <div aria-busy="true" aria-hidden="true">{[0, 1, 2, 3].map(row => <div key={row} className="flex gap-3 px-5 py-3.5"><Skeleton className="size-9 shrink-0 rounded-xl" /><div className="flex flex-1 flex-col gap-2 pt-0.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3.5 w-full" /><Skeleton className="h-3 w-1/2" /></div></div>)}</div>;
}
