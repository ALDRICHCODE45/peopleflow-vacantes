"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "cn";
import { CircleAlert, ListChecks, ListFilter, Lock, LogIn, PanelLeft, Search, X } from "lucide-react";
import { notifyActionResult } from "@/components/feedback/notify";
import { SaidBar, useSaid } from "@/components/feedback/said-bar";
import { UnreadableNotice } from "@/components/feedback/unreadable";
import { SectionEmpty, StateCard } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { reach } from "@/features/clients/reach";
import { bringBackAction, loadInboxAction, snoozeAction } from "../actions";
import { EMPTY, soon, TYPE_LABEL, VIEW_HELP, VIEW_LABEL } from "../copy";
import { MAX_SEARCH, TYPES, VIEWS, type InboxItem, type ItemType, type View } from "../model";
import { useInbox } from "../use-inbox";
import { InboxDetail } from "./inbox-detail";
import { InboxList, rowId } from "./inbox-list";
import { ListHandle, useListWidth } from "./list-width";
import { InboxFilters, InboxViews, VIEW_ICON } from "./inbox-nav";
import { together } from "@/lib/reads/together";

const EMPTY_ICON = { ...VIEW_ICON, todo: ListChecks } as const;
const HIDDEN = "peopleflow.inbox.views";
const SEARCH_MS = 300;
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

/** Where something is now: to be done, waiting, put off or done. */
async function find(id: string): Promise<{ view: View; item: InboxItem } | null> {
  for (const view of VIEWS) {
    const result = await reach(together(loadInboxAction, { view, type: null, client: null, search: "", cursor: null }));
    const item = result.ok ? result.data.items.find(entry => entry.id === id) : undefined;
    if (item) return { view, item };
  }
  return null;
}

