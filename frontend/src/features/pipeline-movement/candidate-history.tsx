"use client";
import { MemberFace } from "@/features/avatars/ui/member-face";
import { accentAvatar } from "@/lib/accent";
import { forwardRef, useRef, useState } from "react";
import { Check, CircleMinus, History as HistoryIcon, RotateCcw, Undo2, UserRoundX, Zap } from "lucide-react";
import { cn } from "cn";
import { notifyActionResult } from "@/components/feedback/notify";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Spinner } from "@/components/ui/spinner";
import { whyNot } from "@/features/approvals/model";
import { undoRunAction } from "@/features/automations/actions";
import { HAPPENED, refusalText } from "@/features/automations/model";
import { reach } from "@/features/clients/reach";
import { givenName } from "@/features/client-portal/model";
import { skippedText } from "@/features/process-locks/model";
import { MovementDate } from "./board-states";
import { discardGroupLabel, discardReasonLabel } from "./discard-text";
import { initials } from "./pipeline-presentation";
import type { History } from "./model";

type HistoryEntry = History["items"][number];
type MoveEntry = Extract<HistoryEntry, { kind: "move" }>;

/** What the system did in this vacancy, told with its reason and, while nothing else happened, its way back. */
type Props = {
  events: HistoryEntry[];
  stageName: (id: string) => string;
  candidateName: string;
  vacancyId: string;
  manual: boolean;
  canUndo: boolean;
  onReload?: () => unknown;
  onSetTab: (tab: string) => void;
};

