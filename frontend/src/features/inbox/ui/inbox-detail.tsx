"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { cn } from "cn";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Inbox as InboxIcon, Mail, Phone, Undo2, UserRoundX } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { dismissActionResult } from "@/components/feedback/notify";
import { SheetActions } from "@/components/feedback/sheet-actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { longDay } from "@/features/client-portal/dates";
import { givenName, initials } from "@/features/client-portal/model";
import { SubmissionsProvider, useSubmissions } from "@/features/client-submissions/state";
import { stageName } from "@/features/client-submissions/ui/board-pieces";
import { ClientTab } from "@/features/client-submissions/ui/client-tab";
import { SendHost } from "@/features/client-submissions/ui/send-host";
import { whyNot } from "@/features/approvals/model";
import { RequestBlock } from "@/features/approvals/ui/request-block";
import { CandidateInterview } from "@/features/interviews/board/pieces";
import { InterviewHost, useVacancyInterviews, VacancyInterviewsProvider } from "@/features/interviews/board/state";
import { RULE_MS } from "@/features/automations/model";
import { useChecklistRule } from "@/features/automations/use-checklist-rule";
import { loadContactsAction } from "@/features/clients/actions";
import type { Contact } from "@/features/clients/model";
import { reach } from "@/features/clients/reach";
import { vacancyPipelineHref } from "@/features/employer-vacancies/model";
import { loadParticipationAction } from "@/features/pipeline-movement/actions";
import { boardErrorCopy } from "@/features/pipeline-movement/board-feedback";
import { CandidateMenu } from "@/features/pipeline-movement/candidate-menu";
import { CandidateSheet } from "@/features/pipeline-movement/candidate-sheet";
import { DispositionDialog } from "@/features/pipeline-movement/disposition-dialog";
import { allowedMoveTargets, isBackwardMove } from "@/features/pipeline-movement/helpers";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { MoveDialog } from "@/features/pipeline-movement/move-dialog";
import { useMovementBoard } from "@/features/pipeline-movement/use-movement-board";
import { InvitationsProvider } from "@/features/psychometrics/sheet/state";
import { ChecklistProvider } from "@/features/vacancy-checklist/board/state";
import { ChecklistFit } from "@/features/vacancy-checklist/board/ui";
import { accentAvatar } from "@/lib/accent";
import { titleOf } from "../copy";
import type { InboxItem } from "../model";
import { isSolved } from "../solved";
import { ApprovalDesk } from "./approval-desk";
import { InterviewMatter, type Settle } from "./interview-matter";
import { Reach } from "./reach";
import { ArrivalMatter, ProposalMatter } from "./rule-matters";
import { SnoozeMenu } from "./snooze-menu";
import { together } from "@/lib/reads/together";

export type DetailProps = {
  item: InboxItem; busy: boolean; /** What comes after this one; null when nothing is left. */ next: InboxItem | null;
  onBack: () => void; onNext: () => void; onSolved: (item: InboxItem) => void; onSnooze: (item: InboxItem, until: Date) => void; onBringBack: (item: InboxItem) => void;
  /** Something asks again, or somebody else changed it: the list is read. */ onAgain: () => void;
  /** It is asked again as something new, that takes the place of this one. */ onReplaced: (item: InboxItem) => void;
};

/** One vacancy at a time: going from one candidate to another of the same vacancy reads nothing again. */
export function InboxDetail(props: DetailProps) {
  // Whoever answers does not open the vacancy: they read only who is sent to them.
  if (props.item.kind === "approval") return <ApprovalDesk key={props.item.id} {...props} />;
  return <Desk key={props.item.vacancy.id} {...props} />;
}

function Desk(props: DetailProps) {
  const vacancyId = props.item.vacancy.id;
  const state = useMovementBoard(vacancyId);
  return <InvitationsProvider vacancyId={vacancyId} movementKey={state.board?.participations.map(item => `${item.id}:${item.stage_id}:${item.moved_at}`).join("|")}>
    <ChecklistProvider vacancyId={vacancyId} readOnly={state.board?.lifecycle.process === "finished"}><SubmissionsProvider vacancyId={vacancyId}><VacancyInterviewsProvider vacancyId={vacancyId} participations={state.board?.participations}><Content {...props} state={state} /></VacancyInterviewsProvider></SubmissionsProvider></ChecklistProvider></InvitationsProvider>;
}

