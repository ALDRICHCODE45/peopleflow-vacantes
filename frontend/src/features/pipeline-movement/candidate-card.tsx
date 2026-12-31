"use client";
import { MemberFace } from "@/features/avatars/ui/member-face";
import { accentAvatar } from "@/lib/accent";
import type { RefObject } from "react";
import { useDraggable } from "@dnd-kit/core";
import { CalendarPlus, ArrowRight, CircleX, Clock3, GripVertical, History, MailWarning, MessageSquare, type LucideIcon, Send } from "lucide-react";
import { cn } from "cn";
import { ActionStatus } from "@/components/feedback/action-status";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { answererOf } from "@/features/approvals/ui/request-block";
import { givenName } from "@/features/client-portal/model";
import { cannotSend } from "@/features/client-submissions/compose";
import { useSubmissions } from "@/features/client-submissions/state";
import { ClientStatus, SeenByClient, SendSelection } from "@/features/client-submissions/ui/board-pieces";
import { CardInterview } from "@/features/interviews/board/pieces";
import { useVacancyInterviews } from "@/features/interviews/board/state";
import { PsychometricCardStatus } from "@/features/psychometrics/card/status";
import { ChecklistFit, ChecklistSelection } from "@/features/vacancy-checklist/board/ui";
import { isReplacementAware } from "@/features/vacancy-lifecycle/replacement-state";
import type { Notice } from "./board-feedback";
import { MovementDate } from "./board-states";
import { CandidateMenu } from "./candidate-menu";
import { departureOffer, isActiveHire, leftPlacement, type LateActions } from "./departure";
import { DepartureConfirm } from "./departure-confirm";
import { discardGroupLabel, discardReasonLabel } from "./discard-text";
import { isBackwardMove } from "./helpers";
import type { Board, Participation } from "./model";
import { candidateHint, Hint, initials } from "./pipeline-presentation";
import { isInProcess, substateName } from "./substates";
import { daysSince, stayText, turnOf, type Turn } from "./turn";

const ICONS: Readonly<Record<Turn["kind"], LucideIcon>> = { answer: MessageSquare, move: ArrowRight, undelivered: MailWarning, declined: CircleX, late: Clock3, send: Send, stale: Clock3, schedule: CalendarPlus };

/**
 * One candidate on the board (`design/board-card/02-te-toca-a-ti.html`). What needs the recruiter is big, says why and
 * has its one button; what waits for somebody else is a quiet line. Draggable board-card exception (§14.3).
 */
