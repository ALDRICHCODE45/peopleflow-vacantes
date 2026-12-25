"use client";
import { useRef, useState, type RefObject } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { CalendarDays, Clock3, FileText, FileType2, GripVertical, History, ListFilter, LockKeyhole, UserPlus } from "lucide-react";
import { cn } from "cn";
import { plural } from "@/features/employer-vacancies/plural";
import { ActionStatus } from "@/components/feedback/action-status";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { allowedMoveTargets, isBackwardMove } from "./helpers";
import { discardGroupLabel, discardReasonLabel } from "./discard-text";
import type { Board, Participation } from "./model";
import type { Notice } from "./board-feedback";
import { MovementDate } from "./board-states";
import { CandidateMenu } from "./candidate-menu";
import { DepartureConfirm } from "./departure-confirm";
import { departureOffer, isActiveHire, leftPlacement, type LateActions } from "./departure";
import { isReplacementAware } from "@/features/vacancy-lifecycle/replacement-state";
import { isInProcess, substateName } from "./substates";
import { candidateHint, filePresentation, Hint, initials, stageClass } from "./pipeline-presentation";
import { canMoveTo } from "@/features/jobs/drafts/pipeline/editor-model";
import type { BoardColumnOrder } from "./use-board-column-order";
import { ColumnOrderControls } from "./column-order-controls";
import { ChecklistFit, ChecklistSelection } from "@/features/vacancy-checklist/board/ui";
import { PsychometricCardStatus } from "@/features/psychometrics/card/status";
import { ClientStatus, SendSelection } from "@/features/client-submissions/ui/board-pieces";
import { useSubmissions } from "@/features/client-submissions/state";
import { cannotSend } from "@/features/client-submissions/compose";

