"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import { PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { reach } from "@/features/clients/reach";
import { pipelineLoadReason } from "@/features/employer-vacancies/vacancy-config/columns-module";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { loadBoardAction } from "@/features/pipeline-movement/actions";
import { useNews } from "@/lib/news";
import { loadAsTemplateAction } from "../actions";
import type { ColumnKey, Definition } from "../definition";
import { NARROW } from "../map/geometry";
import css from "../map/map.module.css";
import { PathList } from "../map/path-list";
import { TemplateMap } from "../map/template-map";
import { useContainerSize } from "../map/use-container-size";
import { TemplatePanel } from "../panels/template-panel";
import type { Selection } from "../selection";

const nothing = () => {};
const NO_PROBLEM: ReadonlySet<ColumnKey> = new Set();

/** How this vacancy advances: its own columns and rules, with what was changed here, and how many people are in each one now. */
export function VacancyMap({ vacancyId }: { vacancyId: string }) {
  const [attempt, setAttempt] = useState(0), [loaded, setLoaded] = useState<{ id: string; definition?: Definition; error?: string } | null>(null), [people, setPeople] = useState<readonly number[]>([]);
  useEffect(() => {
    let live = true;
    void reach(loadAsTemplateAction(vacancyId)).then(result => { if (live) setLoaded({ id: vacancyId, ...(result.ok ? { definition: result.data.definition } : { error: result.code === "uncertain" ? "no_response" : result.code }) }); });
    // How many there are only adds to the map: without them it is the same map.
    void loadBoardAction(vacancyId).then(result => { if (live && result.ok) setPeople(result.data.stages.map(stage => stage.count)); }, nothing);
    return () => { live = false; };
  }, [vacancyId, attempt]);
  useNews(() => setAttempt(count => count + 1), true);
  if (loaded?.id !== vacancyId) return <div role="status" aria-label="Cargando el mapa"><Skeleton className="h-[32rem] w-full rounded-3xl" /></div>;
  if (!loaded.definition) return <DraftEditErrorState reason={pipelineLoadReason(loaded.error ?? "")} onRetry={() => { setLoaded(null); setAttempt(count => count + 1); }} />;
  return <Canvas definition={loaded.definition} people={people} vacancyId={vacancyId} />;
}

function Canvas({ definition, people, vacancyId }: { definition: Definition; people: readonly number[]; vacancyId: string }) {
  const canvas = useRef<HTMLDivElement>(null), size = useContainerSize(canvas), narrow = size.width > 0 && size.width <= NARROW, [selection, setSelection] = useState<Selection | null>(null);
  const shut = () => {
    const back = selection && `${selection.piece}:${selection.column}`;
    setSelection(null);
    requestAnimationFrame(() => { if (back) canvas.current?.querySelector<HTMLElement>(`[data-open="${back}"]`)?.focus(); });
  };
  useEffect(() => {
    if (!selection || narrow) return;
    const leave = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) shut(); };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  });
  const shared = useMemo(() => ({ definition, people, wrong: NO_PROBLEM, step: null, readOnly: true, onOpen: setSelection, onGap: nothing }), [definition, people]);
  const panel = selection && <TemplatePanel definition={definition} selection={selection} problems={[]} readOnly onChange={nothing} onSelect={setSelection} onRemoveColumn={nothing} onClose={shut} />;
  return <section aria-labelledby="vacancy-map" className="flex flex-col gap-4">
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
      <h2 id="vacancy-map" className="font-heading text-lg font-semibold">Así avanza esta vacante</h2>
      <p className="text-sm text-pretty text-muted-foreground">Con lo que se cambió solo en ella. Los números dicen cuántas personas hay ahora; lo que está apagado no sale.</p></div>
      {/* Always to what this vacancy has: it works with its own copy, whatever happens to the template it started with. */}
      <Button variant="outline" nativeButton={false} render={<Link href={`/empresa/vacantes/${vacancyId}/configuracion/automatizaciones`} />} className="h-10 max-sm:h-11 max-sm:w-full"><PencilLine aria-hidden="true" data-icon="inline-start" />Editar en esta vacante</Button>
    </div>
    <div ref={canvas} data-pf-vacancy-map="" className={cn(css.map, "relative rounded-3xl ring-1 ring-border", !narrow && "h-[clamp(32rem,calc(100dvh-19rem),46rem)] overflow-clip")}
      onClick={event => { if (selection && !narrow && event.target instanceof Element && event.currentTarget.contains(event.target) && !event.target.closest("button, aside")) shut(); }}>
      {size.width > 0 && (narrow ? <PathList {...shared} /> : <TemplateMap {...shared} size={size} selection={selection} placing={null} drag={null} onGrab={nothing} />)}
      {!narrow && <aside aria-label="Lo que estás viendo" inert={!selection} data-open={selection !== null} className={cn(css.panel, css.raised, "absolute top-3 right-3 bottom-3 z-7 flex w-93 flex-col overflow-hidden rounded-[22px] bg-card", !selection && "invisible translate-x-[calc(100%+1.5rem)]")}>{panel}</aside>}
    </div>
    {narrow && <Sheet open={selection !== null} onOpenChange={next => { if (!next) shut(); }}><SheetContent side="bottom" showCloseButton={false} className="flex max-h-[86dvh] flex-col gap-0 p-0">
      <SheetTitle className="sr-only">Lo que estás viendo</SheetTitle><SheetDescription className="sr-only">Así está en esta vacante.</SheetDescription>{panel}</SheetContent></Sheet>}
  </section>;
}