const ASKS_CLIENT: readonly InboxItem["kind"][] = ["undelivered", "overdue", "waiting"];

function Content({ item, busy, next, onBack, onNext, onSolved, onSnooze, onBringBack, onAgain, state }: DetailProps & { state: ReturnType<typeof useMovementBoard> }) {
  const vacancyId = item.vacancy.id;
  const submissions = useSubmissions()!, interviews = useVacancyInterviews();
  const { board } = state;
  useChecklistRule(vacancyId, state, onAgain);
  const [open, setOpen] = useState<{ id: string; tab?: string } | null>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const [bar, setBar] = useState<HTMLElement | null>(null), [settled, setSettled] = useState<{ id: string; said: string | null; quiet?: boolean; undo?: () => void } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { setOpen(null); setSettled(null); body.current?.scrollTo?.({ top: 0 }); if (window.matchMedia("(max-width: 1023px)").matches) heading.current?.focus({ preventScroll: true }); }, [item.id]);

  const known = board !== null && (submissions.overview !== null || submissions.failed);
  const people = item.candidates.map(candidate => ({ candidate, person: board?.participations.find(entry => entry.id === candidate.participation_id), solved: known && !item.done && (isSolved(item, candidate, board, submissions.latest) || item.kind === "stalled" && !!interviews?.nextOf(candidate.participation_id)) }));
  // An interview and a rule say themselves when they are solved; the rest is read in the board.
  const bySaid = settled?.id === item.id;
  const solved = !item.done && (bySaid || known && !state.stale && people.every(entry => entry.solved));
  const { reload } = state, fresh = useRef({ onAgain, reload });
  useEffect(() => { fresh.current = { onAgain, reload }; });
  const settle = useCallback<Settle>((said, how) => {
    setSettled({ id: item.id, said, ...how });
    if (how?.follows) setTimeout(() => { fresh.current.onAgain(); void fresh.current.reload(); }, RULE_MS);
  }, [item.id]);
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (!solved || told.current === item.id) return;
    told.current = item.id;
    // The foot says it, exactly where the toast would cover what comes next.
    for (const { participation_id } of item.candidates) dismissActionResult(`pipeline-move-${participation_id}`);
    onSolved(item);
  }, [solved, item, onSolved]);

  const finished = board?.lifecycle.process === "finished", said = whyNot(item.reason_code, item.text);
  const locked = finished || state.stale || !!state.confirmation || !!state.disposition;
  const lockedFor = (id: string) => locked || state.pending.has(id);
  const single = item.candidates_total === 1 ? people[0] : null;
  const opened = board?.participations.find(entry => entry.id === open?.id);
  const decides = single?.person && !solved && !item.done && (item.kind === "to_move" || item.kind === "declined" || item.kind === "team_declined" || item.kind === "team_approved" || item.kind === "stalled" || item.kind === "interview_next");
  const focusAfter = (id: string) => () => document.getElementById("inbox-solved") ?? document.getElementById(`${opened ? "candidate-sheet-move" : "candidate-move"}-${id}`);

  const dialogs = board && !finished && <>
    <InterviewHost />
    {state.confirmation && <MoveDialog state={state} board={board} finalFocus={focusAfter(state.confirmation.item.id)} onReview={id => { state.closeConfirmation(); setOpen({ id, tab: "checklist" }); }} />}
    {state.disposition && <DispositionDialog key={state.disposition.item.id} disposition={state.disposition} board={board} pending={state.pending.has(state.disposition.item.id)} stale={state.stale} reading={state.reading} notice={state.notices[state.disposition.item.id]} onClose={state.closeDisposition} onConfirm={state.confirmDisposition} finalFocus={focusAfter(state.disposition.item.id)} />}
  </>;

  function content() {
    if (state.failure) {
      const { title, description } = boardErrorCopy(state.failure.reason);
      return <div className="flex flex-col items-start gap-3"><ActionStatus id="inbox-board-failed" tone="error" text={`${title}. ${description}`} /><Button type="button" variant="outline" className="min-h-10" disabled={state.reading} onClick={() => void state.retry()}>{state.reading && <Spinner aria-hidden="true" data-icon="inline-start" />}Reintentar</Button></div>;
    }
    if (!board) return <DetailLoading />;
    const arrival = item.kind === "arrived" && <ArrivalMatter key={item.id} item={item} bar={bar} solved={solved} locked={locked} onSettled={settle} onChanged={() => void state.reload()}
      move={single?.person && <CandidateMenu item={single.person} targets={allowedMoveTargets(board, single.person)} isBackward={stage => isBackwardMove(board, single.person!, stage)} full secondary disabled={lockedFor(single.candidate.participation_id)} pending={state.pending.has(single.candidate.participation_id)} onMove={state.requestMove} onDetail={() => {}} onDisposition={state.requestDisposition} />} />;
    return <>
      {/* The answer is in somebody else's hands: reaching them comes before looking at the candidates again. */}
      {ASKS_CLIENT.includes(item.kind) && item.client && !item.done && <Reviewers key={`who-${item.id}`} item={item} />}
      {/* What has to be done goes over a list that may be long. */}
      {!single && arrival}
      {item.interview ? null : single
        ? <PersonLine name={single.candidate.full_name} person={single.person} board={board} onOpen={() => setOpen({ id: single.candidate.participation_id })}>
          {single.person && !item.done && (item.kind === "stalled" || item.kind === "to_move") && <Standing key={`why-${item.id}`} vacancyId={vacancyId} person={single.person} disabled={finished || lockedFor(single.candidate.participation_id)}
            why={item.kind === "stalled" ? `Está en ${item.stage?.name ?? "esta etapa"} desde el ${longDay(item.at, Intl.DateTimeFormat().resolvedOptions().timeZone)} y no se ha movido.` : null} />}</PersonLine>
        : <section className="flex flex-col gap-2.5"><h3 className="text-[13px] font-medium text-muted-foreground">{item.kind === "stalled" ? "Decide por cada quien" : item.kind === "arrived" ? "Quiénes llegaron" : `${item.candidates_total} candidatos en este envío`}</h3><ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl ring-1 ring-border">{people.map(({ candidate, person, solved: done }) =>
          <PersonRow key={candidate.participation_id} name={candidate.full_name} person={person} board={board} done={done} note={noteOf(item, candidate, person, board, done)} disabled={lockedFor(candidate.participation_id)} pending={state.pending.has(candidate.participation_id)}
            menu={(item.kind === "stalled" || item.kind === "arrived") && !item.done} onOpen={() => setOpen({ id: candidate.participation_id, tab: item.kind === "stalled" || item.kind === "arrived" ? undefined : "client" })} onMove={state.requestMove} onDisposition={state.requestDisposition} />)}</ul></section>}
      {single && arrival}
      {item.kind === "proposed" && item.proposal && <ProposalMatter key={item.id} item={item} proposal={item.proposal} bar={bar} solved={solved} locked={single ? lockedFor(single.candidate.participation_id) : locked} onSettled={settle} onChanged={() => void state.reload()} onProof={tab => setOpen({ id: item.candidates[0].participation_id, tab })} />}
      {item.done && item.approval && said && <figure className="rounded-2xl bg-muted/60 p-4"><figcaption className="text-[13px] font-medium text-muted-foreground">Lo que dijo {givenName(item.contact_name ?? "el encargado")}</figcaption><blockquote className="mt-1 text-[15px] leading-relaxed text-pretty whitespace-pre-wrap break-words">{said}</blockquote></figure>}
      {item.approval && single?.person && <RequestBlock vacancyId={vacancyId} item={single.person} board={board} locked={!!finished || state.stale || !!item.done} onChanged={() => { void state.reload(); onAgain(); }} titled={item.kind === "approval_question"} onReplied={item.kind === "approval_question" ? () => settle(`Le respondiste a ${givenName(item.contact_name ?? "quien preguntó")}`) : undefined} />}
      {item.kind === "arrived" && single?.person && !item.done && <div key={`talk-${item.id}`} className="flex flex-wrap gap-2 empty:hidden"><Talk vacancyId={vacancyId} person={single.person} /></div>}
      {item.candidates_total > item.candidates.length && <p className="text-sm text-muted-foreground">Aquí están los {item.candidates.length} que más llevan esperando, de {item.candidates_total}. Al resolverlos aparecen los demás.</p>}
      {item.interview && <InterviewMatter key={item.id} item={item} head={single && <PersonLine bare name={single.candidate.full_name} person={single.person} board={board} onOpen={() => setOpen({ id: single.candidate.participation_id })} />} meeting={item.interview} person={single?.person} bar={bar} solved={solved} onSettled={settle}
        onReopened={() => { setSettled(null); told.current = null; onAgain(); }}
        // Once it is said how it went, what follows is offered here and never asked for.
        decide={single?.person && !single.person.discard && !finished && !single.solved ? <>
          <CandidateMenu item={single.person} targets={allowedMoveTargets(board, single.person)} isBackward={stage => isBackwardMove(board, single.person!, stage)} full secondary disabled={lockedFor(single.candidate.participation_id)} pending={state.pending.has(single.candidate.participation_id)} onMove={state.requestMove} onDetail={() => {}} onDisposition={state.requestDisposition} />
          <Button type="button" variant="ghost" className="h-10 text-status-danger hover:text-status-danger" disabled={lockedFor(single.candidate.participation_id)} onClick={() => state.requestDisposition(single.candidate.participation_id, "discard")}><UserRoundX aria-hidden="true" data-icon="inline-start" />Descartar</Button></> : null} />}
      {single?.person && single.candidate.submission_id && !item.interview && <ClientTab key={item.id} vacancyId={vacancyId} item={single.person} board={board} locked={!!finished || state.stale}
        // What the client already answered asks for a decision, not for another message; to write anyway there is the sheet.
        foot={item.kind === "to_move" || item.kind === "declined" || item.done ? null : foot} />}
    </>;
  }

  return <section aria-label={titleOf(item)} className="flex min-h-0 min-w-0 flex-1 flex-col bg-card lg:min-w-100">
    <DetailHead heading={heading} item={item} busy={busy} solved={solved} onBack={onBack} onSnooze={onSnooze} onBringBack={onBringBack}><Link href={vacancyPipelineHref(vacancyId)} className="underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:pf-focus-outline">{item.vacancy.title}</Link></DetailHead>
    <div ref={body} className="min-h-0 flex-1 px-4 py-5 sm:px-6 lg:overflow-y-auto lg:overscroll-contain"><div className="mx-auto flex w-full max-w-3xl flex-col gap-6">{content()}</div></div>
    {/* A reply is written here; the place exists before the conversation that fills it. */}
    <div ref={setFoot} className={cn("empty:hidden border-t border-border bg-card px-4 py-3 sm:px-6 max-lg:sticky max-lg:bottom-0 [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-3xl", solved && "hidden")} />
    {!solved && <div ref={setBar} className={cn("empty:hidden max-lg:sticky max-lg:bottom-0", FOOT_COLUMN)} />}
    {solved && <SolvedFoot quiet={bySaid && !!settled?.quiet} undo={bySaid ? settled?.undo : undefined} said={bySaid && settled?.said ? settled.said : single && state.notices[single.candidate.participation_id]?.tone === "success" ? state.notices[single.candidate.participation_id].text : null} next={next} onNext={onNext} onBack={onBack} />}
    {decides && board && <div className={cn("max-lg:sticky max-lg:bottom-0", FOOT_COLUMN)}><SheetActions status={state.notices[single.candidate.participation_id]?.tone === "error" ? <ActionStatus id="inbox-action-status" tone="error" text={state.notices[single.candidate.participation_id].text} /> : undefined}>
      <Button id={`candidate-disposition-${single.candidate.participation_id}`} type="button" variant="outline" className="h-10 border-status-danger/30 text-status-danger hover:text-status-danger" disabled={lockedFor(single.candidate.participation_id)} onClick={() => state.requestDisposition(single.candidate.participation_id, "discard")}><UserRoundX aria-hidden="true" data-icon="inline-start" />Descartar</Button>
      <CandidateMenu item={single.person!} targets={allowedMoveTargets(board, single.person!)} isBackward={stage => isBackwardMove(board, single.person!, stage)} full disabled={lockedFor(single.candidate.participation_id)} pending={state.pending.has(single.candidate.participation_id)} onMove={state.requestMove} onDetail={() => {}} onDisposition={state.requestDisposition} />
    </SheetActions></div>}
    {board && opened && <CandidateSheet vacancyId={vacancyId} vacancyTitle={item.vacancy.title} item={opened} board={board} onReload={() => void state.reload()} tabRequest={open?.tab ? { tab: open.tab } : undefined} onClose={() => setOpen(null)} onMove={state.requestMove} onDisposition={state.requestDisposition} locked={lockedFor(opened.id)} notice={state.notices[opened.id]}>{dialogs}</CandidateSheet>}
    {!opened && dialogs}
    {board && !finished && <SendHost vacancyId={vacancyId} title={item.vacancy.title} board={board} onMoved={() => void state.reload()} />}
  </section>;
}

