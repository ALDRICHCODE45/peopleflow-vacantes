"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { ConfigReadOnlyNotice, useConfigLifecycle } from "../vacancy-config/lifecycle";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { SheetActions } from "@/components/feedback/sheet-actions";
import { notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemGroup, ItemSeparator, ItemTitle } from "@/components/ui/item";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { STAGE_KIND_LABELS, normalizeStageName } from "@/features/jobs/drafts/pipeline/editor-model";
import { loadDraftSubstatesAction, saveDraftSubstatesAction, type DraftSubstatesActionResult } from "@/features/jobs/drafts/pipeline/substates-actions";
import {
  add, adoptSaved, availableSuggestions, canAdd, fromCatalog, isDirty, move, moveTo, reconcileUncertainSave, remove, rename, markSubstatesInUse, toPutBody, validate,
  type SubstatesCatalog, type SubstatesEditorState,
} from "@/features/jobs/drafts/pipeline/substates-model";
import { conflictNotice, invalidNotice, recoveryLabels, savedNotice, substatesFailureNotice, type PipelineNotice } from "./feedback";
import { SubstateRow } from "./row";
import { CustomSubstateInput, customProblem } from "./custom-input";
import { SubstatesReorder } from "./reorder";

type Props = {
  lifecycle?: Lifecycle;
  onLifecycleChange?: (lifecycle: Lifecycle) => void;
  draftId: string;
  inProcessName: string;
  catalog: SubstatesCatalog;
  etag: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Confirmed server state only. Never modifies the columns editing session. */
  onSaved: (catalog: SubstatesCatalog, etag: string) => void;
};
type Session = { editor: SubstatesEditorState; etag: string };
const noResponse = () => ({ ok: false, reason: "no_response", reference: {} } as const);

/** Each opening starts a fresh copy of the saved catalog, not the previous unsaved session. */
export function SubstatesSheet({ open, ...props }: Props) {
  return open ? <SubstatesSheetSession {...props} /> : null;
}