export function CandidateHistory({ events, stageName, candidateName, vacancyId, manual, canUndo, onReload, onSetTab }: Props) {
  const [undoing, setUndoing] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  async function handleUndo(entry: MoveEntry) {
    if (undoing || !entry.automation) return;
    setUndoing(entry.automation.run_id);
    const result = await reach(undoRunAction(vacancyId, entry.automation.run_id));
    if (result.ok) {
      // The history goes away while it is read again: its tab stays.
      headingRef.current?.closest('[role="dialog"]')?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
      notifyActionResult({ key: "undo-automation", type: "success", title: `${givenName(candidateName)} volvió a «${stageName(entry.from_stage_id!)}»`, description: "No vuelve a pasar en automático por lo mismo." });
    } else notifyActionResult({ key: "undo-automation", type: "error", title: "No se pudo deshacer", description: refusalText(result.code), reference: { ...result.reference, at: new Date().toISOString() } });
    // The board brings the person as they are now, and with that the sheet reads their history again.
    if (result.ok || result.code === "automation_cannot_undo" || result.code === "not_found") await onReload?.();
    setUndoing(null);
  }

  if (!events.length) {
    return (
      <section className="flex flex-col gap-6">
        <SectionTitle ref={headingRef}>{manual ? "Actividad del candidato" : "Actividad de la postulación"}</SectionTitle>
        <SectionEmpty icon={HistoryIcon} tone="empty" title="Todavía no hay actividad registrada" description="Aquí verás los movimientos y cambios de etapa de esta postulación. Mientras tanto, puedes revisar su información en Resumen." primaryAction={{ label: "Ver resumen", onClick: () => onSetTab("summary") }} />
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-6">
      <SectionTitle ref={headingRef}>{manual ? "Actividad del candidato" : "Actividad de la postulación"}</SectionTitle>
      <ol>{events.map((entry, index) => {
        const isAutomation = entry.kind === "move" && entry.automation;
        const isSystemAutomation = isAutomation && entry.actor.kind === "system";
        const showUndo = isSystemAutomation && entry.automation?.can_undo && canUndo;

        return (
          <li key={`${entry.at}-${index}`} className="relative flex gap-4 pb-7 last:pb-0">
            <div className="flex flex-col items-center">
              <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full",
                isSystemAutomation ? "bg-primary text-primary-foreground"
                  : entry.kind === "not_applicable" ? "bg-muted text-muted-foreground"
                  : entry.kind === "discard" ? "bg-status-danger/10 text-status-danger"
                  : entry.kind === "recovery" ? "bg-status-info/10 text-status-info"
                  : "bg-status-success/10 text-status-success"
              )}>
                {isSystemAutomation ? <Zap aria-hidden="true" className="size-3" />
                  : entry.kind === "not_applicable" ? <CircleMinus aria-hidden="true" className="size-3" />
                  : entry.kind === "recovery" ? <RotateCcw aria-hidden="true" className="size-3" />
                  : entry.kind === "discard" ? <UserRoundX aria-hidden="true" className="size-3" />
                  : <Check aria-hidden="true" className="size-3" />}
              </span>
              {index < events.length - 1 && <span aria-hidden="true" className="w-px flex-1 bg-border" />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="break-words text-sm font-medium">
                {entry.kind === "not_applicable" ? `No aplica por cambio de proceso · ${stageName(entry.stage_id)}`
                  : entry.kind === "intake" ? (manual ? "Ingreso manual" : "Postulación recibida")
                  : entry.kind === "discard" ? "Descarte"
                  : entry.kind === "recovery" ? "Recuperación"
                  : entry.kind === "substate" ? `Paso: ${entry.from_substate_name ?? "Sin paso"} → ${entry.to_substate_name ?? "Sin paso"}`
                  : isSystemAutomation ? `Pasó en automático a «${stageName(entry.to_stage_id)}»`
                  : `${entry.from_stage_id ? stageName(entry.from_stage_id) : "Etapa no disponible"} → ${stageName(entry.to_stage_id)}`}
              </p>
              {(entry.kind === "discard" || entry.kind === "recovery") && <p className="text-xs text-muted-foreground">{stageName(entry.from_stage_id)} → {stageName(entry.to_stage_id)}</p>}
              {entry.kind === "discard" && <><p className="text-sm">{discardGroupLabel(entry.reason)} · {discardReasonLabel(entry.reason)}</p><DiscardNotes comment={entry.comment} message={entry.candidate_message} /></>}
              {entry.kind === "intake" && <p className="text-xs text-muted-foreground">Ingreso a {stageName(entry.to_stage_id)}</p>}
              {entry.kind !== "substate" && entry.kind !== "not_applicable" && (entry.hire || entry.departure) && <div className="flex flex-wrap gap-2">{entry.hire && <Badge variant="success">Contratación</Badge>}{entry.departure && <Badge variant="review">Salida de Placement</Badge>}</div>}
              {entry.kind === "move" && entry.skipped && <div className="flex flex-col gap-0.5 rounded-xl bg-muted px-3 py-2 text-sm"><p className="font-medium">{skippedText(entry.skipped)}</p><p className="text-pretty break-words text-muted-foreground">{entry.skipped.reason}</p></div>}
              {isAutomation && entry.automation && HAPPENED[entry.automation.trigger] && (
                <p className="text-xs text-muted-foreground">{HAPPENED[entry.automation.trigger]}</p>
              )}
              {entry.actor.kind === "system"
                ? !isAutomation && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Zap aria-hidden="true" className="size-4 shrink-0 text-primary-text" />{entry.kind === "move" && entry.automation === null ? "Automático" : entry.kind === "move" && entry.team_answer ? `Automático: ${entry.team_answer.by_name} ${entry.team_answer.decision === "approved" ? "dio el visto bueno" : "dijo que no avanza"}` : entry.kind === "move" && entry.client_answer === "rejected" ? "Automático: el cliente dijo que no" : "Automático: el cliente lo aprobó"}</p>
                : <div className="flex items-center gap-2 text-xs text-muted-foreground">{entry.actor.kind === "candidate" ? <Avatar className="size-5 shrink-0"><AvatarFallback className="text-[9px]">{initials(entry.actor.full_name)}</AvatarFallback></Avatar> : <MemberFace name={entry.actor.full_name} className="size-6" fallbackClassName={cn("text-[9px]", accentAvatar)} />}<span>{entry.actor.full_name} · {entry.actor.kind === "candidate" ? "Candidato" : "Reclutador"}</span></div>}
              {entry.kind === "move" && entry.team_answer && whyNot(entry.team_answer.reason_code, entry.team_answer.comment) && <p className="text-sm text-pretty break-words">{whyNot(entry.team_answer.reason_code, entry.team_answer.comment)}</p>}
              <p className="text-xs tabular-nums text-muted-foreground"><MovementDate value={entry.at} withTime /></p>
              {showUndo && (
                <Button type="button" variant="outline" className="min-h-11 self-start touch-manipulation sm:min-h-10" disabled={undoing === entry.automation!.run_id} aria-busy={undoing === entry.automation!.run_id} onClick={() => handleUndo(entry as MoveEntry)}>
                  {undoing === entry.automation!.run_id ? <Spinner aria-hidden="true" data-icon="inline-start" /> : <Undo2 aria-hidden="true" data-icon="inline-start" />}Deshacer
                </Button>
              )}
            </div>
          </li>
        );
      })}</ol>
    </section>
  );
}

const SectionTitle = forwardRef<HTMLHeadingElement, { children: React.ReactNode }>(function SectionTitle({ children }, ref) {
  return <h3 ref={ref} tabIndex={-1} className="text-sm font-semibold text-foreground outline-none">{children}</h3>;
});

export function DiscardNotes({ comment, message, showEmpty = false }: { comment: string | null; message: string | null; showEmpty?: boolean }) {
  return <dl className="flex flex-col gap-4 text-sm">
    {(comment !== null || showEmpty) && <div className="flex flex-col gap-1"><dt className="text-xs text-muted-foreground">Comentario interno</dt><dd className="whitespace-pre-wrap break-words">{comment ?? "Sin comentario interno"}</dd></div>}
    {(message !== null || showEmpty) && <div className="flex flex-col gap-1"><dt className="text-xs text-muted-foreground">Mensaje para el candidato</dt><dd className="whitespace-pre-wrap break-words">{message ?? "Sin mensaje"}</dd></div>}
  </dl>;
}
