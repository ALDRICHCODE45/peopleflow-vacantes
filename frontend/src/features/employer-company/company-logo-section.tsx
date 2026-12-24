"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent } from "react";
import Link from "next/link";
import Cropper from "react-easy-crop";
import { Check, Crop, Eye, ImagePlus, Lock, RefreshCw, Trash2, Upload, WifiOff, X } from "lucide-react";
import { cn } from "cn";
import { ActionStatus } from "@/components/feedback/action-status";
import { dismissActionResult, notifyActionResult } from "@/components/feedback/notify";
import { CompanyLogoTile, companyLogoInitials } from "@/components/brand/company-logo-tile";
import { autoLogoSize, LOGO_SIZE, readLogoFit, readLogoSize, type LogoFit } from "@/components/brand/company-logo-fit";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { cropImage, type CropArea } from "@/features/company-site/editor/media/crop-image";
import type { UploadedMedia } from "@/features/company-site/media";
import { useIsMobile } from "@/hooks/use-mobile";
import { adjustLogo } from "./adjust-logo";
import type { Company } from "./api/company-client";
import type { CompanyLogo } from "./api/logo-client";
import { CandidatePreviews, LogoAlert, LogoRequirements, LogoStage, LogoSteps, stageTag } from "./company-logo-parts";
import { loadSitePublishedAction, removeCompanyLogoAction, setCompanyLogoAction, type RemoveCompanyLogoState, type SetCompanyLogoState } from "./logo-actions";
import { LOGO_ACCEPT, checkLogoDimensions, checkLogoFile, logoIssueText, readLogoImage, uploadLogo, type LogoIssue } from "./logo-upload";

/** The anchor the editor's publication checklist links to (`/empresa/configuracion#logo`). */
export const COMPANY_LOGO_ANCHOR = "logo";

type Failure = Exclude<SetCompanyLogoState, { kind: "updated" }> | Exclude<RemoveCompanyLogoState, { kind: "removed" }>;
const UNCERTAIN = "No pudimos confirmar el cambio. Recarga la página para ver el logo actual.";
const FAILURE: Record<Failure["kind"], string> = {
  invalid_media: "Sube el logo de nuevo. La imagen no es un logo válido de tu empresa.",
  invalid: "Sube el logo de nuevo. No pudimos procesar la solicitud.",
  unauthenticated: "Inicia sesión en otra pestaña y vuelve a intentarlo.",
  forbidden: "Solo la persona dueña de la cuenta puede cambiar el logo.",
  server_error: UNCERTAIN, no_response: UNCERTAIN, unrecognized_response: UNCERTAIN,
};

/** A chosen file, kept local (object URL) until «Guardar logo». */
type Draft = { file: File; url: string; image: HTMLImageElement; width: number; height: number };
type Step =
  | { kind: "closed" }
  | { kind: "pick"; issue?: { name: string; issue: LogoIssue } }
  | { kind: "uploading"; draft: Draft; progress: number | null }
  | { kind: "failed"; draft: Draft; message: string }
  | { kind: "review"; draft: Draft; media: UploadedMedia }
  | { kind: "crop"; draft: Draft; media: UploadedMedia }
  | { kind: "manage" }
  | { kind: "preview" };

