"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { BriefcaseBusiness, CalendarDays, CircleCheckBig, Flag, Target } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { loadDeliveryStatusAction } from "@/features/jobs/drafts/pipeline/delivery-actions";
import type { Delivery } from "@/features/jobs/drafts/pipeline/delivery-model";
import { remainingCopy, type DeliveryStatus } from "@/features/jobs/drafts/pipeline/fulfillment-model";
import type { Management } from "@/features/jobs/drafts/pipeline/management-model";
import { DraftLeaveGuard } from "@/features/jobs/drafts/ui/draft-leave-guard";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { CommitmentDialog } from "../delivery-config/commitment-dialog";
import { DeliveryDateField, formatCommitmentDate } from "../delivery-config/date-field";
import { recoveryLabels, savedNotice as deliverySaved, type PipelineNotice } from "../delivery-config/feedback";
import { DeliveryCommitmentDate, FulfilledDelivery, FulfillmentCandidates } from "../delivery-config/fulfillment-view";
import { useDelivery } from "../delivery-config/use-delivery";
import { ManagementDateField, TargetCloseDateField } from "../management-config/date-field";
import { savedNotice as managementSaved } from "../management-config/feedback";
import { useManagement } from "../management-config/use-management";
import { ChangeBar } from "../vacancy-config/change-bar";
import { ConfigReadOnlyNotice } from "../vacancy-config/lifecycle";
import { useFactsOf } from "../vacancy-config/section-facts";
import { businessDaysTo } from "./dates";
import { Stepper } from "./stepper";
import { Timeline } from "./timeline";
import { together } from "@/lib/reads/together";

const NONE = "undefined", LEAVE = { title: "¿Salir sin guardar?", description: "Lo que cambiaste en la entrega y las plazas se perderá.", cancelLabel: "Seguir aquí", confirmLabel: "Salir sin guardar" };
export type CommitmentProps = { draftId: string; delivery: Delivery; deliveryEtag: string; stages: { id: string; name: string }[]; management: Management; managementEtag: string; lifecycle?: Lifecycle;
  /** Where the title of the section puts what is not saved. Without it, the bar goes on top. */ head?: (actions: ReactNode) => ReactNode };

