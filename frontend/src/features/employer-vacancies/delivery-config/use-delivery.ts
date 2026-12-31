"use client";

import { useEffect, useRef, useState } from "react";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { notifyActionResult } from "@/components/feedback/notify";
import type { DeliveryPreview } from "@/features/jobs/drafts/pipeline/fulfillment-model";
import { loadDraftDeliveryAction, saveDraftDeliveryAction, previewDraftDeliveryAction, type DraftDeliveryActionResult } from "@/features/jobs/drafts/pipeline/delivery-actions";
import { adoptSaved, adoptCommitment, fromDelivery, isDirty, reconcileUncertainSave, setCommitmentDate, setCutoffStageId, setTargetText, toPutBody, validate, type Delivery, type DeliveryState } from "@/features/jobs/drafts/pipeline/delivery-model";
import { useConfigLifecycle } from "../vacancy-config/lifecycle";
import { conflictNotice, deliveryFailureNotice, invalidNotice, recoveryLabels, savedNotice, type PipelineNotice } from "./feedback";
import { together } from "@/lib/reads/together";

type Session = { editor: DeliveryState; etag: string };
/** How a saving ended. `told`: it was saved, and it already said so; `asking`: it waits for a yes. */
export type Outcome = "nothing" | "saved" | "told" | "asking" | "failed";
const noResponse = (): DraftDeliveryActionResult => ({ ok: false, reason: "no_response", reference: {} });