function SubstatesSheetSession({ draftId, inProcessName, catalog, etag, onOpenChange, onSaved, lifecycle, onLifecycleChange }: Omit<Props, "open">) {
  const { readOnly, updateLifecycle } = useConfigLifecycle(lifecycle);
  const [session, setSession] = useState<Session>(() => ({ editor: fromCatalog(catalog), etag }));
  const current = useRef(session);
  const [operation, setPending] = useState<"save" | "reload" | "check" | null>(null);
  const pending = readOnly ? "readonly" : operation;
  const busy = useRef(false);
  const dragging = useRef(false);
  const mounted = useRef(true);
  const [notice, setNotice] = useState<PipelineNotice | null>(null);
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [attempted, setAttempted] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const focusOnMount = useRef<string | null>(null);
  const statusLink = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const state = session.editor;
  const [written, setWritten] = useState({ name: "", attempted: false });
  const dirty = isDirty(state) || written.name.trim() !== "";
  const errors = validate(state).errors;
  function replace(editor: SubstatesEditorState, nextEtag = current.current.etag) {
    const next = { editor, etag: nextEtag }; current.current = next; setSession(next);
  }
  function edit(editor: SubstatesEditorState) { if (!readOnly && !busy.current) replace(editor); }
  function requestClose() {
    if (busy.current) return;
    if (!readOnly && dirty) setConfirmingDiscard(true);
    else onOpenChange(false);
  }
  function report(next: PipelineNotice, reference?: { status?: number; code?: string }) {
    setNotice(next);
    const action = next.recovery ? { title: recoveryLabels[next.recovery], onClick: () => { void recover(next.recovery!); } }
      : next.link ? { title: next.link.title, onClick: () => { statusLink.current?.click(); } } : undefined;
    notifyActionResult({ key: "substates-save", type: next.tone, title: next.title, description: next.description,
      ...(next.tone === "error" ? { reference: { ...reference, at: new Date().toISOString() } } : {}), action });
  }
  function adopt(response: Extract<DraftSubstatesActionResult, { ok: true }>, attemptedState: SubstatesEditorState) {
    replace(adoptSaved(attemptedState, response.catalog), response.etag); setTouched(new Set()); setAttempted(false);
    onSaved(response.catalog, response.etag);
  }
  async function persist() {
    if (readOnly || busy.current) return;
    const snapshot = current.current; busy.current = true; setPending("save"); setNotice(null);
    const result = await saveDraftSubstatesAction({ draftId, ifMatch: snapshot.etag, body: toPutBody(snapshot.editor) }).catch(noResponse);
    if (!mounted.current) return;
    if (result.ok) {
      adopt(result, snapshot.editor);
      report(result.catalog.version === snapshot.editor.baseline.version ? { tone: "info", title: "No había cambios que guardar", text: "Guardado" } : savedNotice);
      onOpenChange(false);
    } else if (result.reason === "process_finished") {
      updateLifecycle(result.lifecycle); onLifecycleChange?.(result.lifecycle); setNotice(null);
    } else if (result.reason === "substate_in_use") {
      replace(markSubstatesInUse(snapshot.editor, result.details));
      report({ tone: "error", title: "Hay subestados con candidatos", text: "No se guardó: reasigna los candidatos de los subestados marcados.", description: "Tus cambios siguen aquí. Los subestados marcados tienen candidatos asignados; reasígnalos antes de quitarlos." }, result.reference);
    } else report(substatesFailureNotice(result.reason), result.reference);
    busy.current = false; setPending(null);
  }
  function requestSave() {
    if (readOnly || busy.current || !dirty) return;
    if (written.name.trim() && !addWritten()) return;
    setAttempted(true);
    const validation = validate(current.current.editor);
    if (!validation.ok) {
      report(invalidNotice);
      const first = current.current.editor.entries.find(entry => validation.errors[entry.key]);
      if (first) inputs.current.get(first.key)?.focus();
      return;
    }
    void persist();
  }
  async function recover(mode: "reload" | "check") {
    if (readOnly || busy.current || !mounted.current) return;
    busy.current = true; setPending(mode);
    const snapshot = current.current;
    const result = await loadDraftSubstatesAction(draftId).catch(noResponse);
    if (!mounted.current) return;
    if (!result.ok) {
      report({ ...substatesFailureNotice(result.reason), description: "No pudimos cargar la versión guardada. Tus cambios siguen aquí. Puedes volver a comprobarla; no se enviará otro guardado.", text: "No se pudo cargar · tus cambios siguen aquí", recovery: mode }, result.reference);
    } else if (mode === "reload") {
      replace(fromCatalog(result.catalog), result.etag); setTouched(new Set()); setAttempted(false);
      onSaved(result.catalog, result.etag);
      report({ tone: "info", title: "Versión actual cargada", text: "Versión actual cargada", description: "El editor muestra los subestados guardados actualmente." });
    } else {
      const outcome = reconcileUncertainSave(snapshot.editor, result.catalog);
      if (outcome === "saved") { adopt(result, snapshot.editor); report(savedNotice); onOpenChange(false); }
      else if (outcome === "not_saved") {
        replace(snapshot.editor, result.etag);
        report({ tone: "info", title: "No se guardaron los subestados", text: "No se guardó. Puedes guardar de nuevo; es seguro.", description: "Tus cambios siguen aquí. Puedes guardar de nuevo; es seguro." });
      } else report(conflictNotice);
    }
    busy.current = false; setPending(null);
  }
  function addWritten(): boolean {
    if (readOnly || busy.current) return false;
    if (customProblem(current.current.editor, written.name)) { setWritten(old => ({ ...old, attempted: true })); document.getElementById("custom-substate")?.focus(); return false; }
    addEntry(written.name); setWritten({ name: "", attempted: false });
    return true;
  }
  function addEntry(name = "") {
    if (readOnly || busy.current) return;
    const next = add(current.current.editor, name);
    const added = next.entries.find(entry => !current.current.editor.entries.some(previous => previous.key === entry.key));
    replace(next);
    if (added) focusOnMount.current = added.key;
  }
  const suggestions = availableSuggestions(state);
  const recovery = notice?.recovery;
  const statusAction = recovery ? <Button type="button" variant="outline" className="min-h-10" disabled={pending !== null} onClick={() => void recover(recovery)}>
    {pending === recovery && <Spinner aria-hidden="true" data-icon="inline-start" />}{recoveryLabels[recovery]}
  </Button> : notice?.link ? <Button nativeButton={false} role="link" variant="outline" className="min-h-10" render={<Link ref={statusLink} href={notice.link.href} target="_blank" rel="noopener noreferrer" />}>{notice.link.title}</Button> : undefined;
  return <Sheet open onOpenChange={(open, details) => {
    if (open) return;
    // Escape belongs to the active drag, not the surrounding editing session.
    if (details.reason === "escape-key" && (dragging.current || details.event.defaultPrevented)) {
      details.cancel(); details.allowPropagation(); return;
    }
    if (busy.current) { details.cancel(); return; }
    requestClose();
  }}>
    {/* Same-specificity primitive widths otherwise win by stylesheet order. Geometry only. */}
    <SheetContent side="right" showCloseButton={false} className="data-[side=right]:w-full! data-[side=right]:sm:max-w-lg! overflow-hidden"
      onKeyDown={event => {
        // Base UI stops composite keys at its popup; dnd-kit's sensor listens on document.
        if (dragging.current && (event.key === "ArrowUp" || event.key === "ArrowDown")) event.preventBaseUIHandler();
      }}>
      <SheetHeader className="border-b pr-16">
        <Badge variant="secondary" className="mb-3 self-start">{normalizeStageName(inProcessName) || STAGE_KIND_LABELS.in_process}</Badge>
        <SheetTitle>Configurar subestados</SheetTitle>
        <SheetDescription>Identifica en qué punto está cada candidato. Son etiquetas flexibles, no pasos obligatorios.</SheetDescription>
        <p className="text-sm tabular-nums text-muted-foreground">{state.entries.length} de {state.limits.maxSubstates} subestados</p>
      </SheetHeader>
      <SheetClose disabled={operation !== null} render={<Button type="button" variant="ghost" size="icon" className="absolute right-4 top-4 size-10" aria-label="Cerrar subestados" />}><X aria-hidden="true" /></SheetClose>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6">
        {readOnly && <ConfigReadOnlyNotice />}
        {suggestions.length > 0 && <section aria-labelledby="substates-suggestions-heading" className="flex flex-col gap-2">
          <h3 id="substates-suggestions-heading" className="font-heading text-sm font-medium">Empieza con una sugerencia</h3>
          <p className="text-sm text-muted-foreground">Agrega las que encajen con tu proceso.</p>
          <ItemGroup className="gap-0 rounded-xl border">{suggestions.map((suggestion, index) => <Fragment key={suggestion}>
            {index > 0 && <ItemSeparator className="my-0" />}
            <Item size="xs" className="flex-nowrap">
              <ItemContent className="min-w-0"><ItemTitle>{suggestion}</ItemTitle></ItemContent>
              <ItemActions><Button type="button" variant="ghost" size="sm" className="min-h-10" disabled={pending !== null || !canAdd(state)} aria-label={`Agregar ${suggestion}`} onClick={() => addEntry(suggestion)}>
                <Plus aria-hidden="true" data-icon="inline-start" />Agregar
              </Button></ItemActions>
            </Item>
          </Fragment>)}</ItemGroup>
        </section>}
        <CustomSubstateInput state={state} {...written} disabled={pending !== null} onName={name => setWritten({ name, attempted: false })} onAdd={() => { addWritten(); }} />
        {/* No empty-list placeholder: the suggestions and composer are the empty-state actions. */}
        {state.entries.length > 0 && <SubstatesReorder state={state} disabled={pending !== null} onDragStateChange={active => { dragging.current = active; }} onMove={(key, target) => edit(moveTo(current.current.editor, key, target))}>
          <ol aria-label="Subestados" className="flex flex-col gap-2">{state.entries.map((entry, index) => <SubstateRow key={entry.key} entry={entry} position={index + 1} state={state} disabled={pending !== null}
            error={attempted || touched.has(entry.key) ? errors[entry.key] : undefined}
            inputRef={node => { if (node) { inputs.current.set(entry.key, node); if (focusOnMount.current === entry.key) { node.focus(); focusOnMount.current = null; } } else inputs.current.delete(entry.key); }}
            onRename={name => edit(rename(current.current.editor, entry.key, name))} onBlur={() => setTouched(previous => new Set(previous).add(entry.key))}
            onMove={direction => edit(move(current.current.editor, entry.key, direction))} onRemove={() => edit(remove(current.current.editor, entry.key))} />)}</ol>
        </SubstatesReorder>}
        {errors.$catalog && <FieldError>No puedes guardar más de {state.limits.maxSubstates} subestados.</FieldError>}
      </div>
      <SheetActions status={notice ? <ActionStatus id="substates-save-status" tone={dirty && notice.text === "Guardado" ? "info" : notice.tone} text={dirty && notice.text === "Guardado" ? "Cambios sin guardar" : notice.text} action={statusAction} /> : null}>
        <Button type="button" variant="ghost" className="min-h-10" disabled={operation !== null} onClick={requestClose}>Cancelar</Button>
        <Button type="button" className="min-h-10" disabled={!dirty || pending !== null} aria-busy={pending === "save"} aria-describedby={notice ? "substates-save-status" : undefined} onClick={requestSave}>
          {pending === "save" && <Spinner aria-hidden="true" data-icon="inline-start" />}{pending === "save" ? "Guardando…" : "Guardar subestados"}
        </Button>
      </SheetActions>
      <Dialog open={confirmingDiscard} onOpenChange={setConfirmingDiscard}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>¿Descartar los cambios de subestados?</DialogTitle>
            <DialogDescription>Los subestados que no guardaste se perderán. Las columnas no cambian.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-10" onClick={() => setConfirmingDiscard(false)}>Seguir editando</Button>
            <Button type="button" variant="destructive" className="min-h-10" onClick={() => { if (!busy.current) onOpenChange(false); }}>Descartar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SheetContent>
  </Sheet>;
}
