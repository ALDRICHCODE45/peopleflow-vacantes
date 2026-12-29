"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { DraftLeaveGuard } from "@/features/jobs/drafts/ui/draft-leave-guard";
import { cn } from "@/lib/utils";
import { beforeHiring, ruleOf, sleeps } from "../automations";
import type { ColumnKey, Definition, Template } from "../definition";
import { columnOf, fits, give, goesBetween, insertColumn, isSame, MAX_TEMPLATE_NAME, ownLeft, problemsOf, removeColumn, restoreColumn, tidy, type Tool } from "../edit";
import type { PanelProps, Selection } from "../selection";
import { walk, type Step } from "../walk";
import { NARROW } from "./geometry";
import css from "./map.module.css";
import { PathList } from "./path-list";
import { TemplateMap } from "./template-map";
import { ToolDock, TOOL_ICONS, WalkDock } from "./tool-dock";
import { useContainerSize } from "./use-container-size";
import { useMapDrag } from "./use-map-drag";
import { FULL, refused, TOOLS, usersOf } from "./words";

const LEAVE = { title: "¿Salir sin guardar?", description: "Lo que cambiaste en esta plantilla se pierde.", cancelLabel: "Seguir editando", confirmLabel: "Salir sin guardar" };
const STEP_MS = 3400;
const tip = (title: string) => notifyActionResult({ key: "template-tip", type: "info", title });
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The editor of a template: the path of a candidate, what happens in each place, and a panel for what is touched. */
export function TemplateEditor({ template, readOnly, renderPanel, onSave, backHref }: {
  template: Template; readOnly: boolean; renderPanel: (props: PanelProps) => ReactNode; backHref: string;
  /** True when it was saved, or what is wrong with its name. Whoever saves says how it went. */
  onSave: (name: string, definition: Definition) => Promise<boolean | { name: string }>;
}) {
  const [saved, setSaved] = useState({ name: template.name, definition: template.definition });
  const [name, setName] = useState(saved.name), [definition, setDefinition] = useState(saved.definition);
  const [selection, setSelection] = useState<Selection | null>(null), [placing, setPlacing] = useState<Tool | null>(null);
  const [tour, setTour] = useState<{ steps: Step[]; index: number; playing: boolean } | null>(null);
  const [saving, setSaving] = useState(false), [tried, setTried] = useState(false), [taken, setTaken] = useState<string | null>(null);
  const canvas = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), title = useRef<HTMLInputElement>(null), back = useRef<string | null>(null);
  const size = useContainerSize(canvas), narrow = size.width > 0 && size.width <= NARROW;
  const dirty = !readOnly && (name !== saved.name || !isSame(definition, saved.definition)), problems = tried ? problemsOf(name, definition) : [];

  const change = (next: Definition) => { if (!saving && !readOnly) setDefinition(next); };
  const open = (next: Selection) => { setTour(null); setPlacing(null); setSelection(next); back.current = `${next.piece === "portal" ? "client" : next.piece}:${next.column}`; };
  const shut = () => setSelection(null);
  const add = (index: number, tool: Tool) => {
    const made = insertColumn(definition, index, tool === "client_approval" || tool === "client_interview" ? tool : "other");
    if (!made) return tip(FULL);
    change(made.definition);
    open({ piece: "column", column: made.key, fresh: true });
  };
  const put = (tool: Tool, key: ColumnKey) => {
    const column = columnOf(definition, key);
    if (!column || goesBetween(tool)) return;
    if (!fits(definition, tool, column)) return tip(refused(tool, column, definition));
    change(give(definition, tool, key));
    open({ piece: tool, column: key });
  };
  /** Between two columns goes another one, or the rule that takes people from the first to the second. */
  const fill = (index: number, tool: Tool) => { if (goesBetween(tool)) return add(index, tool); setPlacing(null); put(tool, definition.columns[index - 1].key); };
  const { drag, grab, skipped } = useMapDrag({ canvas, definition, onMove: change, onDrop: (tool, place) => "gap" in place ? fill(place.gap, tool) : put(tool, place.column) });
  const touch = (next: Selection) => placing && !goesBetween(placing) ? put(placing, next.column) : open(next);

  const remove = (key: ColumnKey) => {
    const gone = removeColumn(definition, key), column = columnOf(definition, key), was = definition;
    if (!column || gone.definition === definition) return;
    change(gone.definition);
    back.current = null;
    shut();
    notifyActionResult({ key: "template-column", type: "info", title: `Quitaste «${column.name}»`, description: gone.delivered ? `Ahora cuenta como entregado «${gone.delivered}».` : undefined, action: { title: "Deshacer", onClick: () => setDefinition(now => restoreColumn(now, was, key)) } });
  };

  // The focus goes back to what opened the panel, or to its column when that is not there any more.
  const closed = useRef(true);
  useEffect(() => {
    if (selection) { closed.current = false; return; }
    if (closed.current) return;
    closed.current = true;
    const [, column] = back.current?.split(":") ?? [], find = (what: string) => root.current?.querySelector<HTMLElement>(`[data-open="${what}"]`);
    (back.current ? find(back.current) ?? find(`column:${column}`) : root.current?.querySelector<HTMLElement>("[data-open^='column:']"))?.focus({ preventScroll: true });
  }, [selection]);

  useEffect(() => {
    const leave = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (placing) setPlacing(null); else if (selection && !narrow) shut(); else if (tour) end();
    };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  });
  useEffect(() => {
    if (!tour?.playing) return;
    const timer = setTimeout(() => setTour(now => now && (now.index < now.steps.length - 1 ? { ...now, index: now.index + 1 } : { ...now, playing: false })), STEP_MS);
    return () => clearTimeout(timer);
  }, [tour]);

  // A rule falls asleep when what it waits for is taken away, and it says so once the hand lets go.
  const awake = useRef<Set<ColumnKey>>(new Set());
  useEffect(() => {
    if (drag) return;
    const lost = definition.columns.find(column => awake.current.has(column.key) && sleeps(definition, column));
    awake.current = new Set(definition.columns.filter(column => column.advance && ruleOf(definition, column)).map(column => column.key));
    if (lost) tip(beforeHiring(definition, lost.key) ? `«${lost.name}» ya no avanza solo: contratar lo confirmas tú` : `«${lost.name}» ya no avanza solo: le falta lo que esperaba`);
  }, [definition, drag]);

  const start = () => { setSelection(null); setPlacing(null); closed.current = true; setTour({ steps: walk(definition), index: 0, playing: !calm() }); };
  const end = () => { setTour(null); requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-walk]")?.focus()); };
  const discard = () => { setTaken(null); setName(saved.name); setDefinition(saved.definition); setTried(false); setPlacing(null); shut(); tip("La plantilla volvió a como estaba"); };

  async function save() {
    const clean = tidy(definition), [first] = problemsOf(name, clean);
    if (first) {
      setTried(true);
      if (first.column) open({ piece: first.piece ?? "column", column: first.column }); else { shut(); title.current?.focus(); }
      return;
    }
    setSaving(true);
    const done = await onSave(name.trim(), clean).catch((): false => false);
    setSaving(false);
    if (done !== true) {
      if (done) { setTaken(done.name); shut(); requestAnimationFrame(() => title.current?.focus()); }
      return;
    }
    setSaved({ name: name.trim(), definition: clean }); setName(name.trim()); setDefinition(clean); setTried(false);
  }

  const nameWrong = problems.find(problem => problem.column === null)?.text ?? taken, step = tour ? tour.steps[tour.index] : null;
  const shared = { definition, step, readOnly, wrong: new Set(problems.flatMap(problem => problem.column ?? [])), onOpen: touch, onGap: (index: number) => fill(index, placing ?? "column") };
  const saveButton = (big: string) => !readOnly && <Button type="button" disabled={!dirty || saving} aria-busy={saving} className={big} onClick={save}>{saving && <Spinner aria-hidden="true" />}{saving ? "Guardando…" : "Guardar"}</Button>;
  const panel = selection && renderPanel({ definition, selection, problems, readOnly, onChange: change, onSelect: open, onRemoveColumn: remove, onClose: shut });
  const Carried = drag && "tool" in drag ? TOOL_ICONS[drag.tool] : null;

  return <div ref={root} data-pf-template="" className={cn(css.map, "flex min-h-0 min-w-0 flex-1 flex-col max-md:min-h-[calc(100dvh-var(--header-height))]")} onClickCapture={event => { if (skipped()) { event.preventDefault(); event.stopPropagation(); } }}>
    <DraftLeaveGuard dirty={dirty && !saving} prompt={LEAVE} />
    <header className="z-5 flex min-h-17 flex-none items-center gap-2 border-b border-border bg-card px-2 lg:px-3.5">
      <Button variant="ghost" aria-label="Volver a tus plantillas" nativeButton={false} render={<Link href={backHref} />} className="size-10 rounded-xl pointer-coarse:size-11"><ArrowLeft aria-hidden="true" className="size-5" /></Button>
      <div className="min-w-0 flex-1">
        {readOnly ? <h1 className="truncate px-2 text-lg font-semibold">{name}</h1> : <><h1 className="sr-only">Plantilla: {name}</h1>
          <input ref={title} aria-label="Nombre de la plantilla" value={name} maxLength={MAX_TEMPLATE_NAME} disabled={saving} aria-invalid={!!nameWrong} aria-describedby={nameWrong ? "template-name-wrong" : undefined} onChange={event => { setName(event.target.value); setTaken(null); }}
            className="h-8 w-full max-w-[34ch] truncate rounded-lg bg-transparent px-2 text-[17px] font-semibold outline-none hover:bg-muted focus-visible:pf-focus-outline aria-invalid:ring-2 aria-invalid:ring-status-danger lg:text-lg" /></>}
        {nameWrong ? <p id="template-name-wrong" role="alert" className="truncate px-2 text-[13px] font-medium text-status-danger">{nameWrong}</p> : <p className="truncate px-2 text-[13px] text-muted-foreground">{readOnly ? "Solo el dueño de la agencia cambia las plantillas" : usersOf(template)}</p>}
      </div>
      {!readOnly && !narrow && <div className="flex items-center gap-2.5">
        {dirty && <p className="mr-1.5 hidden text-[13.5px] text-muted-foreground xl:block">Las vacantes que ya tienes no cambian</p>}
        <Button type="button" variant="outline" disabled={!dirty || saving} className="h-10 rounded-xl px-4" onClick={discard}>Descartar</Button>{saveButton("h-10 rounded-xl px-4")}
      </div>}
      {narrow && dirty && <Button type="button" variant="ghost" disabled={saving} className="h-11 rounded-xl px-3" onClick={discard}>Descartar</Button>}
    </header>
    <div ref={canvas} inert={saving} className={cn("relative flex min-h-0 flex-1 flex-col", narrow ? "md:overflow-y-auto" : "min-h-[34rem] overflow-hidden")}
      onClick={event => {
        // React also brings here what is pressed in a menu that the panel opens, and that is drawn outside of the map.
        if (event.target instanceof Element && event.currentTarget.contains(event.target) && !event.target.closest("button, aside, section, input")) { if (placing) setPlacing(null); else if (selection && !narrow) shut(); } }}>
      {size.width > 0 && (narrow ? <div className="flex-1"><PathList {...shared} /></div> : <TemplateMap {...shared} size={size} selection={selection} placing={placing} drag={drag} onGrab={(event, column) => grab(event, { column })} />)}
      {size.width > 0 && (tour ? <WalkDock narrow={narrow} {...tour} onStep={index => setTour({ ...tour, index, playing: false })} onEnd={end} onPlay={() => setTour(tour.playing ? { ...tour, playing: false } : { ...tour, playing: !calm(), index: tour.index === tour.steps.length - 1 ? 0 : calm() ? tour.index + 1 : tour.index })} />
        : (narrow || !selection) && <ToolDock narrow={narrow} readOnly={readOnly} full={ownLeft(definition) === 0} placing={placing} onGrab={(event, tool) => grab(event, { tool })} onCancel={() => setPlacing(null)} onWalk={start} save={saveButton("h-12.5 flex-1 rounded-2xl text-[15px]")}
          onChoose={tool => { if (goesBetween(tool) && ownLeft(definition) === 0) return tip(FULL); setSelection(null); setPlacing(tool); }} />)}
      {!narrow && <aside aria-label="Lo que estás cambiando" inert={!selection} data-open={selection !== null} className={cn(css.panel, css.raised, "absolute top-3 right-3 bottom-3 z-7 flex w-93 flex-col overflow-hidden rounded-[22px] bg-card", !selection && "invisible translate-x-[calc(100%+1.5rem)]")}>{panel}</aside>}
    </div>
    {narrow && <Sheet open={selection !== null} onOpenChange={next => { if (!next) shut(); }}><SheetContent side="bottom" showCloseButton={false} className="flex max-h-[86dvh] flex-col gap-0 p-0">
      <SheetTitle className="sr-only">Lo que estás cambiando</SheetTitle><SheetDescription className="sr-only">Lo que cambias aquí se guarda con la plantilla.</SheetDescription>{panel}</SheetContent></Sheet>}
    {Carried && drag && "tool" in drag && <div aria-hidden="true" className="pointer-events-none fixed top-0 left-0 z-50 grid h-18.5 w-21 content-center justify-items-center gap-1 rounded-[20px] bg-card text-xs font-semibold shadow-xl ring-2 ring-primary" style={{ transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -60%) rotate(-3deg)` }}><Carried className="size-5.5 text-primary-text" />{TOOLS.find(one => one.tool === drag.tool)?.text}</div>}
  </div>;
}
