"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, BadgeCheck, Columns3, Info, Tags, UserPlus, UsersRound } from "lucide-react";
import { ActionStatus, ActionStatusSlot } from "@/components/feedback/action-status";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { ImpactDetails } from "@/features/employer-vacancies/stage-config/impact-details";
import { Spinner } from "@/components/ui/spinner";
import { Hint } from "./pipeline-presentation";
import { plural } from "@/features/employer-vacancies/plural";
import { ManualIntakeSheet } from "@/features/manual-intake/sheet";
import { loadParticipationAction } from "./actions";
import type { Board, Participation } from "./model";
import { isBackwardMove } from "./helpers";
import { BoardDelivery } from "./board-delivery";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { LifecycleActionsMenu } from "@/features/vacancy-lifecycle/ui/lifecycle-actions-menu";
import { ReplacementLinkBar } from "@/features/vacancy-lifecycle/ui/replacement-badges";
import { InVacancyTabRow } from "@/features/employer-vacancies/vacancy-frame-slot";
import { useReplacementSummary } from "./use-departure-credits";
import type { LateActions } from "./departure";
import { BoardColumns } from "./board-columns";
import { BoardCoverage, BoardError, BoardSkeleton } from "./board-states";
import { CandidateSheet } from "./candidate-sheet";
import { PlacementExitField } from "./placement-exit-field";
import { DispositionDialog } from "./disposition-dialog";
import { useMovementBoard } from "./use-movement-board";
import { BoardFilters } from "./board-filters";
import { activeFilterCount, applyFilters, type FilterSelection } from "./filters";
import { boardFilterDimensions } from "./board-filter-dimensions";
import { substateConfigHref } from "./substates";
import { matchesSearch, useBoardSearch } from "./board-search";
import { useCandidateParam } from "./board-candidate-param";
import { useLanguageCatalog } from "@/features/languages/use-language-catalog";
import { ChecklistProvider, useBoardChecklist } from "@/features/vacancy-checklist/board/state";
import { ChecklistComparison, ChecklistReminder, ChecklistRetry } from "@/features/vacancy-checklist/board/ui";
import { orderByFit } from "@/features/vacancy-checklist/board/fit";
import { InvitationsProvider } from "@/features/psychometrics/sheet/state";
import { SubmissionsProvider } from "@/features/client-submissions/state";
import { SendBar, SendToolbarButton } from "@/features/client-submissions/ui/board-pieces";
import { SendHost } from "@/features/client-submissions/ui/send-host";