const FORMAT: Record<string, string> = { "image/png": "PNG", "image/webp": "WebP" };
const kilobytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("es-MX")} KB`;
const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

type Adjust = {
  fit: Exclude<LogoFit, { type: "passthrough" }>;
  /** The size the logo gets by itself: the slider starts here. */
  initial: number;
  size: number;
  /** The adjusted file already uploaded, so that retrying a failed save does not upload it again. */
  saved?: { size: number; media: UploadedMedia };
};

/**
 * «Logo de la empresa» (design/company-logo-settings/02): one settings row with the logo (or the initials), its state and one button,
 * and a sheet to pick (button, drop, paste), upload with real progress, preview it where candidates see it, optionally crop, and only
 * then «Guardar logo» (PUT /v2/me/company/logo). Removing asks first. Everyone but the owner sees it read-only.
 */
export function CompanyLogoSection({ company, readOnly, onSaved, onRemoved }: { company: Company; readOnly: boolean; onSaved: (logo: CompanyLogo) => void; onRemoved: () => void }) {
  const id = useId();
  const isMobile = useIsMobile();
  const [step, setStep] = useState<Step>({ kind: "closed" });
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<"save" | "remove" | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [result, setResult] = useState<"saved" | "removed" | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** Asking before a close would throw away an uploaded, unsaved logo. */
  const [discarding, setDiscarding] = useState(false);
  const [published, setPublished] = useState<boolean | null>(null);
  const [highlighted, setHighlighted] = useState(false);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<CropArea | null>(null);
  const [cropError, setCropError] = useState<string | null>(null);
  /** The size being chosen for the draft; null when its background cannot be told apart (a photo). */
  const [adjust, setAdjust] = useState<Adjust | null>(null);
  const section = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  /** Each pick/close starts a new run; late results of an older run are ignored. */
  const run = useRef(0);
  const upload = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  const logo = company.logo_url;
  const name = company.name;

  const release = useCallback(() => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; upload.current?.abort(); release(); };
  }, [release]);
  // Arriving from the publication checklist: bring the row into view and highlight it. An owner without a logo came to upload one,
  // so the sheet opens on step 1 (closing it returns focus to «Subir logo»); otherwise focus moves to the row. Both on load and when
  // only the hash changes to #logo while the page is already open.
  const uploadNow = useRef(!readOnly && !logo);
  useEffect(() => { uploadNow.current = !readOnly && !logo; }, [readOnly, logo]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function arrive() {
      if (window.location.hash !== `#${COMPANY_LOGO_ANCHOR}`) return;
      const node = section.current;
      node?.scrollIntoView?.({ block: "start" });
      setHighlighted(true);
      if (uploadNow.current) setStep(current => current.kind === "closed" ? { kind: "pick" } : current);
      else node?.focus({ preventScroll: true });
      clearTimeout(timer);
      timer = setTimeout(() => setHighlighted(false), 2400);
    }
    arrive();
    window.addEventListener("hashchange", arrive);
    return () => { window.removeEventListener("hashchange", arrive); clearTimeout(timer); };
  }, []);

  function open(next: Step) {
    run.current += 1;
    setSaveFailed(false); setCropError(null); setResult(null); setConfirming(false);
    setStep(next);
    if (next.kind === "manage") {
      setPublished(null);
      const current = run.current;
      void loadSitePublishedAction().then(value => { if (alive.current && run.current === current) setPublished(value); }).catch(() => {});
    }
  }
  function close() {
    run.current += 1;
    upload.current?.abort(); upload.current = null;
    release();
    setStep({ kind: "closed" }); setConfirming(false); setDiscarding(false);
  }
  function openFromRow() {
    if (readOnly) open({ kind: "preview" });
    else open(logo ? { kind: "manage" } : { kind: "pick" });
  }

  function review(draft: Draft, media: UploadedMedia) {
    const fit = readLogoFit(draft.url, draft.image);
    if (fit.type === "passthrough") setAdjust(null);
    else {
      const size = readLogoSize(fit.contentBox, draft.width, draft.height) ?? autoLogoSize(fit.contentBox, draft.width / draft.height);
      const initial = Math.round(Math.min(LOGO_SIZE.max, Math.max(LOGO_SIZE.min, size)) * 100) / 100;
      setAdjust({ fit, initial, size: initial });
    }
    setStep({ kind: "review", draft, media });
  }

  async function send(draft: Draft) {
    const current = run.current;
    upload.current?.abort();
    const controller = new AbortController();
    upload.current = controller;
    setStep({ kind: "uploading", draft, progress: 0 });
    const outcome = await uploadLogo(draft.file, {
      signal: controller.signal,
      onProgress: progress => { if (alive.current && run.current === current) setStep(step => step.kind === "uploading" ? { ...step, progress: progress === null ? null : Math.round(progress * 100) } : step); },
    });
    if (!alive.current || run.current !== current) return;
    upload.current = null;
    if (outcome.kind === "done") review(draft, outcome.media);
    else if (outcome.kind === "failed") setStep({ kind: "failed", draft, message: outcome.message });
    else setStep({ kind: "pick" });
  }

  /** Checks format, weight and pixels before anything leaves the browser, then uploads (the company does not change yet). */
  async function choose(file: File | undefined) {
    if (!file || readOnly || busy.current) return;
    run.current += 1;
    const current = run.current;
    setSaveFailed(false); setCropError(null); setResult(null);
    const early = checkLogoFile(file);
    if (early) return setStep({ kind: "pick", issue: { name: file.name, issue: early } });
    release();
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    let image: HTMLImageElement;
    try { image = await readLogoImage(url); }
    catch {
      if (alive.current && run.current === current) { release(); setStep({ kind: "pick", issue: { name: file.name, issue: { kind: "unreadable" } } }); }
      return;
    }
    if (!alive.current || run.current !== current) return;
    const size = { width: image.naturalWidth, height: image.naturalHeight };
    const issue = checkLogoDimensions(size);
    if (issue) { release(); return setStep({ kind: "pick", issue: { name: file.name, issue } }); }
    await send({ file, url, image, ...size });
  }

  function cancelUpload() {
    run.current += 1;
    upload.current?.abort(); upload.current = null;
    release();
    setStep({ kind: "pick" });
  }

  function fail(action: "save" | "remove", next: Failure) {
    notifyActionResult({ key: "company-logo", type: "error", title: action === "save" ? "No se guardó el logo" : "No se quitó el logo", description: FAILURE[next.kind], reference: { ...next.reference, at: new Date().toISOString() } });
  }
  async function save(media: UploadedMedia) {
    if (busy.current) return;
    busy.current = true; setPending("save"); setSaveFailed(false); dismissActionResult("company-logo");
    let next: SetCompanyLogoState;
    try { next = await setCompanyLogoAction(media.id); }
    catch { next = { kind: "no_response", reference: {} }; }
    busy.current = false;
    if (!alive.current) return;
    setPending(null);
    if (next.kind !== "updated") { setSaveFailed(true); return fail("save", next); }
    onSaved(next.logo);
    close();
    setResult("saved");
    notifyActionResult({ key: "company-logo", type: "success", title: "Logo actualizado.", description: "El logo de tu empresa quedó guardado." });
  }
  /** «Usar este logo»: with the automatic size the uploaded file is saved as it is; otherwise the adjusted one is uploaded first. */
  async function saveAdjusted() {
    if (step.kind !== "review" || busy.current) return;
    if (!adjust || adjust.size === adjust.initial) return save(step.media);
    if (adjust.saved?.size === adjust.size) return save(adjust.saved.media); // the upload worked last time, only saving failed
    const { draft } = step, { fit, size } = adjust;
    const current = run.current;
    busy.current = true; setPending("save"); setSaveFailed(false); dismissActionResult("company-logo");
    let outcome: Awaited<ReturnType<typeof uploadLogo>>;
    try {
      const file = await adjustLogo(draft.image, fit, size, draft.file.name);
      if (!alive.current || run.current !== current) return;
      const controller = new AbortController();
      upload.current = controller;
      outcome = await uploadLogo(file, { signal: controller.signal, onProgress: () => {} });
    } catch {
      outcome = { kind: "failed", message: "No pudimos ajustar la imagen. Inténtalo de nuevo." };
    } finally {
      busy.current = false;
      if (alive.current) setPending(null);
    }
    if (!alive.current || run.current !== current) return;
    upload.current = null;
    if (outcome.kind === "done") {
      const { media } = outcome;
      setAdjust(value => value && { ...value, saved: { size, media } });
      return save(media);
    }
    if (outcome.kind !== "failed") return;
    setSaveFailed(true);
    notifyActionResult({ key: "company-logo", type: "error", title: "No se guardó el logo", description: outcome.message, reference: { at: new Date().toISOString() } });
  }

  async function remove() {
    if (busy.current) return;
    busy.current = true; setPending("remove"); dismissActionResult("company-logo");
    let next: RemoveCompanyLogoState;
    try { next = await removeCompanyLogoAction(); }
    catch { next = { kind: "no_response", reference: {} }; }
    busy.current = false;
    if (!alive.current) return;
    setPending(null);
    setConfirming(false);
    if (next.kind !== "removed") return fail("remove", next);
    onRemoved();
    close();
    setResult("removed");
    notifyActionResult({ key: "company-logo", type: "success", title: "Logo quitado.", description: "Agrega otro logo antes de volver a publicar tu sitio de empleo." });
  }

  function startCrop() {
    if (step.kind !== "review") return;
    setCrop({ x: 0, y: 0 }); setZoom(1); setArea(null); setCropError(null);
    setStep({ kind: "crop", draft: step.draft, media: step.media });
  }
  function leaveCrop() {
    setStep(current => current.kind === "crop" ? { kind: "review", draft: current.draft, media: current.media } : current);
  }
  async function saveCrop() {
    if (step.kind !== "crop" || !area || busy.current) return;
    const { draft } = step;
    const current = run.current;
    busy.current = true;
    try {
      const blob = await cropImage(draft.image, area, draft.file.type, "logo");
      if (!alive.current || run.current !== current) return;
      const file = new File([blob], draft.file.name, { type: blob.type });
      busy.current = false;
      await choose(file);
    } catch (cause) {
      if (alive.current) setCropError(cause instanceof Error ? cause.message : "No pudimos recortar la imagen. Inténtalo de nuevo.");
    } finally { busy.current = false; }
  }

  const accepting = !readOnly && pending === null && (step.kind === "pick" || step.kind === "failed" || step.kind === "review" || step.kind === "manage");
  function onPaste(event: ClipboardEvent) {
    if (!accepting) return;
    const file = event.clipboardData?.files?.[0] ?? Array.from(event.clipboardData?.items ?? []).find(item => item.kind === "file")?.getAsFile() ?? undefined;
    if (!file) return;
    event.preventDefault();
    void choose(file);
  }
  const rowDrop = {
    onDragOver: (event: DragEvent) => { if (readOnly || !hasFiles(event)) return; event.preventDefault(); setDragging(true); },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); },
    onDrop: (event: DragEvent) => {
      setDragging(false);
      if (readOnly) return;
      event.preventDefault();
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      open({ kind: "pick" });
      void choose(file);
    },
  };
  const [zoneDragging, setZoneDragging] = useState(false);
  const zoneDrop = {
    onDragOver: (event: DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); setZoneDragging(true); },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setZoneDragging(false); },
    onDrop: (event: DragEvent) => { event.preventDefault(); setZoneDragging(false); void choose(event.dataTransfer?.files?.[0]); },
  };

  const initials = companyLogoInitials(name);
  const openSheet = step.kind !== "closed";
  const stepNumber = step.kind === "pick" ? 1 : step.kind === "uploading" || step.kind === "failed" || step.kind === "review" ? 2 : null;
  const draft = "draft" in step ? step.draft : null;
  const previewLogo = draft?.url ?? logo;
  const description = step.kind === "pick" ? "Sube el logo que verán los candidatos. Se muestra completo, sin recortes."
    : step.kind === "crop" ? "Opcional. Tu logo se muestra completo; recórtalo solo si quieres quitar espacio vacío o quedarte con el símbolo."
      : step.kind === "manage" ? "Reemplázalo, recórtalo al subir uno nuevo o quítalo."
        : step.kind === "preview" ? "Así ven tu logo los candidatos. Solo la persona dueña de la cuenta puede cambiarlo."
          : "Revisa cómo lo ven los candidatos antes de guardarlo.";
  const issue = step.kind === "pick" ? step.issue : undefined;
  const issueText = issue ? logoIssueText(issue.name, issue.issue) : null;
  const removeConsequence = published === true ? "Tu sitio seguirá publicado sin logo, pero no podrás volver a publicar cambios hasta que subas uno nuevo."
    : published === false ? "Sin logo no podrás publicar tu sitio."
      : "Sin logo no podrás publicar tu sitio; si ya está publicado, seguirá en línea, pero no podrás volver a publicar cambios hasta que subas uno nuevo.";
  const footerButton = "min-h-10 max-md:min-h-11 max-md:flex-1";

  const body = (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 md:px-6 [scrollbar-width:thin]">
      {!readOnly && <input ref={input} type="file" accept={LOGO_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void choose(file); }} />}
      {step.kind === "pick" && (
        <div className="flex flex-col gap-3">
          {/* The visible button is the keyboard path; the zone is only a larger drop target, not a second tab stop. */}
          <div {...zoneDrop} data-dragging={zoneDragging || undefined} data-invalid={!!issue || undefined}
            className="grid justify-items-center gap-2.5 rounded-[18px] bg-input/50 px-5 py-7 text-center ring-1 ring-border ring-inset transition-colors duration-150 motion-reduce:transition-none data-dragging:bg-primary/9 data-dragging:ring-2 data-dragging:ring-selection data-invalid:bg-destructive/6 data-invalid:ring-destructive">
            <span aria-hidden="true" className={cn("grid size-12 place-items-center rounded-xl bg-card ring-1 ring-border [&_svg]:size-6", zoneDragging && "bg-selection text-selection-foreground ring-0")}>{zoneDragging ? <Upload /> : <ImagePlus />}</span>
            <p className="text-[15px] leading-[22px] font-semibold">{isMobile ? "Elige el logo de tu empresa" : "Arrastra tu logo aquí"}</p>
            {!isMobile && <p className="text-xs text-muted-foreground">o pégalo con Ctrl + V</p>}
            <Button type="button" className="min-h-11" aria-describedby={`${id}-req${issue ? ` ${id}-error` : ""}`} onClick={() => input.current?.click()}>
              <Upload data-icon="inline-start" aria-hidden="true" />{issue ? "Elegir otro archivo" : "Elegir archivo"}
            </Button>
          </div>
          {issueText && <LogoAlert id={`${id}-error`} title={issueText.title} detail={issueText.detail} />}
          <LogoRequirements id={`${id}-req`} failed={issue?.issue.kind} />
        </div>
      )}
      {step.kind !== "pick" && step.kind !== "crop" && previewLogo && (
        <div className="flex flex-col gap-3">
          <LogoStage src={previewLogo} label={`Tu logo completo sobre fondo transparente${draft ? `: ${draft.file.name}` : ""}`}
            tag={step.kind === "uploading" || step.kind === "failed" ? stageTag.preview : step.kind === "review" ? stageTag.uploaded : undefined} />
          {draft && <p className="flex flex-wrap items-baseline gap-x-2 text-sm"><b className="font-semibold [overflow-wrap:anywhere]">{draft.file.name}</b><span className="text-xs text-muted-foreground tabular-nums">{`${FORMAT[draft.file.type] ?? "Imagen"} · ${kilobytes(draft.file.size)} · ${draft.width} × ${draft.height} px`}</span></p>}
          {step.kind === "uploading" && (
            <Progress value={step.progress} aria-label="Subiendo logo" className="gap-2 [&_[data-slot=progress-indicator]]:motion-reduce:transition-none">
              <ProgressLabel className="text-sm font-medium">Subiendo…</ProgressLabel>
              {step.progress !== null && <ProgressValue>{() => `${step.progress} %`}</ProgressValue>}
            </Progress>
          )}
          {step.kind === "failed" && <LogoAlert icon={<WifiOff />} title={`No se subió «${step.draft.file.name}».`} detail={`${step.message} No se guardó ningún cambio. Puedes reintentar sin riesgo.`} />}
          {(step.kind === "review" || step.kind === "manage") && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="min-h-10" disabled={pending !== null} onClick={() => input.current?.click()}><RefreshCw data-icon="inline-start" aria-hidden="true" />Elegir otro archivo</Button>
              {step.kind === "review" && <Button type="button" variant="outline" className="min-h-10" disabled={pending !== null} onClick={startCrop}><Crop data-icon="inline-start" aria-hidden="true" />Recortar</Button>}
              {step.kind === "manage" && <Button type="button" variant="ghost" className="min-h-10 text-status-danger hover:text-status-danger" disabled={pending !== null} onClick={() => setConfirming(true)}><Trash2 data-icon="inline-start" aria-hidden="true" />Quitar</Button>}
            </div>
          )}
          {step.kind === "review" && adjust && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold">Ajusta tu logo</p>
              <p className="text-sm text-muted-foreground">Quitamos el margen sobrante. Revisa cómo lo verán los candidatos.</p>
              <Field>
                <FieldLabel id={`${id}-size`}>Tamaño</FieldLabel>
                <Slider aria-labelledby={`${id}-size`} value={[adjust.size]} min={LOGO_SIZE.min} max={LOGO_SIZE.max} step={LOGO_SIZE.step} locale="es-MX" format={{ style: "percent" }} disabled={pending !== null} className="*:min-h-11" onValueChange={next => setAdjust(value => value && { ...value, size: Array.isArray(next) ? next[0] : next })} />
              </Field>
            </div>
          )}
          <CandidatePreviews name={name} logoUrl={previewLogo} logoSize={step.kind === "review" ? adjust?.size : undefined} />
          {step.kind === "preview" && (
            <p className="flex items-start gap-2.5 rounded-2xl bg-muted p-3 text-sm">
              <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span><b className="font-semibold">Solo la persona dueña de la cuenta puede cambiar el logo.</b><br /><span className="text-muted-foreground">Si hace falta otro, pídeselo a la persona dueña de la cuenta.</span></span>
            </p>
          )}
        </div>
      )}
      {step.kind === "crop" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold">Recortar (opcional)</p>
          <div style={{ background: "repeating-conic-gradient(#F1EEF7 0 25%, #FFFFFF 0 50%) 0 0 / 16px 16px" }} className="relative h-[min(45dvh,280px)] overflow-hidden rounded-xl ring-1 ring-border">
            <Cropper image={step.draft.url} crop={crop} zoom={zoom} aspect={step.draft.width / step.draft.height} keyboardStep={10} objectFit="contain"
              onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_percent: CropArea, pixels: CropArea) => setArea(pixels)} />
          </div>
          <Field>
            <FieldLabel id={`${id}-zoom`}>Zoom</FieldLabel>
            <Slider aria-labelledby={`${id}-zoom`} value={[zoom]} min={1} max={3} step={0.05} className="py-3" onValueChange={next => setZoom(Array.isArray(next) ? next[0] : next)} />
          </Field>
          <p className="text-xs text-muted-foreground">Arrastra para encuadrar; usa las flechas del teclado para mover la imagen. El recorte se aplica en todo tu sitio.</p>
          {cropError && <LogoAlert title="No se recortó." detail={cropError} />}
        </div>
      )}
    </div>
  );

  const footer = (
    <SheetFooter className="flex-row flex-wrap items-center justify-end gap-2 border-t px-4 py-3 md:px-6">
      {step.kind === "pick" && <DialogClose render={<Button type="button" variant="outline" className={footerButton} />}>Cancelar</DialogClose>}
      {step.kind === "uploading" && <>
        <span className="min-w-0 flex-1 text-xs text-muted-foreground max-md:basis-full">Puedes guardar al terminar la subida.</span>
        <Button type="button" variant="outline" className={footerButton} onClick={cancelUpload}>Cancelar subida</Button>
        <Button type="button" className={footerButton} disabled>Guardar logo</Button>
      </>}
      {step.kind === "failed" && <>
        <Button type="button" variant="outline" className={footerButton} onClick={() => input.current?.click()}>Elegir otro archivo</Button>
        <Button type="button" className={footerButton} onClick={() => void send(step.draft)}><RefreshCw data-icon="inline-start" aria-hidden="true" />Reintentar</Button>
      </>}
      {step.kind === "review" && <>
        {saveFailed && <span className="min-w-0 flex-1 max-md:basis-full"><ActionStatus id={`${id}-save-status`} tone="error" text="No se guardó · ver aviso" /></span>}
        <Button type="button" variant="outline" className={footerButton} disabled={pending !== null} onClick={close}>Descartar</Button>
        <Button type="button" className={footerButton} disabled={pending !== null} aria-busy={pending === "save"} aria-describedby={saveFailed ? `${id}-save-status` : undefined} onClick={() => void saveAdjusted()}>
          {pending === "save" ? <Spinner data-icon="inline-start" aria-hidden="true" /> : <Check data-icon="inline-start" aria-hidden="true" />}{pending === "save" ? "Guardando…" : "Usar este logo"}
        </Button>
      </>}
      {step.kind === "crop" && <>
        <Button type="button" variant="outline" className={footerButton} onClick={leaveCrop}>Cancelar</Button>
        <Button type="button" className={footerButton} disabled={!area} onClick={() => void saveCrop()}>Guardar recorte</Button>
      </>}
      {(step.kind === "manage" || step.kind === "preview") && <DialogClose render={<Button type="button" variant="outline" className={footerButton} disabled={pending !== null} />}>Cerrar</DialogClose>}
    </SheetFooter>
  );

  const actionLabel = readOnly ? "Ver vista previa" : logo ? "Cambiar logo" : "Subir logo";
  return (
    <section ref={section} id={COMPANY_LOGO_ANCHOR} tabIndex={-1} aria-labelledby={`${id}-heading`} data-highlighted={highlighted || undefined}
      className="scroll-mt-24 rounded-[1.25rem] outline-none transition-shadow motion-reduce:transition-none data-highlighted:ring-3 data-highlighted:ring-ring/40 focus-visible:pf-focus-outline">
      <h2 id={`${id}-heading`} className="px-2 pb-2 font-heading text-xs font-semibold tracking-wide text-muted-foreground">Logo de la empresa</h2>
      <Card data-logo-row="" data-dragging={dragging || undefined} {...rowDrop}
        className="gap-1 px-4 py-4 transition-colors duration-150 motion-reduce:transition-none md:px-5 data-dragging:bg-primary/9 data-dragging:ring-2 data-dragging:ring-selection">
        {/* Phones stack the tile above the text, so a wide wordmark never squeezes the title, badge and status; one row from md. */}
        <div className="flex gap-3 max-md:flex-col max-md:items-start md:flex-row md:flex-nowrap md:items-center md:gap-4">
          {dragging
            ? <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-2xl bg-selection text-selection-foreground [&_svg]:size-6"><Upload /></span>
            : <CompanyLogoTile name={name} logoUrl={logo} size="row" shape="auto" alt={`Logo actual de ${name}`} />}
          {/* The text column also holds the inline result, so it lines up with the title whatever the tile width. */}
          <div data-logo-text="" className="flex min-w-0 flex-col gap-1 max-md:w-full md:flex-1">
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm font-medium">
              Logo de la empresa
              {readOnly ? <Badge variant="neutral"><Lock aria-hidden="true" />Solo lectura</Badge>
                : logo ? <Badge variant="success" dot>Listo para publicar</Badge> : <Badge variant="review" dot>Necesario para publicar</Badge>}
            </p>
            <p id={`${id}-meta`} className="text-xs leading-4 text-muted-foreground">
              {dragging ? <><b className="font-semibold text-foreground">Suelta el archivo</b> para revisarlo antes de guardarlo.</>
                : readOnly ? <>{logo ? "Aparece en tu sitio de empleo y en tus vacantes." : "Tu empresa aún no tiene logo."} Solo la persona dueña de la cuenta puede cambiarlo.</>
                  : logo ? "Aparece en tu sitio de empleo y en tus vacantes."
                    : "Aparece en el encabezado de tu sitio de empleo y en tus vacantes. Lo necesitas para publicar el sitio."}
            </p>
            {result && (
              <div className="pt-1">
                <ActionStatus id={`${id}-status`} tone="success" text={result === "saved" ? "Logo guardado. Ya puedes publicar tu sitio de empleo." : "Logo quitado. Sube otro antes de volver a publicar tu sitio."}
                  action={result === "saved" ? <Link href="/empresa/sitio" className="inline-flex min-h-10 items-center font-medium text-primary-text underline-offset-4 hover:underline">Ir al sitio de empleo</Link> : undefined} />
              </div>
            )}
          </div>
          {(!readOnly || logo) && (
            <Button ref={opener} type="button" variant={!readOnly && !logo ? "default" : "outline"} className="min-h-10 max-md:min-h-11 max-md:w-full" aria-describedby={`${id}-meta`} onClick={openFromRow}>
              {readOnly ? <Eye data-icon="inline-start" aria-hidden="true" /> : !logo && <Upload data-icon="inline-start" aria-hidden="true" />}{actionLabel}
            </Button>
          )}
        </div>
      </Card>

      {/* One Base UI dialog, two presentations: a floating side sheet from the tablet up, a bottom sheet on phones. */}
      <Dialog open={openSheet} onOpenChange={(next, details) => {
        if (next) return;
        if (busy.current) { details.cancel(); return; }
        // Escape steps back from the optional crop instead of discarding the upload.
        if (step.kind === "crop" && details.reason === "escape-key") { details.cancel(); leaveCrop(); return; }
        // Escape, ✕ and the backdrop never throw away an uploaded, unsaved logo without asking («Descartar» is explicit).
        if (step.kind === "review" || step.kind === "crop") { details.cancel(); setDiscarding(true); return; }
        close();
      }}>
        <SheetContent side={isMobile ? "bottom" : "right"} showCloseButton={false} finalFocus={opener} onPaste={onPaste}
          className={cn("gap-0 motion-reduce:transition-none", isMobile ? "max-h-[min(46rem,calc(100dvh-1rem))]" : "sm:max-w-md!")}>
          {isMobile && <span aria-hidden="true" className="mx-auto mt-2 h-1 w-10 rounded-full bg-border" />}
          <SheetHeader className="relative gap-1 px-4 pt-4 pb-3 pr-16 md:px-6 md:pt-6">
            <SheetTitle>Logo de la empresa</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
            {stepNumber && <LogoSteps current={stepNumber as 1 | 2} />}
            <DialogClose render={<Button type="button" variant="ghost" size="icon" aria-label="Cerrar" disabled={pending !== null} className="absolute top-4 right-4 size-10 bg-secondary" />}><X aria-hidden="true" /></DialogClose>
          </SheetHeader>
          {body}
          {footer}
          <AlertDialog open={confirming} onOpenChange={next => { if (pending !== "remove") setConfirming(next); }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Quitar el logo?</AlertDialogTitle>
                <AlertDialogDescription>{`Los candidatos verán las iniciales «${initials}» en tu sitio de empleo y en tus vacantes. ${removeConsequence}`}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-10" disabled={pending === "remove"}>Conservar logo</AlertDialogCancel>
                <Button type="button" variant="destructive" className="min-h-10" disabled={pending === "remove"} aria-busy={pending === "remove"} onClick={() => void remove()}>
                  {pending === "remove" ? <Spinner data-icon="inline-start" aria-hidden="true" /> : <Trash2 data-icon="inline-start" aria-hidden="true" />}{pending === "remove" ? "Quitando…" : "Quitar logo"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <AlertDialog open={discarding} onOpenChange={setDiscarding}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Descartar el logo sin guardar?</AlertDialogTitle>
                <AlertDialogDescription>{`El logo que subiste no se guardará. ${logo ? "Tu logo actual no cambia." : "Tu empresa seguirá sin logo."}`}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-10">Seguir revisando</AlertDialogCancel>
                <Button type="button" variant="destructive" className="min-h-10" onClick={close}><Trash2 data-icon="inline-start" aria-hidden="true" />Descartar logo</Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </SheetContent>
      </Dialog>
    </section>
  );
}