/** What was promised and by when: the delivery and what was asked for, in sentences. Two savings underneath, one for whoever looks at it. */
export function CommitmentPage({ draftId, delivery, deliveryEtag, stages, management, managementEtag, lifecycle, head }: CommitmentProps) {
  const d = useDelivery({ draftId, delivery, etag: deliveryEtag, stages, lifecycle }), m = useManagement({ draftId, management, etag: managementEtag, lifecycle });
  const [status, setStatus] = useState<DeliveryStatus | null>(null), saved = d.state.baseline;
  // How many were delivered is only known by whoever counts them, and only of a published vacancy.
  useEffect(() => {
    let live = true;
    if (d.published && !d.done) void Promise.resolve(together(loadDeliveryStatusAction, draftId)).then(result => { if (live) setStatus(result?.ok ? result.status : null); }, () => {});
    return () => { live = false; };
  }, [draftId, d.published, d.done, d.etag]);
  // The card of the section says the delivery: whatever saved it, also a new date.
  useFactsOf(d.etag);
  const readOnly = d.readOnly || m.readOnly, saving = d.pending === "save" || m.pending === "save", count = d.changes + m.changes;
  async function save() {
    // Nothing is sent while something written cannot be: half a saving is harder to understand than none.
    const first = !d.dirty || d.check(), second = !m.dirty || m.check(!first);
    if (!first || !second) return;
    const asked = await m.persist({ quiet: true }), delivered = await d.persist({ quiet: true });
    const good = [asked, delivered].filter(outcome => outcome === "saved").length;
    if (good === 2) notifyActionResult({ key: "commitment-save", type: "success", title: "Cambios guardados", description: "La entrega y lo que te pidieron quedaron guardados." });
    else if (good === 1) { const { title, description } = asked === "saved" ? managementSaved : deliverySaved; notifyActionResult({ key: asked === "saved" ? "management-save" : "delivery-save", type: "success", title, description }); }
  }
  const bar = readOnly ? null : <ChangeBar count={count} saving={saving} busy={d.pending !== null || m.pending !== null || d.confirmation !== null} saveRef={d.saveButton} describedBy={[d.notice && "delivery-save-status", m.notice && "management-save-status"].filter(Boolean).join(" ") || undefined} onDiscard={() => { d.discard(); m.discard(); }} onSave={() => void save()} />;
  const { today } = d.state.calendar, date = d.state.commitmentDate;
  const days = !date || d.done ? null : date >= today ? businessDaysTo(today, date, d.state.calendar.nonBusinessDates) : status?.commitment_date === date ? status.business_days_remaining : null;
  const left = days !== null ? { text: remainingCopy(days).toLowerCase(), late: days < 0 } : date && date < today && !d.done ? { text: "la entrega ya venció", late: true } : null;
  const options = [{ value: NONE, label: "Sin definir" }, ...stages.map(({ id, name }) => ({ value: id, label: name }))], off = d.pending !== null || d.confirmation !== null;
  return <>
    {head ? head(bar) : bar && <div className="flex justify-end">{bar}</div>}
    {readOnly && <ConfigReadOnlyNotice />}
    <Timeline today={today} requested={m.state.requestDate} delivery={date} close={m.state.targetCloseDate} left={left} />
    {d.done && <FulfilledDelivery draftId={draftId} message={d.notice?.text} />}
    <div className="@container"><div className="grid gap-4 @3xl:grid-cols-2">
      {!d.done && <Sheet id="delivery" icon={Flag} title="Tu entrega" aside={status ? `Llevas ${status.delivered} de ${status.target}` : !d.published && [saved.targetQuantity, saved.commitmentDate, saved.cutoffStageId].includes(null) ? "Hace falta para publicar" : null} notice={d.notice} dirty={d.dirty} pending={d.pending} onRecover={mode => void d.recover(mode)} link={d.statusLink}>
        <Line>Entregas<Stepper id="delivery-target" label="Objetivo de entrega" one="Un candidato" value={d.state.targetText} max={d.state.limits.maxTargetQuantity} disabled={off} invalid={!!d.targetMessage} describedBy={`delivery-target-description${d.targetMessage ? " delivery-target-error" : ""}`} onChange={d.setTarget} onLeave={d.leaveTarget} />{d.state.targetText.trim() === "1" ? "candidato" : "candidatos"}
          <Wrong id="delivery-target-error" text={d.targetMessage} /><span id="delivery-target-description" className="sr-only">Cuántos candidatos distintos tienes que entregar (1 a {d.state.limits.maxTargetQuantity}).</span></Line>
        <Line>a más tardar el{d.published ? <><strong aria-label="Fecha compromiso" role="group" className="font-semibold">{saved.commitmentDate ? <time dateTime={saved.commitmentDate}>{formatCommitmentDate(saved.commitmentDate)}</time> : "Sin definir"}</strong>
          <Button ref={d.renegotiateButton} type="button" variant="outline" className="h-11 md:h-10" disabled={off} onClick={d.askRenegotiation}>Renegociar fecha</Button></>
          : <DeliveryDateField inline state={d.state} disabled={off} error={d.dateError} onChange={d.setDate} />}</Line>
        <Line>y cuentan al llegar a<label htmlFor="delivery-cutoff" className="sr-only">Columna de corte</label>
          <Select items={options} value={d.state.cutoffStageId ?? NONE} disabled={off} onValueChange={value => d.setCutoff(value === NONE ? null : value)}>
            <SelectTrigger id="delivery-cutoff" aria-invalid={!!d.cutoffMessage} aria-describedby={`delivery-cutoff-description${d.cutoffMessage ? " delivery-cutoff-error" : ""}`} className="w-auto max-w-full rounded-xl px-3 text-base font-semibold data-[size=default]:h-11 md:data-[size=default]:h-10"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>{options.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
          </Select><Wrong id="delivery-cutoff-error" text={d.cutoffMessage} /><span id="delivery-cutoff-description" className="sr-only">Un candidato cuenta como entregado cuando llega a esta columna.</span></Line>
      </Sheet>}
      <Sheet id="management" icon={BriefcaseBusiness} title="Lo que te pidieron" aside={!d.published && [m.state.baseline.hiringHeadcount, m.state.baseline.requestDate].includes(null) ? "Hace falta para publicar" : "Solo lo ve tu equipo"} notice={m.notice} dirty={m.dirty} pending={m.pending} onRecover={mode => void m.recover(mode)} link={m.statusLink}>
        <Line>Contratar a<Stepper id="management-headcount" label="Plazas a cubrir" one="Una persona" value={m.state.headcountText} max={m.state.limits.maxHiringHeadcount} disabled={m.pending !== null} invalid={!!m.headcountMessage} describedBy={`management-headcount-description${m.headcountMessage ? " management-headcount-error" : ""}`} onChange={m.setHeadcount} onLeave={m.leaveHeadcount} />{m.state.headcountText.trim() === "1" ? "persona" : "personas"}
          <Wrong id="management-headcount-error" text={m.headcountMessage} /><span id="management-headcount-description" className="sr-only">Cuántas personas hay que contratar (1 a {m.state.limits.maxHiringHeadcount}). Es independiente del objetivo de entrega.</span></Line>
        <Line>te lo pidieron el<ManagementDateField inline state={m.state} disabled={m.pending !== null} error={m.errors.requestDate} onChange={m.setRequested} /></Line>
        <Line>y se espera cerrar el<TargetCloseDateField inline state={m.state} disabled={m.pending !== null} error={m.targetError} onChange={m.setClose} /></Line>
      </Sheet>
    </div></div>
    {/* The bar of a phone is fixed: this is the height it covers. */}
    {count > 0 && !readOnly && <div aria-hidden="true" className="h-16 md:hidden" />}
    {!readOnly && <DraftLeaveGuard dirty={count > 0} prompt={LEAVE} />}
    {!readOnly && d.renegotiation && <CommitmentDialog draftId={draftId} state={d.state} etag={d.etag} finalFocus={d.renegotiateButton} onClose={d.closeRenegotiation} onPendingChange={d.renegotiating} onFinished={d.finished} onReloaded={d.reloaded} onSaved={d.renegotiated} />}
    <ConfirmActionDialog open={!readOnly && !!d.confirmation} finalFocus={d.saveButton} onOpenChange={open => { if (!open) d.closeConfirmation(); }} icon={CircleCheckBig} title="¿Guardar y cumplir la entrega?" description="Con este cambio la entrega queda cumplida y su configuración se congela."
      confirmLabel="Guardar y cumplir" pendingLabel="Guardando…" pending={d.pending !== null} onConfirm={() => void d.persist({ confirmed: true })}>
      {d.confirmation && <>
        <div className="flex flex-col gap-4"><dl className="grid gap-3 sm:grid-cols-2">
          <Fact icon={Target} name="Objetivo de entrega">{d.confirmation.preview.delivered} de {d.confirmation.preview.target} candidatos</Fact>
          <Fact icon={Flag} name="Columna de corte">{stages.find(({ id }) => id === d.confirmation?.snapshot.editor.cutoffStageId)?.name ?? "Sin definir"}</Fact>
          <Fact icon={CalendarDays} name="Fecha compromiso"><DeliveryCommitmentDate value={d.confirmation.snapshot.editor.commitmentDate} /></Fact>
        </dl><FulfillmentCandidates candidates={d.confirmation.preview.candidates} /></div>
        {d.notice && <ActionStatus id="delivery-confirm-status" tone={d.notice.tone} text={d.notice.text} />}
      </>}
    </ConfirmActionDialog>
  </>;
}

const Line = ({ children }: { children: ReactNode }) => <div className="flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1.5 text-base">{children}</div>;
const Wrong = ({ id, text }: { id: string; text?: string }) => text ? <FieldError id={id} className="basis-full">{text}</FieldError> : null;
const Fact = ({ icon: Icon, name, children }: { icon: typeof Flag; name: string; children: ReactNode }) => <div><dt className="flex items-center gap-2 text-xs text-muted-foreground"><Icon aria-hidden="true" className="size-3.5" />{name}</dt><dd>{children}</dd></div>;

/** One of the two things that are saved: its sentences, and how its last saving ended with what can be done about it. */
function Sheet({ id, icon: Icon, title, aside, notice, dirty, pending, onRecover, link, children }: { id: string; icon: typeof Flag; title: string; aside: string | null; notice: PipelineNotice | null; dirty: boolean; pending: string | null; onRecover: (mode: "reload" | "check") => void; link: RefObject<HTMLAnchorElement | null>; children: ReactNode }) {
  const recovery = notice?.recovery, old = dirty && notice?.text === "Guardado";
  return <section aria-labelledby={`${id}-heading`} className="flex min-w-0 flex-col gap-2 rounded-2xl bg-card p-5 ring-1 ring-border">
    <header className="mb-1 flex flex-wrap items-center gap-x-2.5"><Icon aria-hidden="true" className="size-5 text-primary-text" /><h3 id={`${id}-heading`} className="mr-auto font-heading text-base font-semibold">{title}</h3>{aside && <p className="text-[13px] text-muted-foreground">{aside}</p>}</header>
    {children}
    {notice && !old && <ActionStatus id={`${id}-save-status`} tone={notice.tone} text={notice.text} action={recovery ? <Button type="button" variant="outline" className="min-h-10" disabled={pending !== null} onClick={() => onRecover(recovery)}>{pending === recovery && <Spinner aria-hidden="true" data-icon="inline-start" />}{recoveryLabels[recovery]}</Button>
      : notice.link ? <Button nativeButton={false} role="link" variant="outline" className="min-h-10" render={<Link ref={link} href={notice.link.href} target="_blank" rel="noopener noreferrer" />}>{notice.link.title}</Button> : undefined} />}
  </section>;
}