/** The title, what it says and the actions share one column, also where there is much more room. */
export const FOOT_COLUMN = "[&_[data-pf-sheet-actions]>div]:mx-auto [&_[data-pf-sheet-actions]>div]:w-full [&_[data-pf-sheet-actions]>div]:max-w-3xl";

/** What it is about, where, and putting it off. */
export function DetailHead({ heading, item, busy, solved, onBack, onSnooze, onBringBack, children }: Pick<DetailProps, "item" | "busy" | "onBack" | "onSnooze" | "onBringBack"> & { heading: Ref<HTMLHeadingElement>; solved: boolean; /** The vacancy. */ children: ReactNode }) {
  return <header className="flex min-h-14 shrink-0 flex-col justify-center border-b border-border px-4 py-2 sm:px-6"><div className="mx-auto flex w-full max-w-3xl items-center gap-2">
    <Button type="button" variant="ghost" size="icon" className="-ml-2 size-10 shrink-0 lg:hidden" aria-label="Volver a la bandeja" onClick={onBack}><ArrowLeft aria-hidden="true" /></Button>
    <div className="min-w-0 flex-1"><h2 ref={heading} tabIndex={-1} className="text-[17px] leading-snug font-semibold text-balance break-words outline-none">{titleOf(item)}</h2>
      <p className="text-[13px] break-words text-muted-foreground">{children}{item.client && ` · ${item.client.name}`}</p></div>
    {!item.done && !solved && item.kind !== "waiting" && item.kind !== "approval_waiting" && (item.snoozed_until
      ? <Button type="button" variant="outline" className="h-10 shrink-0" disabled={busy} aria-busy={busy} onClick={() => onBringBack(item)}>{busy ? <Spinner aria-hidden="true" data-icon="inline-start" /> : <Undo2 aria-hidden="true" data-icon="inline-start" />}Traer ahora</Button>
      : <SnoozeMenu busy={busy} onChoose={until => onSnooze(item, until)} />)}
  </div></header>;
}