export function CandidateCard({ item, targets, disabled, pending, notice, onMove, onDetail, onDisposition, onSubstate, board, suppressClick, late, configHref }: {
  item: Participation; targets: Board["stages"]; disabled: boolean; pending: boolean; notice?: Notice; late?: LateActions;
  onMove: (id: string, target: string) => void; onDetail: (id: string, tab?: string) => void; onDisposition: (id: string, kind: "discard" | "recover") => void;
  onSubstate?: (id: string, substateId: string | null) => void; board: Board; suppressClick: RefObject<boolean>; configHref?: string;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: item.id, disabled: disabled || !!item.discard, attributes: { roleDescription: "Tarjeta de candidato" },
  });
  const submissions = useSubmissions();
  const submission = submissions?.latest.get(item.id);
  const asked = turnOf(item, board, submission), interviews = useVacancyInterviews();
  // Somebody with an interview pending is not waiting for nobody.
  const turn = (asked?.kind === "stale" || asked?.kind === "schedule") && interviews?.nextOf(item.id) || asked?.kind === "schedule" && !interviews || asked?.kind === "send" && !submissions?.enabled ? null : asked;
  const error = notice && notice.tone !== "success" ? notice : undefined;
  const statusId = error ? `move-status-${item.id}` : undefined;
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

  const name = item.candidate.full_name;
  // Frozen at application (T13).
  const title = item.profile.professional_title || null;
  const titleId = title ? `candidate-title-${item.id}` : undefined;
  const stay = stayText(daysSince(item.moved_at));
  const quiet = submission && submission.status !== "withdrawn" && !item.discard && !item.seen_by_client;
  const face = <Avatar aria-hidden="true" className="size-8 shrink-0"><AvatarFallback className="bg-secondary text-xs font-medium text-muted-foreground">{initials(name)}</AvatarFallback></Avatar>;
  const TurnIcon = turn && ICONS[turn.kind];

  return <Card ref={setNodeRef} id={`candidate-card-${item.id}`} tabIndex={-1} size="sm" aria-busy={pending} data-turn={turn?.kind} className={cn("pf-candidate-card group/candidate cursor-pointer gap-2.5 rounded-xl p-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", (isDragging || pending) && "opacity-55", unsustained && "bg-status-review/5 [--muted-foreground:color-mix(in_oklab,var(--foreground)_80%,var(--card))]", submissions?.selecting && submissions.selection.includes(item.id) && "outline-2 outline-primary outline-solid")}
    onClick={event => {
      if (suppressClick.current || (event.target as HTMLElement).closest("button,a,[role='menu'],[role='checkbox'],[data-slot='popover-content']")) return;
      if (submissions?.selecting) { if (cannotSend(item, board, submission) === null) submissions.toggle(item.id); return; }
      onDetail(item.id);
    }}>
    {turn && TurnIcon && <p data-turn-text="" className="flex items-start gap-1.5 text-xs leading-4 font-semibold text-primary-text"><TurnIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />{turn.text}</p>}
    <CardHeader className="items-start gap-2 px-0">
      <div className="flex min-w-0 items-start gap-2.5">
        {item.discard || finished ? face
          // The face is the handle: it turns into a grip under the pointer, and says so in a corner where there is none.
          : <Button type="button" variant="ghost" size="icon" ref={setActivatorNodeRef} {...attributes} {...listeners} disabled={disabled} id={`candidate-drag-${item.id}`} aria-label={`Arrastrar ${name}`} aria-describedby={statusId}
              className="group/grip relative -m-1 size-10 shrink-0 cursor-grab touch-none rounded-full p-0 hover:bg-transparent active:cursor-grabbing">
              <span className="transition-opacity motion-reduce:transition-none pointer-fine:group-hover/candidate:opacity-0 group-focus-visible/grip:opacity-0">{face}</span>
              <GripVertical aria-hidden="true" className="absolute inset-0 m-auto size-4 text-muted-foreground opacity-0 transition-opacity motion-reduce:transition-none pointer-fine:group-hover/candidate:opacity-100 group-focus-visible/grip:opacity-100" />
              <span aria-hidden="true" className="absolute right-0 bottom-0 grid size-4 place-items-center rounded-full bg-card text-muted-foreground pointer-fine:hidden"><GripVertical className="size-3" /></span>
            </Button>}
        <div className="min-w-0 flex-1">
          <CardTitle className="text-sm font-medium"><Hint text={candidateHint(name, title)}><Button type="button" variant="ghost" className="h-auto w-full justify-start border-0 p-0 text-left whitespace-normal hover:bg-transparent"
            id={`candidate-detail-${item.id}`} aria-label={`Ver detalle de ${name}`} aria-describedby={titleId} onClick={() => onDetail(item.id)}><span className={cn("line-clamp-2 text-sm leading-5 break-words", turn ? "font-semibold" : "font-medium")}>{name}</span></Button></Hint></CardTitle>
          {turn ? title && <p id={titleId} data-candidate-title="" title={title} className="truncate text-xs leading-4 text-muted-foreground">{title}</p>
            : quiet ? <><span id={titleId} className="sr-only">{title}</span><ClientStatus item={item} board={board} /></>
            : <p className="truncate text-xs leading-4 text-muted-foreground"><span title="En esta etapa">{stay}</span>{title && <> · <span id={titleId} data-candidate-title="" title={title}>{title}</span></>}</p>}
        </div>
      </div>
      <CardAction className="row-span-1 -my-1 -mr-1.5 flex items-center gap-1"><ChecklistSelection item={item} /><SendSelection item={item} board={board} /><span className="relative flex"><CandidateMenu item={item} board={board} targets={targets} isBackward={stage => isBackwardMove(board, item, stage)} disabled={menuDisabled} pending={pending} describedBy={statusId} onMove={onMove} onDetail={onDetail} onDisposition={onDisposition} onSubstate={isInProcess(board, item) ? onSubstate : undefined} substates={board.substates} configHref={configHref} finished={lateOnly} leave={leave} start={start} />
        {confirming && <DepartureConfirm item={item} board={board} pending={confirming.pending} onConfirm={confirming.confirm} onCancel={confirming.cancel} />}</span></CardAction>
    </CardHeader>
    <CardContent className="flex flex-col gap-2 px-0 text-xs text-muted-foreground empty:hidden">
      {typeof item.carried_from_participation_id === "string" && <Hint text="Retomado de un proceso anterior"><Badge variant="neutral" className="w-fit"><History aria-hidden="true" />Retomado</Badge></Hint>}
      {item.approval && !turn && !item.discard && <p data-approval={item.approval.status} className={cn("flex items-start gap-1.5 leading-4", item.approval.late && "font-medium text-status-review")}>{(item.approval.status === "waiting" ? item.approval.answerer_name : item.approval.answered_by_name) ? <MemberFace name={(item.approval.status === "waiting" ? item.approval.answerer_name : item.approval.answered_by_name)!} className="-my-0.5 size-5" fallbackClassName={cn("text-[8px]", accentAvatar)} /> : <Clock3 aria-hidden="true" className="mt-px size-3.5 shrink-0" />}{item.approval.status === "waiting" ? `Espera a ${answererOf(item)}${item.approval.late ? ", ya se pasó de tiempo" : ""}` : `${givenName(item.approval.answered_by_name ?? "El encargado")} ya contestó`}</p>}
      <SeenByClient item={item} board={board} />
      {!item.discard && <CardInterview item={item} />}
      <ChecklistFit item={item} bare={!turn} />
      <PsychometricCardStatus participationId={item.id} />
      {isInProcess(board, item) && item.substate_id !== null && <Badge variant="secondary" className="max-w-full" title={substateName(board, item.substate_id)}><span className="truncate">{substateName(board, item.substate_id)}</span></Badge>}
      {item.discard && (unsustained ? <div className="flex min-w-0 flex-col items-start gap-1.5"><Badge variant="review" dot>No se sostuvo</Badge><p>se fue el <MovementDate value={credit?.leftAt ?? fallen?.leftAt ?? item.discard.discarded_at} compact /></p></div> : <div className="flex min-w-0 flex-col items-start gap-1.5"><Badge variant="danger" className="h-auto whitespace-normal">{discardReasonLabel(item.discard.reason)}</Badge><p>{discardGroupLabel(item.discard.reason)}</p></div>)}
    </CardContent>
    {turn && <CardFooter className="justify-between gap-2 px-0"><span title={turn.detail} className="line-clamp-3 min-w-0 text-xs text-pretty break-words text-muted-foreground">{turn.detail}</span>
      {turn.action === "Mover" && targets.length > 0
        ? <CandidateMenu item={item} targets={targets} isBackward={stage => isBackwardMove(board, item, stage)} full="card" disabled={disabled} onMove={onMove} onDetail={onDetail} onDisposition={onDisposition} />
        : <Button type="button" className="h-9 shrink-0 pointer-coarse:h-11" disabled={pending} aria-label={`${turn.action} a ${name}`} onClick={() => turn.kind === "send" ? submissions?.compose([item.id]) : turn.kind === "schedule" ? void interviews?.schedule(item) : onDetail(item.id, turn.kind === "stale" || item.approval || item.team_declined ? undefined : "client")}>{turn.action === "Mover" ? "Revisar" : turn.action}</Button>}</CardFooter>}
    {error && <div className="pf-card-error"><ActionStatus id={`move-status-${item.id}`} tone={error.tone} text={error.text} /></div>}
  </Card>;
}