/** A keyed session prevents reads/writes from a previous vacancy reaching this one. */
type Props = {
  vacancyId: string; vacancyTitle?: string; onLifecycleChange?: (lifecycle: Lifecycle) => void;
  /** Opens the start-replacement flow (S1/S2): from a card's «Iniciar reemplazo» with that hire's credit, or from «Acciones» without one. Absent ⇒ no entry point. */
  onStartReplacement?: (creditId?: string) => void;
  /** The authoritative board after every read and confirmed write: the screen owner derives what the start-replacement dialog needs (source stages, hires still placed). */
  onBoardChange?: (board: Board) => void;
  /** «Publicar» in «Acciones» (S5 publish later of a private replacement); absent ⇒ the item is not offered. */
  onPublish?: () => void;
};
export function MovementBoard(props: Props) {
  return <BoardSession key={props.vacancyId} {...props} />;
}
function BoardSession(props: Props) {
  const state = useMovementBoard(props.vacancyId);
  return <InvitationsProvider vacancyId={props.vacancyId} movementKey={state.board?.participations.map(item => `${item.id}:${item.stage_id}:${item.moved_at}`).join("|")}><ChecklistProvider vacancyId={props.vacancyId} readOnly={state.board?.lifecycle.process === "finished"}><SubmissionsProvider vacancyId={props.vacancyId}><BoardContent {...props} state={state} /></SubmissionsProvider></ChecklistProvider></InvitationsProvider>;
}
function BoardContent({ vacancyId, vacancyTitle, onLifecycleChange, onStartReplacement, onBoardChange, onPublish, state }: Props & { state: ReturnType<typeof useMovementBoard> }) {
  const checklist = useBoardChecklist()!;
  const [bestFit, setBestFit] = useState(false);
  const [sortNotice, setSortNotice] = useState("");
  const languages = useLanguageCatalog();
  const [filters, setFilters] = useState<FilterSelection>({});
  const [query, setQuery] = useBoardSearch();
  const [selected, setSelected] = useState<string | null>(null);
  const [sheetTab, setSheetTab] = useState<{ id: string; tab: string } | undefined>();
  const [intake, setIntake] = useState(false);
  const [externalItem, setExternalItem] = useState<Participation | null>(null);
  const { board, confirmation, pending, stale } = state;
  useEffect(() => { if (board) onLifecycleChange?.(board.lifecycle); }, [board?.lifecycle, onLifecycleChange]);
  useEffect(() => { if (board) onBoardChange?.(board); }, [board, onBoardChange]);
  const readOnly = board?.lifecycle.process === "finished";
  const { chain, creditOf, fallenOf, fallenKnown } = useReplacementSummary(vacancyId, board);
  const dimensions = board ? boardFilterDimensions(board, languages.data?.items, checklist.checklist?.criteria, checklist.marks) : [];
  const searching = query.trim().length > 0;
  const matchingItems = applyFilters(board?.participations ?? [], dimensions, filters).filter(item => matchesSearch(item.candidate.full_name, query));
  const visibleItems = bestFit && checklist.checklist?.criteria.length ? orderByFit(matchingItems, checklist.checklist.criteria, checklist.marks) : matchingItems;
  // Each new `?candidato=` value (on load or a client-side navigation) opens that sheet once the board is read, only for a candidate
  // visible under the current search and filters (discarded ones included); anything else opens nothing. A value already handled never reopens by itself.
  const [requested, clearRequested, section] = useCandidateParam();
  const linked = requested && visibleItems.some(item => item.id === requested) ? requested : null;
  const linkHandled = useRef<string | null>(null);
  useEffect(() => {
    if (!board || requested === linkHandled.current) return;
    linkHandled.current = requested;
    if (!linked) return;
    if (section) setSheetTab({ id: linked, tab: section });
    setSelected(linked);
  }, [board, requested, linked, section]);
  function changeOrder(value: string | null) {
    const nextBestFit = value === "fit";
    if (nextBestFit === bestFit) return;
    if (nextBestFit && checklist.checklist?.criteria.length) {
      const sorted = orderByFit(matchingItems, checklist.checklist.criteria, checklist.marks);
      // Global interleaving is invisible: compare only the order inside each column.
      const changed = [...new Set(visibleItems.map(item => item.stage_id))].some(stageId => {
        const before = visibleItems.filter(item => item.stage_id === stageId);
        const after = sorted.filter(item => item.stage_id === stageId);
        return before.some((item, index) => item.id !== after[index]?.id);
      });
      setSortNotice(changed ? "Ordenado por mejor ajuste" : "Ya estaban en orden de mejor ajuste");
    } else setSortNotice("Ordenado por llegada");
    setBestFit(nextBestFit);
  }
  const restoreFocus = useRef<string | null>(null);
  useEffect(() => {
    const id = restoreFocus.current;
    if (!id || pending.has(id) || stale || confirmation) return;
    // A moved card is remounted under its new column. Restore lost keyboard
    // focus, but never steal it from another control used during the request.
    if (document.activeElement === document.body) (document.getElementById(`candidate-move-${id}`) ?? document.getElementById("board-filters"))?.focus();
    restoreFocus.current = null;
  }, [pending, stale, confirmation]);
  function requestMove(id: string, target: string) {
    const focused = document.activeElement;
    if (!focused?.closest('[data-slot="sheet-content"]') && (focused?.id === `candidate-move-${id}` || focused?.id === `candidate-drag-${id}` || focused?.closest('[role="menu"]'))) restoreFocus.current = id;
    state.requestMove(id, target);
  }
  function setSubstate(id: string, value: string | null) {
    if (!document.activeElement?.closest('[data-slot="sheet-content"]')) restoreFocus.current = id;
    state.setSubstate(id, value);
  }
  const selectedItem = board?.participations.find(item => item.id === selected) ?? (externalItem?.id === selected ? externalItem : undefined);
  const from = board?.stages.find(stage => stage.id === confirmation?.item.stage_id)?.name ?? "Placement";
  const to = board?.stages.find(stage => stage.id === confirmation?.target)?.name ?? "la etapa seleccionada";
  const confirming = !!confirmation && state.pending.has(confirmation.item.id);
  const dispositionDialog = !readOnly && board && state.disposition && <DispositionDialog key={`${state.disposition.kind}-${state.disposition.item.id}`} disposition={state.disposition} board={board} pending={pending.has(state.disposition.item.id)} stale={stale} reading={state.reading} notice={state.notices[state.disposition.item.id]} onClose={state.closeDisposition} onConfirm={state.confirmDisposition} finalFocus={() => document.getElementById(`${selectedItem ? "candidate-disposition" : "candidate-move"}-${state.disposition!.item.id}`)} />;
  const placementDialog = !readOnly && confirmation && <ConfirmActionDialog icon={confirmation.placementExit ? BadgeCheck : ArrowRightLeft} open onOpenChange={open => { if (!open) state.closeConfirmation(); }}
    finalFocus={() => document.getElementById(`${selectedItem ? "candidate-sheet-move" : "candidate-move"}-${confirmation.item.id}`)}
    title={`¿Mover a ${confirmation.item.candidate.full_name} a ${to}?`}
    description={`Pasa de ${from} a ${to}. El cambio queda en su historial.${confirmation.placementExit ? " Las plazas cubiertas disminuyen en una y se conserva el historial de contratación." : ""}`}
    confirmLabel="Mover" pendingLabel="Moviendo…" pending={confirming} confirmDisabled={state.reading || stale || (confirmation.placementExit && !confirmation.exitReason)} onConfirm={state.confirmMove}>
    {confirmation.placementExit && <PlacementExitField value={confirmation.exitReason} onChange={state.chooseExitReason} disabled={confirming} />}
    {!stale && state.notices[confirmation.item.id]?.tone === "error" && <ActionStatus id="placement-exit-status" tone="error" text={state.notices[confirmation.item.id].text} />}
    {/* Sending a candidate back never reminds: the checklist only nudges forward moves. */}
    {board && !isBackwardMove(board, confirmation.item, confirmation.target) && <ChecklistReminder item={confirmation.item} target={confirmation.target} onReview={() => { const id = confirmation.item.id; state.closeConfirmation(); setSheetTab({ id, tab: "checklist" }); setSelected(id); }} />}
    {stale && <ActionStatus id="placement-check-status" tone="info" text={state.reading ? "Actualizando el tablero. Espera antes de confirmar." : "Cancela y usa Reintentar para actualizar el tablero antes de confirmar."} />}
  </ConfirmActionDialog>;
  const substate = state.substateConfirmation;
  const substateName = (id: string | null) => board?.substates.find(item => item.id === id)?.name ?? "Sin subestado";
  const substateDialog = !readOnly && substate && <ConfirmActionDialog icon={Tags} open onOpenChange={open => { if (!open) state.closeSubstateConfirmation(); }}
    finalFocus={() => document.getElementById(selectedItem ? `candidate-substate-${substate.item.id}` : `candidate-move-${substate.item.id}`)}
    title={`¿Cambiar el subestado de ${substate.item.candidate.full_name}?`} description={`Pasa de ${substateName(substate.item.substate_id)} a ${substateName(substate.value)}.`}
    confirmLabel="Cambiar subestado" pendingLabel="Cambiando subestado…" pending={pending.has(substate.item.id)} confirmDisabled={state.reading || stale} onConfirm={state.confirmSubstate} />;
  const column = state.columns.confirmation;
  // Late actions only wait for other pending work, never for the finished-board lock (S3).
  const lateLocked = stale || state.columns.busy || !!confirmation || !!substate || !!column || !!state.disposition || !!state.departure;
  const late: LateActions = { creditOf, fallenOf, fallenKnown, lateLocked, onLeave: state.requestDeparture, onStartReplacement,
    confirming: state.departure ? { id: state.departure.id, pending: pending.has(state.departure.id), confirm: state.confirmDeparture, cancel: state.closeDeparture } : null };
  const columnDialog = column && <ConfirmActionDialog icon={Columns3} open onOpenChange={open => { if (!open) state.columns.closeConfirmation(); }}
    finalFocus={() => document.getElementById(`column-menu-${column.key}`)}
    title={`¿Mover la columna ${column.name}?`} description="Ningún candidato cambia de columna. El nuevo orden aplica a los próximos movimientos."
    confirmLabel="Mover columna" pendingLabel="Moviendo columna…" pending={state.columns.busy} confirmDisabled={state.reading || stale} onConfirm={() => void state.columns.confirmMove()}>
    <p className="text-sm">Queda {column.position}.</p>
    <ImpactDetails preview={column.preview} baseline={column.next.baseline} />
  </ConfirmActionDialog>;
  // S9: «Agregar candidato» and «Acciones» end the one board toolbar (below), in the artboard's order: the primary action last.
  const canIntake = !!board && !readOnly && board.lifecycle.publication !== null;
  const canAct = !!board && (board.lifecycle.allowed_actions.some(action => action !== "publish" || !!onPublish) || (!!onStartReplacement && (board.lifecycle.can_start_replacement || readOnly)));
  const boardActions = board && (canIntake || canAct) ? <>
    {canAct && <LifecycleActionsMenu coverage={board.coverage} draftId={vacancyId} title={vacancyTitle ?? "la vacante"} onChanged={state.updateLifecycle} onPublish={onPublish} onStartReplacement={onStartReplacement && (() => onStartReplacement())} />}
    {canIntake && <Button id="manual-intake-open" type="button" className="min-h-10" disabled={stale || state.reading || pending.size > 0 || state.columns.busy} onClick={() => setIntake(true)}><UserPlus aria-hidden="true" data-icon="inline-start" />Agregar candidato</Button>}
  </> : undefined;
  // The column-order result line; with nothing to say no slot (and no min-height) is rendered, so it cannot wrap onto a row of its own on phones.
  const columnLine = state.columns.busy ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner aria-hidden="true" />{state.columns.pending === "preview" ? "Revisando el impacto…" : "Guardando y actualizando columnas…"}</p>
    : state.columns.notice ? <ActionStatus id="column-order-status" tone={state.columns.notice.tone} text={state.columns.notice.text} action={state.columns.notice.link && <Link className="inline-flex min-h-10 items-center underline" href={state.columns.notice.link.href}>{state.columns.notice.link.title}</Link>} />
      : state.columns.unavailable ? <p className="text-sm text-muted-foreground">No pudimos cargar el orden de columnas.</p> : null;
  return <section aria-label="Tablero de candidatos" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3" aria-busy={state.reading}>
    {/* The vacancy frame owns identity, dates and the tabs; the replacement link is one line beside them (inline when the board stands alone). */}
    {board && <InVacancyTabRow><ReplacementLinkBar lifecycle={board.lifecycle} selfId={vacancyId} chain={chain} /></InVacancyTabRow>}
    {readOnly && <ActionStatus id="board-process-finished" tone="info" text={`El proceso de esta vacante finalizó. El tablero está en solo lectura${board.lifecycle.allowed_actions.includes("reopen") ? "; reábrela para volver a editarlo." : "."}`} />}
    {!board && state.reading && !state.failure && <BoardSkeleton columnCount={state.columns.editor ? state.columns.editor.stages.length + 1 : undefined} />}
    {state.failure && <BoardError failure={state.failure} reading={state.reading} notice={state.readNotice} retry={() => void state.retry()} />}
    {!state.failure && state.readNotice && <ActionStatusSlot><ActionStatus id="board-read-status" tone={state.readNotice.tone} text={state.readNotice.text} /></ActionStatusSlot>}
    {state.stale && state.reading && !state.columns.busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner aria-hidden="true" />Comprobando el estado del tablero…</p>}
    {board && <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {/* One quiet progress line: the candidate count, coverage and delivery (their accessible text and data are unchanged). */}
        <div role="group" aria-label="Progreso de la vacante" className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4">
          <p className="flex shrink-0 items-center gap-2 max-sm:col-span-full"><UsersRound aria-hidden="true" className="size-4" /><span><strong className="font-medium text-foreground tabular-nums">{board.participations.length}</strong> {plural(board.participations.length, "candidato", "candidatos").split(" ")[1]} en el pipeline</span></p>
          <BoardCoverage coverage={board.coverage} />
          <BoardDelivery delivery={board.delivery} status={state.deliveryStatus} finished={readOnly} />
        </div>
        {(columnLine || state.columns.unavailable) && <div data-pf-column-status="" className="ml-auto flex min-w-0 flex-wrap items-center gap-3">{columnLine && <ActionStatusSlot>{columnLine}</ActionStatusSlot>}{state.columns.unavailable && <Button type="button" variant="outline" className="min-h-10" disabled={state.columns.busy} onClick={() => void state.columns.refresh()}>Actualizar columnas</Button>}</div>}
      </div>
      <BoardFilters items={board.participations} dimensions={dimensions} selection={filters} onChange={setFilters} search={{ value: query, onChange: setQuery }} resultCount={visibleItems.length} actions={boardActions} toolbar={<><ChecklistRetry />{checklist.checklist?.criteria.length ? <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select items={[{ value: "arrival", label: "Llegada" }, { value: "fit", label: "Mejor ajuste (checklist)" }]} value={bestFit ? "fit" : "arrival"} onValueChange={changeOrder}>
          <SelectTrigger aria-label="Orden" className="min-h-10"><span>Orden: </span><SelectValue /></SelectTrigger>
          <SelectContent alignItemWithTrigger={false}><SelectGroup><SelectItem value="arrival">Llegada</SelectItem><SelectItem value="fit">Mejor ajuste (checklist)</SelectItem></SelectGroup></SelectContent>
        </Select>
        <Hint text="Ordena cada columna por los criterios de la checklist: obligatorios cumplidos, luego deseables. No mueve ni descarta candidatos."><Button type="button" variant="ghost" size="icon" className="size-10" aria-label="Cómo se ordenan los candidatos"><Info aria-hidden="true" /></Button></Hint>
      </div> : null}<ChecklistComparison vacancyId={vacancyId} />{!readOnly && <SendToolbarButton disabled={stale || state.reading} />}</>} />
      <p role="status" aria-label="Orden de candidatos" aria-live="polite" aria-atomic="true" className="sr-only">{sortNotice}</p>
      {searching && !visibleItems.length && <div role="status" aria-label="Sin coincidencias" className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
        <p><strong className="font-medium text-foreground">Sin coincidencias.</strong> Ningún candidato coincide con «{query.trim()}»{activeFilterCount(filters) > 0 ? " y los filtros activos" : ""}.</p>
        <Button type="button" variant="outline" className="min-h-10" onClick={() => setQuery("")}>Limpiar búsqueda</Button>
      </div>}
      <BoardColumns configHref={substateConfigHref(vacancyId)} visibleItems={visibleItems} filtered={activeFilterCount(filters) > 0 || searching} onSubstate={setSubstate} columnOrder={state.columns} board={board} pending={state.pending} locked={readOnly || state.stale || state.columns.busy || !!confirmation || !!substate || !!column || !!state.disposition || !!state.departure} notices={state.notices} onMove={requestMove} onDetail={(id, tab) => { setSheetTab(tab ? { id, tab } : undefined); setSelected(id); }} onDisposition={state.requestDisposition} late={late} />
      {Object.entries(state.notices).filter(([id]) => !visibleItems.some(item => item.id === id)).map(([id, notice]) => <ActionStatusSlot key={id}><ActionStatus id={`move-status-${id}`} tone={notice.tone} text={notice.text} /></ActionStatusSlot>)}
      {selectedItem && <CandidateSheet vacancyId={vacancyId} vacancyTitle={vacancyTitle} item={selectedItem} board={board} tabRequest={sheetTab?.id === selectedItem.id ? sheetTab : undefined} onClose={() => { setSelected(null); setSheetTab(undefined); clearRequested(); }} onSubstate={setSubstate} onMove={requestMove} onDisposition={state.requestDisposition} locked={readOnly || stale || state.columns.busy || !!column || pending.has(selectedItem.id) || !!confirmation || !!substate || !!state.disposition || !!state.departure} notice={state.notices[selectedItem.id]}>{dispositionDialog}{placementDialog}{substateDialog}</CandidateSheet>}
      {intake && <ManualIntakeSheet vacancyId={vacancyId} stages={board.stages} disabled={readOnly || stale} onClose={() => setIntake(false)} onSuccess={value => { state.addCandidate(value); setFilters({}); setQuery(""); }} onViewExisting={async id => {
        const known = board.participations.find(item => item.id === id);
        if (known) { setSelected(id); setIntake(false); return; }
        const result = await loadParticipationAction(vacancyId, id);
        if (result.ok) { setExternalItem(result.data); setSelected(id); setIntake(false); }
      }} />}
      {!readOnly && <><SendBar /><SendHost vacancyId={vacancyId} title={vacancyTitle ?? "la vacante"} board={board} onMoved={() => void state.reload()} /></>}
      {!selectedItem && dispositionDialog}
    </>}
    {!selectedItem && placementDialog}
    {!selectedItem && substateDialog}
    {!readOnly && columnDialog}
  </section>;
}