function noteOf(item: InboxItem, candidate: InboxItem["candidates"][number], person: Participation | undefined, board: Board, done: boolean): string {
  if (!person || person.discard) return "Quedó fuera del proceso";
  if (item.kind === "arrived" && !done) return candidate.business_days_in_stage === 0 ? "Llegó hoy" : candidate.business_days_in_stage === 1 ? "Hace 1 día hábil" : `Hace ${candidate.business_days_in_stage} días hábiles`;
  if (item.kind !== "stalled" && item.kind !== "arrived") return done ? "Ya no espera respuesta" : stageName(board, person.stage_id);
  if (done) return person.stage_id === item.stage?.id ? "Lo tiene el cliente" : `Ahora en ${stageName(board, person.stage_id)}`;
  return candidate.business_days_in_stage === 1 ? "1 día hábil" : `${candidate.business_days_in_stage} días hábiles`;
}

const Face = ({ name }: { name: string }) => <Avatar aria-hidden="true" size="lg"><AvatarFallback className={accentAvatar}>{initials(name)}</AvatarFallback></Avatar>;

function PersonLine({ name, person, board, onOpen, bare, children }: { /** Inside a box that is already drawn. */ bare?: boolean; name: string; person: Participation | undefined; board: Board; onOpen: () => void; /** What helps to decide about them, in the same box. */ children?: ReactNode }) {
  return <div className={cn(!bare && "rounded-2xl ring-1 ring-border")}><div className="flex flex-wrap items-center gap-3 p-3 sm:px-4"><Face name={name} />
    <div className="min-w-0 flex-1"><p className="text-[15px] font-semibold break-words">{name}</p>
      <p className="text-[13px] break-words text-muted-foreground">{[person?.profile.professional_title, person ? person.discard ? "Fuera del proceso" : stageName(board, person.stage_id) : "Ya no está en esta vacante"].filter(Boolean).join(" · ")}</p></div>
    {person && <Button type="button" variant="outline" className="h-10 shrink-0" onClick={onOpen}>Ver ficha</Button>}</div>{children}</div>;
}

