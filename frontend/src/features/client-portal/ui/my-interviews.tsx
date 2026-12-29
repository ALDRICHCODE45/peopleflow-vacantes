"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CalendarDays, Check, ChevronDown, Clock, MapPin, Phone, Video, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import type { Part } from "@/features/interview-guest/model";
import { DeclineForm, EMPTY } from "@/features/interview-guest/ui/decline-form";
import { duration, ends, fullDay, recruiterName, starts, where } from "@/features/interview-guest/words";
import { givenName } from "../model";
import type { Mine } from "../interviews";
import { BigButton, PersonAvatar } from "./parts";
import { InlineError, PortalSheet } from "./sheets";
import { useMine, type MineState } from "./use-mine";

const ICONS = { video: Video, in_person: MapPin, phone: Phone } as const;
const SOON_MS = 60 * 60_000;
/** What asks for an answer, or is about to start, is a card; the rest is one line each, so that nothing pushes down what they came for. */
const CARDS = 2, LINES = 2;
const isSoon = (item: Mine) => { const now = Date.parse(item.now); return now > starts(item).getTime() - SOON_MS && now < ends(item).getTime(); };
const asks = (item: Mine) => item.can_answer && item.answer.response === "pending" || isSoon(item) && item.answer.response !== "declined";
const LINK = "inline-flex min-h-11 items-center rounded-md text-[15px] font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline";

/** When, how, what they answered and the next thing to do. `bare` inside the profile, where everybody knows who it is. */
export function InterviewItem({ item, state, onDecline, who }: { item: Mine; state: MineState; onDecline: (item: Mine) => void; /** The candidate, as a way to their profile when there is one. */ who?: ReactNode }) {
  const place = where(item), Icon = ICONS[item.mode as keyof typeof ICONS] ?? Video, busy = state.busy === item.id, error = state.errors[item.id];
  const { response } = item.answer, soon = isSoon(item);
  return <>
    {state.moved.has(item.id) && <p role="status" className="mb-3 flex items-start gap-2 rounded-xl bg-brand-selected px-3 py-2 text-sm leading-snug font-medium text-brand-selected-foreground"><Clock aria-hidden="true" className="mt-px size-4 flex-none" />Cambió hace un momento. Esta es la nueva.</p>}
    {who}
    <ul className="grid gap-1.5 text-[15px] leading-snug [&>li]:flex [&>li]:items-start [&>li]:gap-2 [&_svg]:mt-px [&_svg]:size-[18px] [&_svg]:flex-none [&_svg]:text-muted-foreground">
      <li><CalendarDays aria-hidden="true" /><span className="font-semibold">{fullDay(item)}</span></li>
      <li><Icon aria-hidden="true" /><span className="min-w-0">{place.label}, {duration(item.duration_minutes)}{item.mode !== "video" && place.detail && <span className="block break-words whitespace-pre-line text-muted-foreground">{place.detail}</span>}</span></li>
    </ul>
    {soon && response !== "declined" && place.action && place.href && <BigButton className="mt-3.5 w-full" nativeButton={false} render={<a href={place.href} target="_blank" rel="noreferrer noopener" />}><Icon aria-hidden="true" />{place.action}</BigButton>}
    {error && <div className="mt-3"><InlineError>{error}</InlineError></div>}
    {!item.can_answer ? (response === "confirmed" && !soon && <Said yes />)
      : response === "pending" ? <div className="mt-3.5 flex gap-2.5">
          <BigButton variant="outline" className="min-h-12 flex-1 bg-card" disabled={busy} onClick={() => onDecline(item)}>No puedo</BigButton>
          <BigButton className="min-h-12 flex-1" disabled={busy} aria-busy={busy} onClick={() => void state.confirm(item)}>{busy ? <Spinner aria-hidden="true" /> : <Check aria-hidden="true" />}{busy ? "Enviando" : "Confirmo"}</BigButton></div>
      : <div className="mt-2 -mb-1 flex flex-wrap items-center justify-between gap-x-4"><Said yes={response === "confirmed"} />
          {response === "confirmed" ? <button type="button" disabled={busy} className={LINK} onClick={() => onDecline(item)}>Ya no puedo</button>
            : <button type="button" disabled={busy} className={LINK} onClick={() => void state.confirm(item)}>{busy ? "Enviando" : "Al final sí puedo"}</button>}</div>}
  </>;
}
const Said = ({ yes }: { yes: boolean }) => <p role="status" className={`flex min-h-11 items-center gap-1.5 text-[15px] font-semibold ${yes ? "text-status-success" : "text-muted-foreground"}`}>{yes ? <Check aria-hidden="true" className="size-4" strokeWidth={2.6} /> : <X aria-hidden="true" className="size-4" strokeWidth={2.6} />}{yes ? "Confirmaste" : "Avisaste que no puedes"}</p>;

/** «Domingo 27, 12:00»: the month is in the card. */
const shortDay = (item: Mine) => fullDay(item).replace(/ de [^,]+/, "");

