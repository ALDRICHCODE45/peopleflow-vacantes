"use client";

import { useEffect, useRef, useState } from "react";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { notifyActionResult } from "@/components/feedback/notify";
import { loadDraftManagementAction, saveDraftManagementAction, type DraftManagementActionResult } from "@/features/jobs/drafts/pipeline/management-actions";
import { adoptSaved, fromManagement, isDirty, reconcileUncertainSave, setHeadcountText, setRequestDate, setTargetCloseDate, toPutBody, validate, type Management, type ManagementState } from "@/features/jobs/drafts/pipeline/management-model";
import type { Outcome } from "../delivery-config/use-delivery";
import { useConfigLifecycle } from "../vacancy-config/lifecycle";
import { conflictNotice, managementFailureNotice, invalidNotice, recoveryLabels, savedNotice, type PipelineNotice } from "./feedback";
import { together } from "@/lib/reads/together";

type Session = { editor: ManagementState; etag: string };
const noResponse = (): DraftManagementActionResult => ({ ok: false, reason: "no_response", reference: {} });

/** What was asked for: how many people, when, and until when. What is written, how it is saved and what to do when it cannot be. */
export function useManagement({ draftId, management, etag, lifecycle }: { draftId: string; management: Management; etag: string; lifecycle?: Lifecycle }) {
  const { readOnly, updateLifecycle } = useConfigLifecycle(lifecycle);
  const [session, setSession] = useState<Session>(() => ({ editor: fromManagement(management), etag }));
  const current = useRef(session);
  const [operation, setPending] = useState<"save" | "reload" | "check" | null>(null);
  const pending = readOnly ? "readonly" : operation;
  const busy = useRef(false);
  const mounted = useRef(true);
  const [notice, setNotice] = useState<PipelineNotice | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [headcountTouched, setHeadcountTouched] = useState(false);
  // The target date the server rejected with invalid_request; the error clears once it changes.
  const [rejectedTarget, setRejectedTarget] = useState<string | null>(null);
  const focusTarget = useRef(false);
  const statusLink = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // The field is disabled while saving; focus it once it is enabled again.
  useEffect(() => { if (operation === null && focusTarget.current) { focusTarget.current = false; document.getElementById("management-target-close-date")?.focus(); } }, [operation]);
  const state = session.editor;
  const dirty = isDirty(state);
  const errors = validate(state).errors;
  const headcountError = attempted || headcountTouched ? errors.headcountText : undefined;
  const targetError: "invalid" | "rejected" | undefined = errors.targetCloseDate ?? (rejectedTarget !== null && state.targetCloseDate === rejectedTarget ? "rejected" : undefined);
  const headcountMessage = headcountError === "not_integer" ? "Escribe un número entero." : headcountError === "out_of_range" ? `Usa un número entre 1 y ${state.limits.maxHiringHeadcount}.` : undefined;
  function replace(editor: ManagementState, nextEtag = current.current.etag) {
    const next = { editor, etag: nextEtag }; current.current = next; setSession(next);
  }
  function edit(editor: ManagementState) { if (!busy.current && !readOnly) { replace(editor); setNotice(notice => notice?.recovery || notice?.link ? notice : null); } }
  function resetErrors() { setAttempted(false); setHeadcountTouched(false); setRejectedTarget(null); }
  function report(next: PipelineNotice, reference?: { status?: number; code?: string }, quiet = false) {
    setNotice(next);
    if (quiet) return;
    const action = next.recovery ? { title: recoveryLabels[next.recovery], onClick: () => { void recover(next.recovery!); } }
      : next.link ? { title: next.link.title, onClick: () => { statusLink.current?.click(); } } : undefined;
    notifyActionResult({ key: "management-save", type: next.tone, title: next.title, description: next.description,
      ...(next.tone === "error" ? { reference: { ...reference, at: new Date().toISOString() } } : {}), action });
  }
  function adopt(result: Extract<DraftManagementActionResult, { ok: true }>, attemptedState: ManagementState) {
    replace(adoptSaved(attemptedState, result.management), result.etag); resetErrors();
  }
  /** Whether what is written can be sent. `quiet` when something before this already has the focus. */
  function check(quiet = false): boolean {
    setAttempted(true);
    const validation = validate(current.current.editor);
    if (validation.ok) return true;
    setNotice(invalidNotice);
    if (!quiet) document.getElementById(validation.errors.headcountText ? "management-headcount" : validation.errors.requestDate ? "management-date" : "management-target-close-date")?.focus();
    return false;
  }
  async function persist({ quiet = false } = {}): Promise<Outcome> {
    if (readOnly || busy.current || !isDirty(current.current.editor)) return "nothing";
    if (!check()) return "failed";
    const snapshot = current.current;
    busy.current = true; setPending("save"); setNotice(null);
    const body = toPutBody(snapshot.editor);
    const result = await saveDraftManagementAction({ draftId, ifMatch: snapshot.etag, body }).catch(noResponse);
    if (!mounted.current) return "nothing";
    if (result.ok) {
      adopt(result, snapshot.editor);
      const same = result.management.version === snapshot.editor.baseline.version;
      report(same ? { tone: "info", title: "No había cambios que guardar", text: "Guardado" } : savedNotice, undefined, quiet && !same);
      busy.current = false; setPending(null);
      return same ? "told" : "saved";
    } else if (result.reason === "process_finished") { updateLifecycle(result.lifecycle); setNotice(null); }
    else {
      report(managementFailureNotice(result), result.reference);
      // Only a sent target date can be the bad format behind invalid_request.
      if (result.reason === "invalid_request" && typeof body.targetCloseDate === "string") { setRejectedTarget(body.targetCloseDate); focusTarget.current = true; }
    }
    busy.current = false; setPending(null);
    return "failed";
  }
  async function recover(mode: "reload" | "check") {
    if (readOnly || busy.current || !mounted.current) return;
    busy.current = true; setPending(mode);
    const snapshot = current.current;
    const result = await together(loadDraftManagementAction, draftId).catch(noResponse);
    if (!mounted.current) return;
    if (!result.ok) {
      report({ ...managementFailureNotice(result), description: "No pudimos cargar la versión guardada. Tus cambios siguen aquí. Puedes volver a comprobarla; no se enviará otro guardado.", text: "No se pudo cargar · tus cambios siguen aquí", recovery: mode }, result.reference);
    } else if (mode === "reload") {
      replace(fromManagement(result.management), result.etag); resetErrors();
      report({ tone: "info", title: "Versión actual cargada", text: "Versión actual cargada", description: "El editor muestra los datos de solicitud guardados actualmente." });
    } else {
      const outcome = reconcileUncertainSave(snapshot.editor, result.management);
      if (outcome === "saved") { adopt(result, snapshot.editor); report(savedNotice); }
      else if (outcome === "not_saved") report({ tone: "info", title: "No se guardó la solicitud", text: "No se guardó. Puedes guardar de nuevo; es seguro.", description: "Tus cambios siguen aquí. Puedes guardar de nuevo; es seguro." });
      else report(conflictNotice);
    }
    busy.current = false; setPending(null);
  }
  const saved = fromManagement(state.baseline);
  return {
    state, readOnly, pending, notice, errors, headcountMessage, targetError, statusLink,
    dirty, changes: [state.headcountText !== saved.headcountText, state.requestDate !== saved.requestDate, (state.targetCloseDate ?? null) !== (saved.targetCloseDate ?? null)].filter(Boolean).length,
    setHeadcount: (text: string) => edit(setHeadcountText(current.current.editor, text)), leaveHeadcount: () => setHeadcountTouched(true),
    setRequested: (value: string | null) => edit(setRequestDate(current.current.editor, value)), setClose: (value: string | null) => edit(setTargetCloseDate(current.current.editor, value)),
    discard: () => { edit(fromManagement(current.current.editor.baseline)); resetErrors(); setNotice(null); },
    check, persist, recover,
  };
}