function PersonRow({ name, person, board, note, done, disabled, pending, menu, onOpen, onMove, onDisposition }: { name: string; person: Participation | undefined; board: Board; note: string; done: boolean; disabled: boolean; pending: boolean; menu: boolean; onOpen: () => void; onMove: (id: string, stage: string) => void; onDisposition: (id: string, kind: "discard" | "recover") => void }) {
  return <li className="relative flex min-h-16 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40"><Face name={name} />
    <div className="min-w-0 flex-1">{person ? <button type="button" onClick={onOpen} className="block max-w-full cursor-pointer text-left text-[15px] font-semibold break-words outline-none after:absolute after:inset-0 focus-visible:after:pf-focus-outline-inset">{name}</button> : <p className="text-[15px] font-semibold break-words">{name}</p>}
      <p className={cn("flex items-center gap-1.5 text-[13px] text-muted-foreground", done && "text-status-success")}>{done && <Check aria-hidden="true" className="size-3.5 shrink-0" />}{note}</p></div>
    {person && menu && !done ? <span className="relative z-10"><CandidateMenu board={board} item={person} targets={allowedMoveTargets(board, person)} isBackward={stage => isBackwardMove(board, person, stage)} disabled={disabled} pending={pending} onMove={onMove} onDetail={onOpen} onDisposition={onDisposition} /></span>
      : person && <ChevronRight aria-hidden="true" className="mr-2 size-4 shrink-0 text-muted-foreground" />}</li>;
}

