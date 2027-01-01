"use client";
import { useRef, useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { ChevronsLeftRight, ChevronsRightLeft, GripVertical, ListFilter, LockKeyhole } from "lucide-react";
import { cn } from "cn";
import { plural } from "@/features/employer-vacancies/plural";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { allowedMoveTargets } from "./helpers";
import type { Board, Participation } from "./model";
import type { Notice } from "./board-feedback";
import { CandidateCard } from "./candidate-card";
import { turnOf } from "./turn";
import { type LateActions } from "./departure";
import { Hint, stageClass } from "./pipeline-presentation";
import { canMoveTo } from "@/features/jobs/drafts/pipeline/editor-model";
import type { BoardColumnOrder } from "./use-board-column-order";
import { ColumnOrderControls } from "./column-order-controls";
import { useSubmissions } from "@/features/client-submissions/state";
import { Button } from "@/components/ui/button";
import { NO_SUBSTATE, stepsIn } from "./substates";
import type { useFold } from "./use-fold";

type Props = {
  board: Board; pending: Set<string>; locked: boolean; notices: Record<string, Notice>; columnOrder?: BoardColumnOrder;
  onMove: (id: string, target: string) => void; onDetail: (id: string, tab?: string) => void;
  onDisposition: (id: string, kind: "discard" | "recover") => void;
  onSubstate?: (id: string, substateId: string | null) => void; visibleItems?: Participation[]; filtered?: boolean;
  /** Replacement entry points (S1/S3/S6); absent for an old backend, which sends none of the lifecycle keys. */
  late?: LateActions;
  /** Vacancy configuration for the columns: with no substates defined the card menu links here. */
  /** The empty columns are folded. */
  folding?: ReturnType<typeof useFold>;
};
function Column({ stage, mine, countLabel = String(stage.count), disabled, dragging, children, order, lifted, insertion, finished, steps, shown, onFold }: { /** Its steps, over its people. */ steps?: React.ReactNode; /** On a phone only one is seen. */ shown: boolean; onFold?: () => void; /** How many of these need the recruiter. */ mine: number; stage: Board["stages"][number] | Board["exit"]; disabled: boolean; dragging: boolean; children: React.ReactNode; finished: boolean; countLabel?: string; order?: BoardColumnOrder; lifted: boolean; insertion: "left" | "right" | null }) {
  const { setNodeRef } = useDroppable({ id: stage.id, disabled });
  // While choosing whom to send, a bar floats over the board: the last card must be able to scroll clear of it.
  const choosing = useSubmissions()?.selecting ?? false;
  const drag = useDraggable({ id: stage.id, disabled: !order || order.locked || stage.kind === "new" || stage.kind === "placement" || stage.kind === "discarded", data: { type: "column" }, attributes: { roleDescription: "Columna del pipeline" } });
  const candidateLabel = countLabel.includes(" de ") ? `${countLabel.split(" de ")[0]} de ${plural(Number(countLabel.split(" de ")[1]), "candidato", "candidatos")}` : plural(Number(countLabel), "candidato", "candidatos");
  return <section ref={node => { setNodeRef(node); drag.setNodeRef(node); }} role="region" aria-label={`${stage.name}: ${candidateLabel}`}  aria-describedby={dragging ? `drop-status-${stage.id}` : undefined}
    data-drop-disabled={disabled} data-pf-published-column="" className={cn("stage-column group/column relative flex min-h-[420px] w-[284px] shrink-0 snap-start flex-col rounded-xl p-2 max-md:w-full", !shown && "max-md:hidden", " transition-opacity motion-reduce:transition-none", stageClass(stage.kind), dragging && (disabled ? "opacity-35" : "outline outline-1 outline-dashed outline-primary"), lifted && "opacity-55", insertion && "before:absolute before:inset-y-0 before:w-1 before:rounded-full before:bg-primary", insertion === "left" && "before:-left-2", insertion === "right" && "before:-right-2")}>
    {insertion && <span className="sr-only">Insertar {insertion === "left" ? "antes" : "después"} de {stage.name}</span>}
    <div className="stage-heading mb-3 flex h-10 shrink-0 items-center gap-2 rounded-lg px-2"><span aria-hidden="true" className="stage-dot size-2 shrink-0 rounded-full" /><h3 className="min-w-0 truncate text-[13px] font-semibold" title={stage.name}>{stage.name}</h3><Badge variant="secondary" className="stage-count tabular-nums" aria-label={candidateLabel}>{countLabel}</Badge>
      {mine > 0 && <Hint text={mine === 1 ? "1 te toca a ti" : `${mine} te tocan a ti`}><Badge role="img" tabIndex={0} className="tabular-nums" aria-label={mine === 1 ? "1 te toca a ti" : `${mine} te tocan a ti`}>{mine}</Badge></Hint>}
      {order && <ColumnOrderControls stage={stage} order={order} drag={drag} finished={finished} />}
      {onFold && <Hint text="Plegar"><Button type="button" variant="ghost" size="icon" aria-label={`Plegar ${stage.name}`} className="ml-auto size-8 max-md:hidden" onClick={onFold}><ChevronsRightLeft aria-hidden="true" className="size-4" /></Button></Hint>}
      {stage.kind === "discarded" && <Hint text="Se llega descartando, no moviendo"><span role="img" tabIndex={0} aria-label="Se llega descartando, no moviendo" className={cn("flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring", !onFold && "ml-auto")}><LockKeyhole aria-hidden="true" className="size-3.5" /></span></Hint>}
    </div>
    {dragging && <p id={`drop-status-${stage.id}`} className="sr-only">{disabled ? "Destino no permitido para este movimiento." : "Suelta aquí para solicitar el movimiento."}</p>}
    {steps}
    <ScrollArea role="region" aria-label={`Candidatos en ${stage.name}`} className="pf-column-scroll min-h-0 flex-1">
      <div className={cn("p-0.5 pr-3", choosing && "pb-20")}>{children}</div>
    </ScrollArea>
  </section>;
}
/** An empty column, folded: its name, and it still takes whoever is left on it. */
function Folded({ stage, disabled, dragging, onOpen }: { stage: Board["stages"][number] | Board["exit"]; disabled: boolean; dragging: boolean; onOpen: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id, disabled });
  return <section ref={setNodeRef} role="region" aria-label={`${stage.name}: 0 candidatos`} data-drop-disabled={disabled} data-pf-folded="" className={cn("flex w-11.5 shrink-0 snap-start max-md:hidden", dragging && disabled && "opacity-35")}>
    <button type="button" aria-label={`Abrir ${stage.name}, vacía`} title={`Abrir «${stage.name}»`} onClick={onOpen} className={cn("group/folded flex w-full flex-col items-center gap-2.5 rounded-xl bg-muted/45 py-3 ring-1 ring-border outline-none ring-inset hover:bg-brand-selected focus-visible:pf-focus-outline", dragging && !disabled && "ring-primary", isOver && !disabled && "bg-brand-selected ring-2")}>
      <ChevronsLeftRight aria-hidden="true" className="size-4 text-muted-foreground group-hover/folded:text-primary-text" /><span className="max-h-64 truncate text-[13px] font-medium text-muted-foreground [writing-mode:vertical-rl] group-hover/folded:text-primary-text">{stage.name}</span></button>
  </section>;
}