/** What is delivered, by when and in which column: what is written, how it is saved and what to do when it cannot be. */
export function useDelivery({ draftId, delivery, etag, stages, lifecycle }: { draftId: string; delivery: Delivery; etag: string; stages: { id: string; name: string }[]; lifecycle?: Lifecycle }) {
  const { readOnly, updateLifecycle, lifecycle: currentLifecycle } = useConfigLifecycle(lifecycle);
  const [publicationRace, setPublicationRace] = useState(false);
  const published = publicationRace || currentLifecycle?.publication != null;
  const [renegotiation, setRenegotiation] = useState(false);
  const renegotiateButton = useRef<HTMLButtonElement>(null);
  const [frozen, setFrozen] = useState(false);
  const [confirmation, setConfirmation] = useState<{ snapshot: Session; preview: DeliveryPreview } | null>(null);
  const [session, setSession] = useState<Session>(() => ({ editor: fromDelivery(delivery), etag }));
  const current = useRef(session);
  const [operation, setPending] = useState<"save" | "reload" | "check" | "commitment" | null>(null);
  const pending = readOnly ? "readonly" : operation;
  const busy = useRef(false);
  const mounted = useRef(true);
  const [notice, setNotice] = useState<PipelineNotice | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [targetTouched, setTargetTouched] = useState(false);
  const [dateRejected, setDateRejected] = useState(false);
  const saveButton = useRef<HTMLButtonElement>(null);
  const statusLink = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const state = session.editor;
  const dirty = isDirty(state);
  const errors = validate(state, stages.map(stage => stage.id)).errors;
  const targetError = attempted || targetTouched ? errors.targetText : undefined;
  const targetMessage = targetError === "not_integer" ? "Escribe un número entero." : targetError === "out_of_range" ? `Usa un número entre 1 y ${state.limits.maxTargetQuantity}.` : undefined;
  const cutoffMessage = attempted && errors.cutoffStageId ? "Elige una columna actual del pipeline." : undefined;
  function replace(editor: DeliveryState, nextEtag = current.current.etag) {
    const next = { editor, etag: nextEtag }; current.current = next; setSession(next);
  }
  function edit(editor: DeliveryState) { if (!readOnly && !busy.current && !confirmation && !renegotiation) { replace(editor); forget(); } }
  /** What was wrong was about what was written then. What still offers a way out stays. */
  function forget() { setNotice(notice => notice?.recovery || notice?.link ? notice : null); }
  function resetErrors() { setAttempted(false); setTargetTouched(false); setDateRejected(false); }
  function report(next: PipelineNotice, reference?: { status?: number; code?: string }, quiet = false) {
    setNotice(next);
    if (quiet) return;
    const action = next.recovery ? { title: recoveryLabels[next.recovery], onClick: () => { void recover(next.recovery!); } }
      // The toast shortcut follows the status line's real link (same as the substates Sheet).
      : next.link ? { title: next.link.title, onClick: () => { statusLink.current?.click(); } } : undefined;
    notifyActionResult({ key: "delivery-save", type: next.tone, title: next.title, description: next.description,
      ...(next.tone === "error" ? { reference: { ...reference, at: new Date().toISOString() } } : {}), action });
  }
  function adopt(result: Extract<DraftDeliveryActionResult, { ok: true }>, attemptedState: DeliveryState) {
    replace(adoptSaved(attemptedState, result.delivery), result.etag); resetErrors();
  }
  /** Whether what is written can be sent. If not, it says so and takes to the first field that is wrong, in the order they are read. */
  function check(): boolean {
    setAttempted(true);
    const validation = validate(current.current.editor, stages.map(stage => stage.id));
    if (validation.ok) return true;
    // Beside the field, and in the card: a notice in the corner would cover what has to be corrected.
    setNotice(invalidNotice);
    document.getElementById(validation.errors.targetText ? "delivery-target" : validation.errors.commitmentDate ? "delivery-date" : "delivery-cutoff")?.focus();
    return false;
  }
  /** `quiet` leaves the good news to whoever saves more than this; what goes wrong is always told here. */
  async function persist({ confirmed = false, quiet = false } = {}): Promise<Outcome> {
    if (readOnly || busy.current || frozen || current.current.editor.baseline.fulfilled || (!confirmed && confirmation) || !isDirty(current.current.editor)) return "nothing";
    if (!confirmed && !check()) return "failed";
    const snapshot = confirmed && confirmation ? confirmation.snapshot : current.current;
    busy.current = true; setPending("save"); setNotice(null);
    // PUT/preview require all three keys. After publication only the POST may change
    // commitmentDate; other edits carry the currently stored date unchanged.
    const body = toPutBody(published ? setCommitmentDate(snapshot.editor, snapshot.editor.baseline.commitmentDate) : snapshot.editor);
    if (!confirmed) {
      const preview = await previewDraftDeliveryAction({ draftId, body }).catch(noResponse);
      if (!mounted.current) return "nothing";
      if (preview.ok && "preview" in preview && preview.preview.would_fulfill) {
        setConfirmation({ snapshot, preview: preview.preview }); busy.current = false; setPending(null); return "asking";
      }
      // Unpublished drafts cannot fulfill; their configuration remains editable.
      if (!preview.ok && preview.reason !== "vacancy_not_published") {
        if (preview.reason === "process_finished") { updateLifecycle(preview.lifecycle); setConfirmation(null); setNotice(null); }
        else if (preview.reason === "delivery_fulfilled") await reloadFulfilled();
        else {
          if (preview.reason === "non_business_date") setDateRejected(true);
          report({ ...deliveryFailureNotice(preview), description: "No se guardó la entrega. Tus cambios siguen aquí; revisa el aviso antes de volver a guardar.", recovery: undefined }, preview.reference);
        }
        busy.current = false; setPending(null); return "failed";
      }
    }
    let outcome: Outcome = "failed";
    const result = await saveDraftDeliveryAction({ draftId, ifMatch: snapshot.etag, body: { ...body, ...(confirmed ? { confirm_fulfillment: true } : {}) } }).catch(noResponse);
    if (!mounted.current) return "nothing";
    if (result.ok) {
      setConfirmation(null);
      adopt(result, snapshot.editor); outcome = "saved";
      // That the delivery is done, or that there was nothing to save, is news of its own whoever saved.
      const news = result.delivery.fulfilled ? { tone: "success" as const, title: "Entrega cumplida", description: "Se alcanzó el objetivo de entrega. La configuración ya no se puede cambiar.", text: "Entrega cumplida" }
        : result.delivery.version === snapshot.editor.baseline.version ? { tone: "info" as const, title: "No había cambios que guardar", text: "Guardado" } : null;
      if (news) outcome = "told";
      report(news ?? savedNotice, undefined, quiet && !news);
    } else if (result.reason === "process_finished") {
      updateLifecycle(result.lifecycle); setConfirmation(null); setNotice(null);
    } else if (result.reason === "delivery_fulfilled") {
      setConfirmation(null); await reloadFulfilled();
    } else if (result.reason === "fulfillment_confirmation_required") {
      const fresh = await previewDraftDeliveryAction({ draftId, body }).catch(noResponse);
      if (!mounted.current) return "nothing";
      if (fresh.ok && "preview" in fresh) { setConfirmation({ snapshot, preview: fresh.preview }); outcome = "asking"; report(deliveryFailureNotice(result)); }
      else if (!fresh.ok && fresh.reason === "process_finished") { updateLifecycle(fresh.lifecycle); setConfirmation(null); setNotice(null); }
      else if (!fresh.ok && fresh.reason === "delivery_fulfilled") { setConfirmation(null); await reloadFulfilled(); }
      else if (!fresh.ok) { setConfirmation(null); report({ ...deliveryFailureNotice(fresh), description: "No se guardó. No pudimos actualizar la vista previa; tus cambios siguen aquí.", recovery: undefined }, fresh.reference); }
    } else {
      setConfirmation(null);
      if (result.reason === "non_business_date") setDateRejected(true);
      if (result.reason === "commitment_change_requires_renegotiation") {
        setPublicationRace(true);
        replace(setCommitmentDate(current.current.editor, current.current.editor.baseline.commitmentDate));
      }
      report(deliveryFailureNotice(result), result.reference);
    }
    busy.current = false; setPending(null);
    return outcome;
  }
  async function reloadFulfilled() {
    setFrozen(true);
    const result = await together(loadDraftDeliveryAction, draftId).catch(noResponse);
    if (!mounted.current) return;
    if (result.ok) adopt(result, current.current.editor);
    report({ tone: "info", title: "La entrega ya se cumplió", text: "La entrega ya se cumplió; no se guardaron tus cambios.", description: "La configuración quedó bloqueada. Revisa el resultado de la entrega." });
  }
  async function recover(mode: "reload" | "check") {
    if (readOnly || busy.current || !mounted.current) return;
    busy.current = true; setPending(mode);
    const snapshot = current.current;
    const result = await together(loadDraftDeliveryAction, draftId).catch(noResponse);
    if (!mounted.current) return;
    if (!result.ok) {
      report({ ...deliveryFailureNotice(result), description: "No pudimos cargar la versión guardada. Tus cambios siguen aquí. Puedes volver a comprobarla; no se enviará otro guardado.", text: "No se pudo cargar · tus cambios siguen aquí", recovery: mode }, result.reference);
    } else if (result.delivery.fulfilled) {
      adopt(result, snapshot.editor);
      report({ tone: "info", title: "La entrega ya se cumplió", text: "Entrega cumplida · configuración bloqueada", description: "La versión guardada ya no se puede cambiar. Revisa el resultado de la entrega." });
    } else if (mode === "reload") {
      replace(fromDelivery(result.delivery), result.etag); resetErrors();
      report({ tone: "info", title: "Versión actual cargada", text: "Versión actual cargada", description: "El editor muestra los datos de entrega guardados actualmente." });
    } else {
      const outcome = reconcileUncertainSave(snapshot.editor, result.delivery);
      if (outcome === "saved") { adopt(result, snapshot.editor); report(savedNotice); }
      else if (outcome === "not_saved") report({ tone: "info", title: "No se guardó la entrega", text: "No se guardó. Puedes guardar de nuevo; es seguro.", description: "Tus cambios siguen aquí. Puedes guardar de nuevo; es seguro." });
      else report(conflictNotice);
    }
    busy.current = false; setPending(null);
  }
  const saved = fromDelivery(state.baseline);
  return {
    state, etag: session.etag, readOnly, published, pending, notice, errors, targetMessage, cutoffMessage, confirmation, renegotiation, renegotiateButton, saveButton, statusLink,
    dirty, changes: [state.targetText !== saved.targetText, state.commitmentDate !== saved.commitmentDate, state.cutoffStageId !== saved.cutoffStageId].filter(Boolean).length,
    done: state.baseline.fulfilled || frozen, dateError: dateRejected ? "non_business_day" as const : errors.commitmentDate,
    setTarget: (text: string) => edit(setTargetText(current.current.editor, text)), leaveTarget: () => setTargetTouched(true),
    setCutoff: (stage: string | null) => edit(setCutoffStageId(current.current.editor, stage)),
    setDate: (value: string | null) => { if (busy.current) return; edit(setCommitmentDate(current.current.editor, value)); setDateRejected(false); },
    discard: () => { edit(fromDelivery(current.current.editor.baseline)); resetErrors(); setNotice(null); },
    check, persist, recover, askRenegotiation: () => setRenegotiation(true), closeRenegotiation: () => setRenegotiation(false), closeConfirmation: () => { if (!busy.current) setConfirmation(null); },
    renegotiating: (value: boolean) => { busy.current = value; setPending(value ? "commitment" : null); }, finished: updateLifecycle,
    reloaded: (result: Extract<DraftDeliveryActionResult, { ok: true }>) => { replace(adoptCommitment(current.current.editor, result.delivery), result.etag); resetErrors(); },
    renegotiated: (result: Extract<DraftDeliveryActionResult, { ok: true }>) => {
      replace(adoptCommitment(current.current.editor, result.delivery), result.etag); resetErrors();
      report({ tone: "success", title: "Fecha compromiso renegociada", description: "La nueva fecha quedó guardada en los movimientos de la vacante.", text: "Fecha compromiso renegociada" });
    },
  };
}