/** What helps to decide about somebody: since when, how they fit, and how to reach them. */
function Standing({ vacancyId, person, why, disabled }: { vacancyId: string; person: Participation; why: string | null; disabled: boolean }) {
  return <div className="flex flex-col gap-4 border-t border-border p-3 empty:hidden sm:p-4">
    {why && <p className="text-[15px] text-pretty">{why}</p>}
    {why && <ChecklistFit item={person} />}
    <div className="flex flex-wrap gap-2 empty:hidden">{!disabled && <CandidateInterview item={person} />}<Talk vacancyId={vacancyId} person={person} /></div>
  </div>;
}

/** The shortest way to talk to the candidate. Nothing when it could not be read: it is also in their sheet. */
function Talk({ vacancyId, person }: { vacancyId: string; person: Participation }) {
  const [contact, setContact] = useState<{ email: string | null; phone: string | null } | null>(null);
  useEffect(() => { let live = true; void together(loadParticipationAction, vacancyId, person.id).then(result => { if (live && result.ok) setContact(result.data.contact); }, () => {}); return () => { live = false; }; }, [vacancyId, person.id]);
  const name = person.candidate.full_name;
  return <>{contact?.phone && <Reach href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} label={`Llamar a ${name}`}><Phone aria-hidden="true" data-icon="inline-start" />{contact.phone}</Reach>}
    {contact?.email && <Reach href={`mailto:${encodeURIComponent(contact.email)}`} label={`Escribir un correo a ${name}`}><Mail aria-hidden="true" data-icon="inline-start" /><span className="truncate">{contact.email}</span></Reach>}</>;
}

