"use client";
import { useRef, useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { GripVertical, ListFilter, LockKeyhole } from "lucide-react";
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

type Props = {
  board: Board; pending: Set<string>; locked: boolean; notices: Record<string, Notice>; columnOrder?: BoardColumnOrder;
  onMove: (id: string, target: string) => void; onDetail: (id: string, tab?: string) => void;
  onDisposition: (id: string, kind: "discard" | "recover") => void;
  onSubstate?: (id: string, substateId: string | null) => void; visibleItems?: Participation[]; filtered?: boolean;
  /** Replacement entry points (S1/S3/S6); absent for an old backend, which sends none of the lifecycle keys. */
  late?: LateActions;
  /** Vacancy configuration for the columns: with no substates defined the card menu links here. */
  configHref?: string;
};
function Column({ stage, mine, countLabel = String(stage.count), disabled, dragging, children, order, lifted, insertion, finished }: { /** How many of these need the recruiter. */ mine: number; stage: Board["stages"][number] | Board["exit"]; disabled: boolean; dragging: boolean; children: React.ReactNode; finished: boolean; countLabel?: string; order?: BoardColumnOrder; lifted: boolean; insertion: "left" | "right" | null }) {
  const { setNodeRef } = useDroppable({ id: stage.id, disabled });
  // While choosing whom to send, a bar floats over the board: the last card must be able to scroll clear of it.
  const choosing = useSubmissions()?.selecting ?? false;
  const drag = useDraggable({ id: stage.id, disabled: !order || order.locked || stage.kind === "new" || stage.kind === "placement" || stage.kind === "discarded", data: { type: "column" }, attributes: { roleDescription: "Columna del pipeline" } });
  const candidateLabel = countLabel.includes(" de ") ? `${countLabel.split(" de ")[0]} de ${plural(Number(countLabel.split(" de ")[1]), "candidato", "candidatos")}` : plural(Number(countLabel), "candidato", "candidatos");
  return <section ref={node => { setNodeRef(node); drag.setNodeRef(node); }} role="region" aria-label={`${stage.name}: ${candidateLabel}`}  aria-describedby={dragging ? `drop-status-${stage.id}` : undefined}
    data-drop-disabled={disabled} data-pf-published-column="" className={cn("stage-column group/column relative flex min-h-[420px] w-[284px] shrink-0 snap-start flex-col rounded-xl p-2 transition-opacity motion-reduce:transition-none", stageClass(stage.kind), dragging && (disabled ? "opacity-35" : "outline outline-1 outline-dashed outline-primary"), lifted && "opacity-55", insertion && "before:absolute before:inset-y-0 before:w-1 before:rounded-full before:bg-primary", insertion === "left" && "before:-left-2", insertion === "right" && "before:-right-2")}>
    {insertion && <span className="sr-only">Insertar {insertion === "left" ? "antes" : "después"} de {stage.name}</span>}
    <div className="stage-heading mb-3 flex h-10 shrink-0 items-center gap-2 rounded-lg px-2"><span aria-hidden="true" className="stage-dot size-2 shrink-0 rounded-full" /><h3 className="min-w-0 truncate text-[13px] font-semibold" title={stage.name}>{stage.name}</h3><Badge variant="secondary" className="stage-count tabular-nums" aria-label={candidateLabel}>{countLabel}</Badge>
      {mine > 0 && <Hint text={mine === 1 ? "1 te toca a ti" : `${mine} te tocan a ti`}><Badge role="img" tabIndex={0} className="tabular-nums" aria-label={mine === 1 ? "1 te toca a ti" : `${mine} te tocan a ti`}>{mine}</Badge></Hint>}
      {order && <ColumnOrderControls stage={stage} order={order} drag={drag} finished={finished} />}
      {stage.kind === "discarded" && <Hint text="Se llega descartando, no moviendo"><span role="img" tabIndex={0} aria-label="Se llega descartando, no moviendo" className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"><LockKeyhole aria-hidden="true" className="size-3.5" /></span></Hint>}
    </div>
    {dragging && <p id={`drop-status-${stage.id}`} className="sr-only">{disabled ? "Destino no permitido para este movimiento." : "Suelta aquí para solicitar el movimiento."}</p>}
    <ScrollArea role="region" aria-label={`Candidatos en ${stage.name}`} className="pf-column-scroll min-h-0 flex-1">
      <div className={cn("p-0.5 pr-3", choosing && "pb-20")}>{children}</div>
    </ScrollArea>
  </section>;
}
export function BoardColumns({ board, pending, locked, notices, onMove, onDetail, onDisposition, onSubstate, visibleItems = board.participations, filtered = false, columnOrder, late, configHref }: Props) {
  const latest = useSubmissions()?.latest;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [columnId, setColumnId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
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
    <ScrollArea role="region" aria-label="Columnas del pipeline" className="pf-board-scroll h-[min(70dvh,640px)] min-h-[448px] min-w-0 md:h-auto md:min-h-0 md:flex-1">
      <div data-pf-board-track="" className="flex h-full min-h-[448px] w-max items-stretch gap-3 px-0.5 pt-0.5 pb-6">
        {[...board.stages, board.exit].map(stage => {
          const allItems = board.participations.filter(item => item.stage_id === stage.id);
          const items = visibleItems.filter(item => item.stage_id === stage.id);
          const countLabel = filtered ? `${items.length} de ${allItems.length}` : String(stage.count);
          return <Column key={stage.id} stage={stage} mine={items.filter(item => turnOf(item, board, latest?.get(item.id))).length} countLabel={countLabel} order={columnOrder} finished={board.lifecycle.process === "finished"} lifted={columnId === stage.id} insertion={overId === stage.id && canDropColumn(stage.id) ? (columnIndex(columnId!) < columnIndex(stage.id) ? "right" : "left") : null} dragging={!!active} disabled={columnId ? !canDropColumn(stage.id) : locked || !targets.some(target => target.id === stage.id)}>
            {items.length ? <ul className="flex flex-col gap-3">{items.map(item => <li key={item.id}>
              <CandidateCard item={item} board={board} configHref={configHref} onSubstate={onSubstate} targets={allowedMoveTargets(board, item)} disabled={locked || pending.has(item.id)}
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