/** What depends on this recruiter in all their vacancies, and the place to solve it. */
export function InboxPage() {
  const params = useSearchParams(), pathname = usePathname();
  const wide = useWide();
  const view = VIEWS.find(entry => entry === params.get("vista")) ?? "todo";
  // What takes the place of what was open. The address follows one render later, and until then nothing else must open.
  const [coming, setComing] = useState<string | null>(null);
  const written = params.get("pendiente"), selected = coming ?? written;
  useEffect(() => { if (coming === written) setComing(null); }, [coming, written]);
  const type = TYPES.find(entry => entry === params.get("tipo")) ?? null;
  const client = params.get("cliente"), search = params.get("buscar") ?? "";
  const { inbox, failure, counts, types, clients, read, more, loadingMore, moreFailed, drop } = useInbox({ view, type, client, search });
  const [typed, setTyped] = useState(search);
  const [filtering, setFiltering] = useState(false);
  const pane = useRef<HTMLElement>(null);
  const [listWidth, setListWidth] = useListWidth();
  // The column of views, as this person left it.
  const [hidden, setHidden] = useState(false);
  useEffect(() => { try { setHidden(window.localStorage.getItem(HIDDEN) === "hidden"); } catch { /* Storage disabled: shown. */ } }, []);
  function hide(next: boolean) { setHidden(next); try { window.localStorage.setItem(HIDDEN, next ? "hidden" : "shown"); } catch { /* It lasts until the page goes. */ } }
  const [busy, setBusy] = useState(false);
  // What was open stays open after it leaves the list, until the person goes on.
  const [kept, setKept] = useState<InboxItem | null>(null);
  // Beside the list and not as a toast, which would cover the actions of what opens next.
  const { said, say, hush } = useSaid();
  const place = useRef(0);
  const [looked, setLooked] = useState<string | null>(null), looking = useRef<string | null>(null);
  const pushed = useRef(false);

  type Place = { view?: View; type?: ItemType | null; client?: string | null; search?: string; item?: string | null };
  const go = useCallback((next: Place, how: "push" | "replace" = "replace") => {
    const query = new URLSearchParams(window.location.search);
    if (next.view) { if (next.view === "todo") query.delete("vista"); else query.set("vista", next.view); }
    for (const [name, value] of [["tipo", next.type], ["cliente", next.client], ["buscar", next.search], ["pendiente", next.item]] as const) if (value !== undefined) { if (value) query.set(name, value); else query.delete(name); }
    const url = query.size ? `${pathname}?${query}` : pathname;
    if (how === "push") window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
  }, [pathname]);

  /** Another list: nothing of the one before stays open. */
  const list = useCallback((next: Place) => { setKept(null); hush(); setFiltering(false); go({ ...next, item: null }); }, [go, hush]);
  useEffect(() => {
    if (typed.trim() === search) return;
    const timer = setTimeout(() => { setKept(null); go({ search: typed.trim(), item: null }); }, SEARCH_MS);
    return () => clearTimeout(timer);
  }, [typed, search, go]);

  const items = inbox?.items ?? NONE;
  const position = items.findIndex(item => item.id === selected);
  const item = position >= 0 ? items[position] : kept?.id === selected ? kept : null;
  useEffect(() => { if (position >= 0) { place.current = position; setKept(items[position]); } }, [position, items]);
  // Side by side something is always open; and an address with something that is no longer here opens the list.
  useEffect(() => {
    if (!inbox || wide === null || item) return;
    // A notice may lead to something that has just come, or that is in another view: it is looked for before opening another one.
    if (selected && looked !== selected) {
      if (looking.current === selected) return;
      looking.current = selected;
      void find(selected).then(found => {
        if (looking.current !== selected) return;
        looking.current = null;
        if (found) { setKept(found.item); go({ view: found.view, item: selected }); void read(); } else say("Ese pendiente ya no está en tu bandeja");
        setLooked(selected);
      });
      return;
    }
    const first = wide ? inbox.items[0]?.id ?? null : null;
    if (first !== selected) go({ item: first });
  }, [inbox, wide, item, selected, looked, go, read, say]);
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

  /** Undone: what is asked again stays open, wherever it was undone from. */
  const replaced = useCallback((heir: InboxItem) => { setKept(heir); setComing(heir.id); go({ view: "todo", item: heir.id }); void read(); }, [go, read]);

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
    say("Volvió a «Por hacer»");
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
    say(`Vuelve ${soon(until.toISOString(), zone())}`, () => void bringBack({ ...target, snoozed_until: null }, true));
  }

  const reading = !inbox && !failure;
  const alone = wide === false && item !== null;
  const problem = failure && (FAILURES[failure.code] ?? { title: "No pudimos cargar tu bandeja", description: "Revisa tu conexión y vuelve a intentarlo.", icon: CircleAlert });
  const missing = inbox?.unreadable_items ?? 0;
  const empty = inbox !== null && items.length === 0;
  const EmptyIcon = EMPTY_ICON[view];
  const waiting = counts?.waiting ?? 0;
  const clientName = clients.find(entry => entry.id === client)?.name;
  const filters = [type && TYPE_LABEL[type], client && (clientName ?? "Un cliente")].filter(Boolean).join(" · ");
  const filtered = Boolean(filters || search);
  const total = view === "done" || filtered ? null : counts?.[view];
  const nav = { type, client, types, clients, onType: (next: ItemType | null) => list({ type: next, view: "todo" }), onClient: (next: string | null) => list({ client: next }) };
  const onView = (next: View) => list({ view: next, type: null });
  const clear = () => { setTyped(""); list({ type: null, client: null, search: "" }); };

  if (problem) return <div className="p-4 md:p-6"><h1 className="sr-only">Bandeja</h1><StateCard icon={problem.icon} tone={failure.code === "forbidden" ? "forbidden" : "error"} title={problem.title} description={problem.description}
    primaryAction={failure.code === "unauthenticated" ? { label: "Iniciar sesión", href: "/empresa/login" } : { label: "Reintentar", onClick: () => void read() }} /></div>;
  return <div className="relative flex min-h-0 min-w-0 flex-1">
    <h1 className="sr-only">Bandeja</h1>
    {!hidden && <nav aria-label="Vistas, tipos y clientes" className="hidden w-60 shrink-0 flex-col overflow-y-auto border-r border-border px-2.5 pt-3 pb-5 @[66rem]/main:flex">
      <InboxViews view={view} type={type} counts={counts} onView={onView} /><InboxFilters {...nav} />
    </nav>}
    <section ref={pane} aria-label="Pendientes" style={wide ? { flexBasis: listWidth } : undefined} className={cn("flex min-h-0 min-w-0 flex-1 flex-col bg-card transition-none lg:min-w-72 lg:grow-0 lg:basis-98", alone && "hidden")}>
      <header className="flex min-h-14 shrink-0 items-center gap-1 pr-3 pl-5 max-md:pl-4">
        <Button type="button" variant="ghost" size="icon" className="-ml-2.5 hidden size-9 text-muted-foreground aria-expanded:bg-transparent aria-expanded:hover:bg-muted @[66rem]/main:inline-flex" aria-expanded={!hidden} aria-label={hidden ? "Mostrar vistas y clientes" : "Ocultar vistas y clientes"} onClick={() => hide(!hidden)}><PanelLeft aria-hidden="true" /></Button>
        <h2 id="inbox-title" tabIndex={-1} className="min-w-0 flex-1 truncate font-heading text-[17px] font-semibold tracking-tight outline-none">{type ? TYPE_LABEL[type] : VIEW_LABEL[view]}{!!total && <span className="ml-2 text-sm font-medium text-muted-foreground tabular-nums">{new Intl.NumberFormat("es-MX").format(total)}</span>}</h2>
        <Button type="button" variant="ghost" size="icon" className={cn("size-11 text-muted-foreground md:size-9 @[66rem]/main:hidden", filters && "text-primary")} aria-label="Filtrar por tipo o cliente" onClick={() => setFiltering(true)}><ListFilter aria-hidden="true" /></Button>
      </header>
      <label className="mx-4 mb-2.5 flex h-11 shrink-0 items-center gap-2 rounded-lg bg-input/50 px-3 focus-within:pf-focus-outline md:h-10"><Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="sr-only">Buscar en la bandeja</span>
        <input type="text" enterKeyHint="search" autoComplete="off" maxLength={MAX_SEARCH} value={typed} onChange={event => setTyped(event.target.value)} onKeyDown={event => { if (event.nativeEvent.code === "Escape") setTyped(""); }} placeholder="Buscar persona, cliente o vacante" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm" />
        {typed && <button type="button" aria-label="Borrar la búsqueda" onClick={() => setTyped("")} className="-mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:pf-focus-outline"><X aria-hidden="true" className="size-4" /></button>}
      </label>
      <div role="group" aria-label="Vistas de la bandeja" className="flex shrink-0 gap-2 overflow-x-auto px-4 pt-0.5 pb-2.5 [scrollbar-width:none] @[66rem]/main:hidden">{VIEWS.map(entry => <button key={entry} type="button" aria-current={view === entry && !type ? "true" : undefined} onClick={() => onView(entry)}
        className={cn("min-h-11 shrink-0 cursor-pointer rounded-full px-3.5 text-sm font-medium ring-1 ring-border outline-none ring-inset focus-visible:pf-focus-outline md:min-h-9", view === entry && !type && "bg-brand-selected font-semibold text-brand-selected-foreground ring-primary/40")}>{VIEW_LABEL[entry]}{entry !== "done" && !!counts?.[entry] && <span className="ml-1.5 tabular-nums opacity-75">{counts[entry]}</span>}</button>)}</div>
      {filters && <p className="flex shrink-0 items-center gap-2 px-5 pb-2 text-[13px] text-muted-foreground max-md:px-4"><span className="min-w-0 truncate">{type && !client ? "Solo este tipo" : filters}</span><button type="button" onClick={() => list({ type: null, client: null })} className="min-h-8 shrink-0 cursor-pointer rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:pf-focus-outline">Quitar filtro</button></p>}
      <p role="status" className="sr-only">{inbox ? `${type ? TYPE_LABEL[type] : VIEW_LABEL[view]}: ${filtered || view === "done" ? items.length + missing : counts?.[view] ?? 0}` : "Cargando tu bandeja"}</p>
      <div className="min-h-0 flex-1 border-t border-border/70 md:overflow-y-auto md:overscroll-contain">
        {view !== "todo" && !empty && <p className="border-b border-border/70 px-5 py-2.5 text-[13px] text-pretty text-muted-foreground max-md:px-4">{VIEW_HELP[view]}</p>}
        {missing > 0 && <div className="px-4 py-3"><UnreadableNotice id="inbox-unreadable" count={missing} list="inbox" /></div>}
        {reading ? <ListLoading /> : empty && missing ? null : empty ? <div className="px-5 py-12"><SectionEmpty headingLevel={3} icon={filtered ? Search : EmptyIcon} tone="empty" title={search ? "No encontramos eso aquí" : filtered ? "Nada con este filtro" : EMPTY[view].title}
            description={search ? "Prueba con el nombre de la persona, del cliente o de la vacante, o busca en otra vista." : filtered ? "Prueba con otro tipo o cliente." : EMPTY[view].description}
            primaryAction={filtered ? { label: search ? "Borrar la búsqueda" : "Quitar filtro", onClick: clear } : undefined}
            secondaryAction={!filtered && view === "todo" && waiting > 0 ? { label: `Ver lo que espera al cliente (${waiting})`, onClick: () => onView("waiting") } : undefined} /></div>
          : <InboxList items={items} view={view} selected={item?.id ?? null} onSelect={open} more={!!inbox?.next_cursor} loadingMore={loadingMore} moreFailed={moreFailed} onMore={() => void more()} />}
      </div>
    </section>
    <ListHandle list={pane} width={listWidth} onChange={setListWidth} />
    {item && wide !== null ? <InboxDetail item={item} busy={busy} next={next} onBack={back} onNext={onNext} onSolved={solved} onReplaced={replaced} onSnooze={(target, until) => void snooze(target, until)} onBringBack={target => void bringBack(target)} onAgain={() => void read()} />
      : <div aria-hidden={reading} className="hidden min-w-0 flex-1 flex-col bg-card lg:flex lg:min-w-100">{reading ? <div className="p-6"><Skeleton className="h-6 w-64" /><Skeleton className="mt-3 h-4 w-48" /></div> : <p className="m-auto px-6 text-sm text-muted-foreground">{empty ? "" : "Elige un pendiente para verlo aquí."}</p>}</div>}
    <SaidBar said={said} busy={busy} />
    <Sheet open={filtering} onOpenChange={setFiltering}><SheetContent side="bottom" className="max-h-[86dvh] gap-0 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-md"><SheetHeader><SheetTitle>Filtrar la bandeja</SheetTitle></SheetHeader><div className="px-3 [&>h2:first-child]:pt-0"><InboxFilters {...nav} /></div></SheetContent></Sheet>
  </div>;
}

function ListLoading() {
  return <div aria-busy="true" aria-hidden="true">{[0, 1, 2, 3].map(row => <div key={row} className="flex gap-3.5 border-b border-border/70 px-5 py-3.5"><Skeleton className="size-9 shrink-0 rounded-full" /><div className="flex flex-1 flex-col gap-2 pt-0.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3.5 w-full" /><Skeleton className="h-3 w-1/2" /></div></div>)}</div>;
}