/** «Tus entrevistas», over what they were sent (design/interviews/08). Nothing when there is none. */
export function MyInterviews({ state, onDecline, open, className }: { state: MineState; onDecline: (item: Mine) => void; /** How their profile opens from here, if it does. */ open: (item: Mine) => { onClick: () => void } | { href: string } | null; className?: string }) {
  const [all, setAll] = useState(false), [unfolded, setUnfolded] = useState<string | null>(null);
  if (state.items.length === 0) return null;
  // The one they have just answered stays a card: that is where it says so.
  const first = state.items.filter(item => asks(item) || state.answered.has(item.id)), cards = all ? first : first.slice(0, CARDS), rest = state.items.filter(item => !cards.includes(item)), lines = all ? rest : rest.slice(0, LINES);
  const face = (item: Mine) => <PersonAvatar name={item.candidate} className="size-10" />;
  const card = (item: Mine) => {
    const way = open(item), row = "-mx-1 mb-3 flex w-[calc(100%+0.5rem)] items-center gap-3 rounded-xl px-1 py-0.5", press = `${row} outline-none hover:[&_span]:underline focus-visible:pf-focus-outline underline-offset-4`;
    const body = <span className="min-w-0 flex-1 text-left"><span className="block text-[17px] leading-snug font-semibold break-words">{item.candidate}</span><span className="block text-sm break-words text-muted-foreground">{item.vacancy}</span></span>;
    return <li key={item.id} className="pf-portal-rise rounded-2xl bg-card p-4 ring-1 ring-border"><InterviewItem item={item} state={state} onDecline={onDecline}
      who={!way ? <div className={row}>{face(item)}{body}</div> : "href" in way ? <Link href={way.href} prefetch={false} className={press}>{face(item)}{body}</Link> : <button type="button" onClick={way.onClick} className={press}>{face(item)}{body}</button>} /></li>;
  };
  return <section aria-label="Tus entrevistas" className={`@container ${className ?? ""}`}>
    <h2 className="text-[19px] leading-snug font-semibold tracking-[-0.01em]">{state.items.length === 1 ? "Tu entrevista" : "Tus entrevistas"}</h2>
    {cards.length > 0 && <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2.5 @3xl:grid-cols-2 @3xl:gap-3">{cards.map(card)}</ul>}
    {lines.length > 0 && <ul className="mt-2.5 grid grid-cols-[minmax(0,1fr)] gap-2.5 @3xl:grid-cols-2 @3xl:gap-3">{lines.map(item => unfolded === item.id ? card(item) : <li key={item.id}>
      <button type="button" aria-expanded={false} onClick={() => setUnfolded(item.id)} className="pf-portal-press flex min-h-16 w-full items-center gap-3 rounded-2xl bg-card px-4 py-2 text-left ring-1 ring-border outline-none hover:ring-brand-selected-edge focus-visible:pf-focus-outline">
        <span className="min-w-0 flex-1"><span className="block truncate leading-snug font-semibold">{item.candidate}</span><span className="block text-sm text-muted-foreground">{shortDay(item)}</span></span>
        <Mark response={item.answer.response} /><ChevronDown aria-hidden="true" className="size-5 flex-none text-muted-foreground" /></button></li>)}</ul>}
    {state.items.length > cards.length + lines.length && <button type="button" className={`${LINK} mt-1 px-1`} onClick={() => setAll(true)}>Ver las {state.items.length}</button>}
  </section>;
}
const Mark = ({ response }: { response: Mine["answer"]["response"] }) => response === "pending" ? <span className="text-sm font-semibold text-primary-text">Por confirmar</span>
  : response === "confirmed" ? <span className="flex items-center gap-1 text-sm font-semibold text-status-success"><Check aria-hidden="true" className="size-3.5" strokeWidth={2.6} />Confirmada</span>
  : <span className="flex items-center gap-1 text-sm font-semibold text-muted-foreground"><X aria-hidden="true" className="size-3.5" strokeWidth={2.6} />No puedes</span>;

/** «No puedo»: when they can, and nothing of it is required. */
export function DeclineSheet({ item, state, onClose }: { item: Mine | null; state: MineState; onClose: () => void }) {
  const [draft, setDraft] = useState(EMPTY), busy = item !== null && state.busy === item.id, who = item ? recruiterName(item) : "";
  const close = () => { if (!busy) { setDraft(EMPTY); onClose(); } };
  const send = async () => {
    if (!item) return;
    const done = await state.decline(item, { days: draft.days, part: draft.part as Part | null, note: draft.note.trim() || null });
    if (done) { setDraft(EMPTY); onClose(); }
  };
  return <PortalSheet open={item !== null} onClose={close} title="¿Cuándo te queda mejor?" description={item ? `${who.charAt(0).toLocaleUpperCase("es-MX")}${who.slice(1)} busca otra hora para la entrevista de ${givenName(item.candidate)}. Si no sabes todavía, avisa sin elegir nada.` : undefined}
    footer={<>{item && state.errors[item.id] && <div className="mb-2.5"><InlineError>{state.errors[item.id]}</InlineError></div>}<BigButton className="w-full" disabled={busy} aria-busy={busy} onClick={() => void send()}>{busy && <Spinner aria-hidden="true" />}{busy ? "Avisando" : `Avisarle a ${who}`}</BigButton></>}>
    <div className="@container -mt-4">{item && <DeclineForm draft={draft} onDraft={setDraft} now={item.now} />}</div></PortalSheet>;
}

/** The same block for the page with every group, which has nothing else that moves. */
export function MyInterviewsHome({ initial }: { initial: Mine[] }) {
  const [expired] = useState(() => () => window.location.assign("/portal"));
  const state = useMine(initial, expired), [declining, setDeclining] = useState<Mine | null>(null);
  return <><MyInterviews state={state} onDecline={setDeclining} className="mt-6 mb-7.5" open={item => item.batch_id && item.submission_id ? { href: `/portal/envios/${item.batch_id}?c=${item.submission_id}` } : null} />
    <DeclineSheet item={declining} state={state} onClose={() => setDeclining(null)} /></>;
}