/** Only with enough people for it to help, and the first ones: they never take more than two lines from the people. */
const ENOUGH = 3, FIRST = 3;
function StepFilter({ name, steps, items, value, onChange }: { name: string; steps: readonly { id: string; name: string }[]; items: readonly Participation[]; value: string | null; onChange: (value: string | null) => void }) {
  const [all, setAll] = useState(false), there = [...steps, { id: NO_SUBSTATE, name: "Sin paso" }].flatMap(step => { const count = items.filter(item => (item.substate_id ?? NO_SUBSTATE) === step.id).length; return count ? [{ ...step, count }] : []; }), look = "min-h-7.5 rounded-lg bg-card/55 px-2.5 text-xs font-medium text-muted-foreground outline-none hover:bg-card focus-visible:pf-focus-outline aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:ring-[1.5px] aria-pressed:ring-brand-selected-edge pointer-coarse:min-h-10";
  // The chosen one is always seen.
  const seen = all ? there : there.filter((step, index) => index < FIRST || step.id === value), rest = there.length - seen.length;
  return <div role="group" aria-label={`Ver un paso de ${name}`} className="mb-2.5 flex flex-wrap gap-1.5 px-0.5">{[{ id: null, name: "Todos", count: items.length }, ...seen].map(({ id, name, count }) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
    className={look}>{name} <span className="tabular-nums opacity-75">{count}</span></button>)}
    {(rest > 0 || all) && <button type="button" aria-expanded={all} aria-label={all ? "Ver menos pasos" : `Ver ${plural(rest, "paso más", "pasos más")}`} onClick={() => setAll(now => !now)} className={look}>{all ? "Menos" : `+${rest}`}</button>}</div>;
}