type Props = {
  board: Board; pending: Set<string>; locked: boolean; notices: Record<string, Notice>; columnOrder?: BoardColumnOrder;
  onMove: (id: string, target: string) => void; onDetail: (id: string) => void;
  onDisposition: (id: string, kind: "discard" | "recover") => void;
  onSubstate?: (id: string, substateId: string | null) => void; visibleItems?: Participation[]; filtered?: boolean;
  /** Replacement entry points (S1/S3/S6); absent for an old backend, which sends none of the lifecycle keys. */
  late?: LateActions;
  /** Vacancy configuration for the columns: with no substates defined the card menu links here. */
  configHref?: string;
};
// Draggable board-card exception (§14.3): compact handle/menu anatomy owns its spacing.
function CandidateCard({ item, targets, disabled, pending, notice, onMove, onDetail, onDisposition, onSubstate, board, suppressClick, late, configHref }: {
  item: Participation; targets: Board["stages"]; disabled: boolean; pending: boolean; notice?: Notice; late?: LateActions;
  onMove: Props["onMove"]; onDetail: Props["onDetail"]; onDisposition: Props["onDisposition"]; onSubstate: Props["onSubstate"]; board: Board; suppressClick: RefObject<boolean>; configHref?: string;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: item.id, disabled: disabled || !!item.discard, attributes: { roleDescription: "Tarjeta de candidato" },
  });
  const submissions = useSubmissions();
  const error = notice && notice.tone !== "success" ? notice : undefined;
  const statusId = error ? `move-status-${item.id}` : undefined;
  const FileIcon = filePresentation(item.cv.name) === "pdf" ? FileText : FileType2;
  // Replacement entry points: a hire in Placement can be marked «No se sostuvo» (even on a finished board);
  // a card that left Placement with an unsustained credit carries the badge and the «Iniciar reemplazo» item.
  const aware = !!late && isReplacementAware(board.lifecycle);
  const finished = board.lifecycle.process === "finished";
  const leave = aware && isActiveHire(board, item) ? () => late.onLeave(item.id) : undefined;
  const departed = aware && leftPlacement(board, item);
  const credit = departed ? late.creditOf(item) : undefined;
  // A fallen credit the backend lists (R4b) keeps the badge while a replacement is active or already took it.
  const fallen = departed ? late.fallenOf?.(item) : undefined;
  // The credit's own `left_at` says when they left; the discard date covers a credit that comes without it.
  const unsustained = !!credit || !!fallen;
  const offer = departed && late?.onStartReplacement ? departureOffer(board.lifecycle, { credit, fallen, fallenKnown: late.fallenKnown }) : ({ kind: "none" } as const);
  const start = offer.kind === "none" ? undefined : { offer, onStart: () => late?.onStartReplacement?.(credit?.id) };
  // A finished board keeps an enabled menu only for these late actions (and then lists nothing else), while no other work is pending.
  const lateOnly = finished && !!(leave || start);
  const menuDisabled = lateOnly ? !!late?.lateLocked || pending : disabled;
  const confirming = late?.confirming?.id === item.id ? late.confirming : null;
  // Frozen at application (T13). With a title the name keeps one line, so both still fit the 40 px name button.
  const professionalTitle = item.profile.professional_title || null;
  const titleId = professionalTitle ? `candidate-title-${item.id}` : undefined;
  return <Card ref={setNodeRef} id={`candidate-card-${item.id}`} tabIndex={-1} size="sm" aria-busy={pending} className={cn("pf-candidate-card group/candidate cursor-pointer rounded-xl gap-3 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", (isDragging || pending) && "opacity-55", unsustained && "bg-status-review/5 [--muted-foreground:color-mix(in_oklab,var(--foreground)_80%,var(--card))]", submissions?.selecting && submissions.selection.includes(item.id) && "outline-2 outline-primary outline-solid")}
    onClick={event => {
      if (suppressClick.current || (event.target as HTMLElement).closest("button,a,[role='menu'],[role='checkbox'],[data-slot='popover-content']")) return;
      if (submissions?.selecting) { if (cannotSend(item, board, submissions.latest.get(item.id)) === null) submissions.toggle(item.id); return; }
      onDetail(item.id);
    }}>
    <CardHeader className="items-center gap-2 px-0">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar className="size-8 shrink-0"><AvatarFallback className="bg-secondary text-xs font-medium text-muted-foreground">{initials(item.candidate.full_name)}</AvatarFallback></Avatar>
        <CardTitle className="min-w-0 text-sm font-medium"><Hint text={candidateHint(item.candidate.full_name, professionalTitle)}><Button type="button" variant="ghost" className="h-auto min-h-10 w-full justify-start whitespace-normal p-0 text-left text-sm font-medium hover:bg-transparent"
          id={`candidate-detail-${item.id}`} aria-label={`Ver detalle de ${item.candidate.full_name}`} aria-describedby={titleId} onClick={() => onDetail(item.id)}><span className="flex min-w-0 flex-col"><span className={cn("break-words leading-5", professionalTitle ? "line-clamp-1" : "line-clamp-2")}>{item.candidate.full_name}</span>
            {professionalTitle && <span id={titleId} data-candidate-title title={professionalTitle} className="truncate text-xs font-normal leading-4 text-muted-foreground">{professionalTitle}</span>}</span></Button></Hint></CardTitle>
      </div>
      <CardAction className="row-span-1 flex items-center gap-2 self-center"><ChecklistSelection item={item} /><SendSelection item={item} board={board} /><span className="relative flex"><CandidateMenu item={item} board={board} targets={targets} isBackward={stage => isBackwardMove(board, item, stage)} disabled={menuDisabled} pending={pending} describedBy={statusId} onMove={onMove} onDetail={onDetail} onDisposition={onDisposition} onSubstate={isInProcess(board, item) ? onSubstate : undefined} substates={board.substates} configHref={configHref} finished={lateOnly} leave={leave} start={start} />
        {confirming && <DepartureConfirm item={item} board={board} pending={confirming.pending} onConfirm={confirming.confirm} onCancel={confirming.cancel} />}</span></CardAction>
    </CardHeader>
    <CardContent className="flex flex-col gap-1.5 px-0 text-xs text-muted-foreground">
      {typeof item.carried_from_participation_id === "string" && <Hint text="Retomado de un proceso anterior"><Badge variant="neutral" className="w-fit"><History aria-hidden="true" />Retomado</Badge></Hint>}
      <ChecklistFit item={item} />
      <PsychometricCardStatus participationId={item.id} />
      <ClientStatus item={item} board={board} />
      {isInProcess(board, item) && item.substate_id !== null && <Badge variant="secondary" className="max-w-full" title={substateName(board, item.substate_id)}><span className="truncate">{substateName(board, item.substate_id)}</span></Badge>}
      {/* The origin shares the date line instead of an extra pill: «Ingreso manual · 21 oct» / «Postuló 17 oct». */}
      <p className="flex items-center gap-2">{item.source === "manual" ? <UserPlus aria-hidden="true" className="size-3.5 shrink-0" /> : <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />}<span>{item.source === "manual" ? <><span>Ingreso manual</span> · </> : "Postuló "}<MovementDate value={item.applied_at} compact /></span></p>
      <p className="flex items-center gap-2"><Clock3 aria-hidden="true" className="size-3.5 shrink-0" /><span>En la etapa desde <MovementDate value={item.moved_at} compact /></span></p>
    </CardContent>
    <Separator />
    <CardFooter className="min-h-6 gap-2 px-0">
      {item.discard ? unsustained ? <div className="flex min-w-0 flex-col items-start gap-2"><Badge variant="review" dot>No se sostuvo</Badge><p className="text-xs text-muted-foreground">se fue el <MovementDate value={credit?.leftAt ?? fallen?.leftAt ?? item.discard.discarded_at} compact /></p></div> : <div className="flex min-w-0 flex-col items-start gap-2"><Badge variant="danger" className="h-auto whitespace-normal">{discardReasonLabel(item.discard.reason)}</Badge><p className="text-xs text-muted-foreground">{discardGroupLabel(item.discard.reason)}</p></div> : <>
        <Hint text={item.cv.name}><span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"><FileIcon aria-hidden="true" className="size-3.5 shrink-0" /><span className="truncate">{item.cv.name}</span></span></Hint>
        {board.lifecycle.process !== "finished" && <Button type="button" variant="ghost" size="icon" className="-my-2 ml-auto size-10 shrink-0 cursor-grab touch-none text-muted-foreground opacity-100 active:cursor-grabbing sm:opacity-0 sm:group-hover/candidate:opacity-100 sm:group-focus-within/candidate:opacity-100 focus-visible:opacity-100"
          ref={setActivatorNodeRef} {...attributes} {...listeners} disabled={disabled} id={`candidate-drag-${item.id}`} aria-label={`Arrastrar ${item.candidate.full_name}`} aria-describedby={statusId}><GripVertical aria-hidden="true" /></Button>}
      </>}
    </CardFooter>
    {error && <div className="pf-card-error"><ActionStatus id={`move-status-${item.id}`} tone={error.tone} text={error.text} /></div>}
  </Card>;
}
function Column({ stage, countLabel = String(stage.count), disabled, dragging, children, order, lifted, insertion, finished }:  { stage: Board["stages"][number] | Board["exit"]; disabled: boolean; dragging: boolean; children: React.ReactNode; finished: boolean; countLabel?: string; order?: BoardColumnOrder; lifted: boolean; insertion: "left" | "right" | null }) {
  const { setNodeRef } = useDroppable({ id: stage.id, disabled });
  // While choosing whom to send, a bar floats over the board: the last card must be able to scroll clear of it.
  const choosing = useSubmissions()?.selecting ?? false;
  const drag = useDraggable({ id: stage.id, disabled: !order || order.locked || stage.kind === "new" || stage.kind === "placement" || stage.kind === "discarded", data: { type: "column" }, attributes: { roleDescription: "Columna del pipeline" } });
  const candidateLabel = countLabel.includes(" de ") ? `${countLabel.split(" de ")[0]} de ${plural(Number(countLabel.split(" de ")[1]), "candidato", "candidatos")}` : plural(Number(countLabel), "candidato", "candidatos");
  return <section ref={node => { setNodeRef(node); drag.setNodeRef(node); }} role="region" aria-label={`${stage.name}: ${candidateLabel}`}  aria-describedby={dragging ? `drop-status-${stage.id}` : undefined}
    data-drop-disabled={disabled} data-pf-published-column="" className={cn("stage-column group/column relative flex min-h-[420px] w-[284px] shrink-0 snap-start flex-col rounded-xl p-2 transition-opacity motion-reduce:transition-none", stageClass(stage.kind), dragging && (disabled ? "opacity-35" : "outline outline-1 outline-dashed outline-primary"), lifted && "opacity-55", insertion && "before:absolute before:inset-y-0 before:w-1 before:rounded-full before:bg-primary", insertion === "left" && "before:-left-2", insertion === "right" && "before:-right-2")}>
    {insertion && <span className="sr-only">Insertar {insertion === "left" ? "antes" : "después"} de {stage.name}</span>}
    <div className="stage-heading mb-3 flex h-10 shrink-0 items-center gap-2 rounded-lg px-2"><span aria-hidden="true" className="stage-dot size-2 shrink-0 rounded-full" /><h3 className="min-w-0 truncate text-[13px] font-semibold" title={stage.name}>{stage.name}</h3><Badge variant="secondary" className="stage-count tabular-nums" aria-label={candidateLabel}>{countLabel}</Badge>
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
          return <Column key={stage.id} stage={stage} countLabel={countLabel} order={columnOrder} finished={board.lifecycle.process === "finished"} lifted={columnId === stage.id} insertion={overId === stage.id && canDropColumn(stage.id) ? (columnIndex(columnId!) < columnIndex(stage.id) ? "right" : "left") : null} dragging={!!active} disabled={columnId ? !canDropColumn(stage.id) : locked || !targets.some(target => target.id === stage.id)}>
            {items.length ? <ul className="flex flex-col gap-3">{items.map(item => <li key={item.id}>
              <CandidateCard item={item} board={board} configHref={configHref} onSubstate={onSubstate} targets={allowedMoveTargets(board, item)} disabled={locked || pending.has(item.id)}
                pending={pending.has(item.id)} notice={notices[item.id]} onMove={onMove} onDetail={onDetail} onDisposition={onDisposition} suppressClick={suppressClick} late={late} />
            </li>)}</ul> : filtered ? <Empty className="rounded-lg border p-6 text-muted-foreground">
              <EmptyHeader>
                <EmptyMedia><ListFilter aria-hidden="true" className="size-5" /></EmptyMedia>
                <EmptyTitle className="text-xs">Sin coincidencias</EmptyTitle>
                <EmptyDescription className="text-[11px]">Ningún candidato coincide con los filtros en esta etapa.</EmptyDescription>
              </EmptyHeader>
            </Empty> : <p className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border text-[11px] text-muted-foreground">Sin candidatos en esta etapa</p>}
          </Column>;
        })}
      </div><ScrollBar orientation="horizontal" />
    </ScrollArea>
    {/* Draggable board-card exception: the non-interactive overlay carries only the lifted identity. */}
    <DragOverlay dropAnimation={null} aria-hidden="true">{activeColumn && <div className={cn("stage-column flex min-h-[420px] w-[284px] flex-col rounded-xl p-2 opacity-95 shadow-xl", stageClass(activeColumn.kind))}><div className="stage-heading flex h-10 items-center gap-2 rounded-lg px-3"><GripVertical aria-hidden="true" className="size-4" /><span className="truncate text-[13px] font-semibold">{activeColumn.name}</span></div></div>}{active && <Card size="sm" className="rounded-xl"><CardHeader><CardTitle>{active.candidate.full_name}</CardTitle></CardHeader></Card>}</DragOverlay>
  </DndContext>;
}