/** Who has it, and the shortest way to reach them outside PeopleFlow. */
function Reviewers({ item }: { item: InboxItem }) {
  const [book, setBook] = useState<Contact[] | null>(null);
  const client = item.client!.id;
  useEffect(() => { let live = true; void reach(together(loadContactsAction, client)).then(result => { if (live && result.ok) setBook(result.data); }); return () => { live = false; }; }, [client]);
  if (item.contacts.length === 0) return null;
  return <section className="flex flex-col gap-2.5"><h3 className="text-[13px] font-medium text-muted-foreground">{item.kind === "undelivered" ? "Confirma su correo" : item.contacts.length === 1 ? "Quién lo tiene" : "Quiénes lo tienen"}</h3>
    <ul className="flex flex-col divide-y divide-border rounded-2xl ring-1 ring-border">{item.contacts.map(contact => {
      const known = book?.find(entry => entry.id === contact.contact_id);
      return <li key={contact.contact_id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-3 py-2.5">
        <div className="min-w-0 flex-1 basis-40"><p className="text-[15px] font-semibold break-words">{contact.full_name}</p><p className={cn("text-[13px] break-all text-muted-foreground", contact.undelivered && "text-status-danger")}>{contact.undelivered ? `No llegó${known ? ` a ${known.email}` : ""}` : contact.opened_at ? "Ya lo abrió" : "No lo ha abierto"}</p></div>
        <div className="flex gap-2">{known?.phone && <Reach href={`tel:${known.phone.replace(/[^\d+]/g, "")}`} label={`Llamar a ${contact.full_name}`}><Phone aria-hidden="true" data-icon="inline-start" />Llamar</Reach>}
          {known && !contact.undelivered && <Reach href={`mailto:${encodeURIComponent(known.email)}`} label={`Escribir un correo a ${contact.full_name}`}><Mail aria-hidden="true" data-icon="inline-start" />Correo</Reach>}</div></li>;
    })}</ul>
    {item.kind === "undelivered" && <p className="text-sm text-pretty text-muted-foreground">Si está mal escrito, agrega a la persona con su correo correcto en <Link href="/empresa/clientes" className="font-medium text-primary-text underline underline-offset-4">Clientes</Link>. Después retira este envío y mándalo otra vez.</p>}
    {item.kind !== "undelivered" && <p className="text-sm text-muted-foreground">{item.reminders_sent === 0 ? "Le recordamos por correo si no responde." : item.reminders_sent === 1 ? "Ya le recordamos una vez por correo." : "Ya le recordamos dos veces por correo."}</p>}
  </section>;
}

export function SolvedFoot({ said, quiet, undo, next, onNext, onBack }: { /** Something is open over it: the focus stays there. */ quiet: boolean; undo?: () => void; /** What the last change did. */ said: string | null; next: InboxItem | null; onNext: () => void; onBack: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  // Whoever solves things with the keyboard goes straight to the next one.
  useEffect(() => { if (quiet) return; const timer = setTimeout(() => button.current?.focus({ preventScroll: true }), 50); return () => clearTimeout(timer); }, [quiet]);
  return <footer role="status" className="border-t border-border bg-card px-4 py-3 max-lg:sticky max-lg:bottom-0 max-lg:pb-[calc(--spacing(3)+env(safe-area-inset-bottom,0px))] sm:px-6 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"><div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-3">
    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-status-success/14 text-status-success"><Check className="size-[18px]" /></span>
    <p className="min-w-0 flex-1 text-sm"><strong className="block font-semibold">Resuelto</strong><span className="text-muted-foreground">{said ?? (next ? "Salió de tus pendientes" : "No te falta nada más")}</span></p>
    {undo && <Button type="button" variant="ghost" className="h-10 max-sm:h-11" onClick={undo}><Undo2 aria-hidden="true" data-icon="inline-start" />Deshacer</Button>}
    {next ? <Button ref={button} id="inbox-solved" type="button" className="h-10 max-sm:h-12 max-sm:w-full" onClick={onNext}>Siguiente pendiente<ArrowRight aria-hidden="true" data-icon="inline-end" /></Button>
      : <Button ref={button} id="inbox-solved" type="button" variant="outline" className="h-10 max-sm:h-12 max-sm:w-full lg:hidden" onClick={onBack}><InboxIcon aria-hidden="true" data-icon="inline-start" />Volver a la bandeja</Button>}
  </div></footer>;
}

export function DetailLoading() {
  return <div aria-busy="true"><span role="status" className="sr-only">Cargando el pendiente</span><div aria-hidden="true" className="flex flex-col gap-6">
    <div className="flex items-center gap-3 rounded-2xl p-3 ring-1 ring-border"><Skeleton className="size-10 rounded-full" /><div className="flex flex-1 flex-col gap-2"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-56 max-w-full" /></div><Skeleton className="h-10 w-24 rounded-lg" /></div>
    {[0, 1].map(step => <div key={step} className="grid grid-cols-[1.75rem_1fr] gap-3"><Skeleton className="size-7 rounded-full" /><div className="flex flex-col gap-2 pt-1"><Skeleton className="h-4 w-52 max-w-full" /><Skeleton className="h-3 w-24" />{step === 1 && <Skeleton className="h-16 rounded-2xl" />}</div></div>)}</div></div>;
}