/** On a phone there is one column at a time: first those with somebody, and the empty ones behind a button. */
function PhoneTabs({ stages, countOf, value, onChange }: { stages: readonly (Board["stages"][number] | Board["exit"])[]; countOf: (id: string) => number; value: string; onChange: (id: string) => void }) {
  const [all, setAll] = useState(false), empty = stages.filter(stage => !countOf(stage.id) && stage.id !== value).length, row = useRef<HTMLDivElement>(null);
  return <div ref={row} role="group" aria-label="Elegir columna" className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:hidden">
    {stages.filter(stage => all || countOf(stage.id) || stage.id === value).map(stage => <button key={stage.id} type="button" aria-pressed={stage.id === value} onClick={event => { onChange(stage.id); event.currentTarget.scrollIntoView?.({ inline: "center", block: "nearest", behavior: "smooth" }); }}
      className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-card px-3.5 text-sm font-medium ring-1 ring-border outline-none ring-inset focus-visible:pf-focus-outline aria-pressed:bg-brand-selected aria-pressed:font-semibold aria-pressed:text-primary-text aria-pressed:ring-brand-selected-edge">{stage.name}<span className="text-[13px] font-semibold text-muted-foreground tabular-nums">{countOf(stage.id)}</span></button>)}
    {empty > 0 && <button type="button" aria-expanded={all} onClick={() => setAll(now => !now)} className="min-h-11 shrink-0 rounded-xl px-3.5 text-sm font-medium text-muted-foreground ring-1 ring-border outline-none ring-inset focus-visible:pf-focus-outline">{all ? "Ocultar vacías" : plural(empty, "vacía", "vacías")}</button>}
  </div>;
}

export function BoardColumns({ board, pending, locked, notices, onMove, onDetail, onDisposition, onSubstate, visibleItems = board.participations, filtered = false, columnOrder, late, folding }: Props) {
  const latest = useSubmissions()?.latest;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [columnId, setColumnId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [only, setOnly] = useState<Readonly<Record<string, string | null>>>({}), [chosen, setChosen] = useState<string | null>(null);
  const everything = [...board.stages, board.exit], countOf = (id: string) => board.participations.filter(item => item.stage_id === id).length, shownId = (everything.find(stage => stage.id === chosen) ?? board.stages.find(stage => countOf(stage.id)) ?? board.stages[0]).id;
  const activeColumn = board.stages.find(stage => stage.id === columnId);
  const columnIndex = (id: string) => columnOrder?.editor?.stages.findIndex(stage => stage.key === id) ?? -1;
  const canDropColumn = (id: string) => !!columnId && !!columnOrder?.editor && !columnOrder.locked && canMoveTo(columnOrder.editor, columnId, columnIndex(id));
  const active = board.participations.find(item => item.id === activeId);
  const targets = active ? allowedMoveTargets(board, active) : [];
  const suppressClick = useRef(false);
  const keyboard = useRef(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor));
  const collision: CollisionDetection = args => keyboard.current ? closestCorners(args) : pointerWithin(args);
  const finish = () => { setActiveId(null); setColumnId(null); setOverId(null); window.setTimeout(() => { suppressClick.current = false; }, 0); };
  function end(event: DragEndEvent) {
    finish();
    if (!event.over || locked || board.lifecycle.process === "finished") return;
    if (event.active.data?.current?.type === "column") void columnOrder?.move(String(event.active.id), columnIndex(String(event.over.id)));
    else onMove(String(event.active.id), String(event.over.id));
  }
  return <DndContext id="movement-board" sensors={sensors} collisionDetection={collision}
    onDragStart={event => { suppressClick.current = true; keyboard.current = event.activatorEvent.type === "keydown"; if (event.active.data?.current?.type === "column") setColumnId(String(event.active.id)); else setActiveId(String(event.active.id)); }}
    onDragOver={({ over }) => setOverId(over ? String(over.id) : null)}
    onDragEnd={end} onDragCancel={finish}
    accessibility={{ screenReaderInstructions: { draggable: "Presiona espacio o enter para levantar, usa las flechas para elegir destino y espacio o enter para soltar. Escape cancela. Para columnas también puedes usar el menú Orden de columna: Mover a la izquierda o Mover a la derecha. Para tarjetas usa el menú Mover a…." },
      announcements: {
        onDragStart: ({ active }) => active.data?.current?.type === "column" ? `Tomaste la columna ${board.stages.find(stage => stage.id === active.id)?.name}.` : `Levantaste la tarjeta de ${board.participations.find(item => item.id === active.id)?.candidate.full_name ?? "candidato"}.`,
        onDragOver: ({ over }) => over ? `Sobre ${board.stages.find(stage => stage.id === over.id)?.name ?? "la etapa"}.` : "Fuera de las etapas permitidas.",
        onDragEnd: ({ active, over }) => over ? active.data?.current?.type === "column" ? "Arrastre terminado. Revisa y confirma el nuevo orden de columnas." : "Arrastre terminado. Revisa y confirma el movimiento del candidato." : "Arrastre cancelado. No se guardaron cambios.",
        onDragCancel: () => "Movimiento cancelado. No cambió la etapa.",
      } }}>
    <PhoneTabs stages={everything} countOf={countOf} value={shownId} onChange={setChosen} />
    <ScrollArea role="region" aria-label="Columnas del pipeline" className="pf-board-scroll h-[min(70dvh,640px)] min-h-[448px] min-w-0 md:h-auto md:min-h-0 md:flex-1">
      <div data-pf-board-track="" className="flex h-full min-h-[448px] w-max items-stretch gap-3 px-0.5 pt-0.5 pb-6 max-md:w-full">
        {everything.map(stage => {
          const allItems = board.participations.filter(item => item.stage_id === stage.id);
          const here = visibleItems.filter(item => item.stage_id === stage.id), steps = stage.kind === "discarded" ? [] : stepsIn(board, stage.id), step = only[stage.id] ?? null, byStep = steps.length > 0 && here.length >= ENOUGH;
          const items = byStep && step !== null && here.some(item => (item.substate_id ?? NO_SUBSTATE) === step) ? here.filter(item => (item.substate_id ?? NO_SUBSTATE) === step) : here;
          const empty = !!folding?.fold && !allItems.length && !stage.count, off = columnId ? !canDropColumn(stage.id) : locked || !targets.some(target => target.id === stage.id);
          if (empty && !folding.open.has(stage.id) && columnId === null) return <Folded key={stage.id} stage={stage} dragging={!!active} disabled={off} onOpen={() => folding.turn(stage.id)} />;
          const countLabel = filtered || items.length < here.length ? `${items.length} de ${allItems.length}` : String(stage.count);
          return <Column key={stage.id} stage={stage} mine={items.filter(item => turnOf(item, board, latest?.get(item.id))).length} countLabel={countLabel} order={columnOrder} finished={board.lifecycle.process === "finished"} lifted={columnId === stage.id} insertion={overId === stage.id && canDropColumn(stage.id) ? (columnIndex(columnId!) < columnIndex(stage.id) ? "right" : "left") : null} dragging={!!active} disabled={off} shown={stage.id === shownId} onFold={empty ? () => folding.turn(stage.id) : undefined}
            steps={byStep ? <StepFilter name={stage.name} steps={steps} items={here} value={items.length < here.length ? step : null} onChange={value => setOnly(now => ({ ...now, [stage.id]: value }))} /> : undefined}>
            {items.length ? <ul className="flex flex-col gap-3">{items.map(item => <li key={item.id}>
              <CandidateCard item={item} board={board} onSubstate={onSubstate} targets={allowedMoveTargets(board, item)} disabled={locked || pending.has(item.id)}
                pending={pending.has(item.id)} notice={notices[item.id]} onMove={onMove} onDetail={onDetail} onDisposition={onDisposition} suppressClick={suppressClick} late={late} />
            </li>)}</ul> : filtered ? <Empty className="rounded-lg border p-6 text-muted-foreground">
              <EmptyHeader>
                <EmptyMedia><ListFilter aria-hidden="true" className="size-5" /></EmptyMedia>
                <EmptyTitle className="text-xs">Sin coincidencias</EmptyTitle>
                <EmptyDescription className="text-[11px]">Ningún candidato coincide con los filtros en esta etapa.</EmptyDescription>
              </EmptyHeader>
            </Empty> : <p className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border px-3 text-center text-[11px] text-muted-foreground">{stage.count > 0 ? "No pudimos leer los datos de quien está en esta etapa" : "Sin candidatos en esta etapa"}</p>}
          </Column>;
        })}
      </div><ScrollBar orientation="horizontal" />
    </ScrollArea>
    {/* Draggable board-card exception: the non-interactive overlay carries only the lifted identity. */}
    <DragOverlay dropAnimation={null} aria-hidden="true">{activeColumn && <div className={cn("stage-column flex min-h-[420px] w-[284px] flex-col rounded-xl p-2 opacity-95 shadow-xl", stageClass(activeColumn.kind))}><div className="stage-heading flex h-10 items-center gap-2 rounded-lg px-3"><GripVertical aria-hidden="true" className="size-4" /><span className="truncate text-[13px] font-semibold">{activeColumn.name}</span></div></div>}{active && <Card size="sm" className="rounded-xl"><CardHeader><CardTitle>{active.candidate.full_name}</CardTitle></CardHeader></Card>}</DragOverlay>
  </DndContext>;
}
