"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import { CalendarCheck, CalendarPlus, CalendarX, Check, ChevronLeft, Clock, MapPin, Send, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { buzz } from "@/features/client-portal/ui/hooks";
import { AgencyBar, BigButton, BottomBar, DrawnMark, NoticeIcon, PortalPage, RecruiterSays } from "@/features/client-portal/ui/parts";
import { InlineError } from "@/features/client-portal/ui/sheets";
import { calendarPath, confirm, decline, refresh, type Outcome } from "../api";
import { firstView, PARTS, type Interview, type View, type Wish } from "../model";
import { calling, capital, day, dayAndHour, ends, isCandidate, listDays, recruiterName, reminders, starts, subject, where } from "../words";
import { DeclineForm, EMPTY, type Draft } from "./decline-form";
import { InterviewCard } from "./interview-card";

const LINK = "inline-flex min-h-11 items-center rounded-md font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline";
const SOON_MS = 60 * 60_000;

function failure(code: string): string {
  if (code === "network") return "No hay conexión y tu respuesta no se envió. Revisa tu internet y vuelve a intentar.";
  if (code === "rate_limited") return "Van muchos intentos seguidos y tu respuesta no se envió. Espera unos minutos y vuelve a intentar.";
  if (code === "not_found") return "Tu enlace ya no abre esta entrevista. Vuelve a entrar desde el correo más reciente.";
  return "Algo falló de nuestro lado y tu respuesta no se envió. Vuelve a intentar.";
}

/** One question on one screen, for whoever is invited: on a phone first, without an account (design/interviews/07). */
export function GuestApp({ link, initial, wish }: { link: string; initial: Interview; wish: Wish }) {
  const [interview, setInterview] = useState(initial);
  const [view, setView] = useState<View>(() => firstView(initial, wish));
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useRef(view), base = useRef(view);

  // A new screen is read from its title, also with a screen reader. The first one is not: nobody asked for it.
  useEffect(() => { if (seen.current !== view) { seen.current = view; heading.current?.focus(); } }, [view]);

  // The phone's own back button goes back one screen, not out of the page.
  useEffect(() => {
    const back = (event: PopStateEvent) => { setError(null); setView((event.state as { pfView?: View } | null)?.pfView ?? base.current); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const go = (next: View) => { setError(null); window.history.pushState({ ...window.history.state, pfView: next }, ""); setView(next); };
  // Once answered, what the email's button wished is no longer in the address: a reload must not ask again.
  const land = (next: View) => { setError(null); window.history.replaceState({ ...window.history.state, pfView: next }, "", `/entrevista?enlace=${encodeURIComponent(link)}`); setView(next); };

  const accept = useCallback((next: Interview, previous: Interview) => {
    setInterview(next);
    const news = next.sequence !== previous.sequence || next.state !== previous.state || next.can_answer !== previous.can_answer;
    if (!news) return;
    setMoved(next.state === "open" && next.sequence !== previous.sequence);
    setError(null);
    setView(firstView(next, null));
  }, []);

  // Coming back to the tab hours later: the hour may have moved, or the interview may have started.
  const latest = useRef({ interview, busy });
  useEffect(() => { latest.current = { interview, busy }; });
  useEffect(() => {
    const look = async () => {
      if (document.visibilityState !== "visible" || latest.current.busy) return;
      const result = await refresh(link);
      if (result.ok && !latest.current.busy) accept(result.data, latest.current.interview);
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [link, accept]);

  const send = async (request: () => Promise<Outcome>, then: View) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await request();
    if (result.ok) { setInterview(result.data); setMoved(false); buzz(12); land(then); }
    else if (result.code === "interview_changed" || result.code === "interview_closed") {
      const now = await refresh(link);
      if (now.ok) accept(now.data, interview); else setError(failure(now.code));
    } else setError(failure(result.code));
    setBusy(false);
  };
  const yes = () => send(() => confirm(link, interview.sequence), "yes");
  const no = (leaves: boolean) => send(() => decline(link, leaves
    ? { sequence: interview.sequence, days: [], part: null, note: null, leaves_process: true }
    : { sequence: interview.sequence, days: draft.days, part: draft.part, note: draft.note.trim() || null, leaves_process: false }), "sent");

  const now = new Date(interview.now), who = recruiterName(interview), place = where(interview);
  const problem = error && <div className="mb-3"><InlineError>{error}</InlineError></div>;
  const waiting = busy && <Spinner aria-hidden="true" />;
  const join = place.action && place.href && now.getTime() > starts(interview).getTime() - SOON_MS && now.getTime() < ends(interview).getTime()
    ? <BigButton className="mt-4.5 w-full" nativeButton={false} render={<a href={place.href} target="_blank" rel="noreferrer noopener" />}>{interview.mode === "video" ? <Video aria-hidden="true" /> : <MapPin aria-hidden="true" />}{place.action}</BigButton> : null;
  const screen = { heading, agency: interview.agency };

  switch (view) {
    case "ask":
      return <Screen {...screen} title={calling(interview, `¿puedes ${dayAndHour(interview, now)}?`)} lead={subject(interview)}
        above={moved && <p role="status" className="pf-portal-rise mt-3 mb-5 flex items-start gap-2.5 rounded-2xl bg-brand-selected px-4 py-3 text-[15px] leading-snug text-brand-selected-foreground"><Clock aria-hidden="true" className="mt-px size-5 flex-none" />Cambió mientras no estabas. Esta es la nueva.</p>}
        foot={<>{problem}<div className="flex gap-2.5">
          <BigButton variant="outline" className="flex-1 bg-card" disabled={busy} onClick={() => go("no")}>No puedo</BigButton>
          <BigButton className="flex-1" aria-busy={busy} disabled={busy} onClick={() => void yes()}>{waiting || <Check aria-hidden="true" />}{busy ? "Enviando" : "Confirmo"}</BigButton></div></>}>
        <InterviewCard interview={interview} />
        {interview.message && <RecruiterSays featured className="mt-4" text={interview.message} author={interview.recruiter || interview.agency} />}
      </Screen>;
    case "yes":
      return <Screen {...screen} mark={<DrawnMark yes large />} title={calling(interview, `te esperan ${day(starts(interview), now)}`)} lead={`${capital(who)} ya sabe que vas. ${reminders(interview, now)}`.trim()}
        foot={<BigButton variant="ghost" className="w-full" onClick={() => go("no")}>Algo cambió, ya no puedo</BigButton>}>
        <InterviewCard interview={interview} />
        {join}
        <BigButton variant="outline" className="mt-3 w-full bg-card" nativeButton={false} render={<a href={calendarPath(link)} download="entrevista.ics" />}><CalendarPlus aria-hidden="true" />Agregar a mi calendario</BigButton>
        {interview.message && <RecruiterSays featured className="mt-4" text={interview.message} author={interview.recruiter || interview.agency} />}
      </Screen>;
    case "no":
      return <Screen {...screen} back={{ title: "No puedo", go: () => window.history.state?.pfView === "no" ? window.history.back() : land(interview.answer.response === "confirmed" ? "yes" : "ask") }}
        title="¿Cuándo te queda mejor?" lead={`${capital(who)} busca otra hora y te vuelve a escribir. Si no sabes todavía, avisa sin elegir nada.`}
        foot={<>{problem}<BigButton className="w-full" aria-busy={busy} disabled={busy} onClick={() => void no(false)}>{waiting}{busy ? "Avisando" : `Avisarle a ${who}`}</BigButton></>}>
        <DeclineForm draft={draft} onDraft={setDraft} now={interview.now} />
        {isCandidate(interview) && <p className="mt-4"><button type="button" onClick={() => go("out")} className={cn(LINK, "text-muted-foreground")}>Ya no me interesa la vacante</button></p>}
      </Screen>;
    case "out":
      return <Screen {...screen} back={{ title: "Dejar el proceso", go: () => window.history.back() }} title={`¿Dejas el proceso${interview.vacancy ? ` de ${interview.vacancy}` : ""}?`}
        lead={`Le avisamos a ${who} que no vas a la entrevista y que ya no quieres seguir. Cerrar tu proceso le toca a ${who}.`}
        foot={<>{problem}<div className="flex gap-2.5"><BigButton variant="outline" className="flex-1 bg-card" disabled={busy} onClick={() => window.history.back()}>Volver</BigButton>
          <BigButton className="flex-1" aria-busy={busy} disabled={busy} onClick={() => void no(true)}>{waiting}{busy ? "Avisando" : "Sí, dejarlo"}</BigButton></div></>} />;
    case "sent": {
      const { days, part, note, leaves_process: leaves } = interview.answer;
      const label = PARTS.find(entry => entry.value === part && part !== "any")?.label.toLocaleLowerCase("es-MX");
      const said = [listDays(days), label ? `por la ${label}` : ""].filter(Boolean).join(", ");
      return <Screen {...screen} mark={<NoticeIcon><Send /></NoticeIcon>} title={`${capital(who)} ya sabe que no puedes`}
        lead={leaves ? "También que ya no quieres seguir en el proceso. No tienes que hacer nada más." : "Te escribe con la hora nueva. No tienes que hacer nada más."}
        foot={<BigButton variant="ghost" className="w-full" onClick={() => go("ask")}>Al final sí puedo</BigButton>}>
        {(said || note) && <div className="mt-5.5 rounded-2xl bg-muted px-4 py-3.5 text-[15px]"><p className="text-sm font-semibold text-muted-foreground">Le dijiste</p>
          {said && <p className="mt-1">{capital(said)}.</p>}{note && <p className="mt-1 break-words whitespace-pre-line">{note}</p>}</div>}
      </Screen>;
    }
    case "closed":
      if (interview.state === "cancelled") return <Screen {...screen} mark={<NoticeIcon><CalendarX /></NoticeIcon>} title="Se canceló la entrevista" lead={`Era ${dayAndHour(interview, now)}. No tienes que hacer nada.`}>
        {interview.cancel_message && <RecruiterSays featured className="mt-5.5" text={interview.cancel_message} author={interview.recruiter || interview.agency} />}</Screen>;
      if (interview.state === "past") return <Screen {...screen} mark={<NoticeIcon><CalendarCheck /></NoticeIcon>} title="Esta entrevista ya pasó" lead={`Fue ${dayAndHour(interview, now)}. Si algo quedó pendiente, responde el correo de ${who}.`} />;
      return <Screen {...screen} title={calling(interview, "tu entrevista ya empezó")} lead={subject(interview)}>
        {join}<InterviewCard interview={interview} />
        <p className="mt-4 text-[15px] text-pretty text-muted-foreground">Si no puedes entrar, responde el correo de {who}.</p></Screen>;
  }
}

function Screen({ heading, agency, back, mark, title, lead, above, children, foot }: {
  heading: React.Ref<HTMLHeadingElement>; agency: string; back?: { title: string; go: () => void }; mark?: ReactNode; title: string; lead: string; above?: ReactNode; children?: ReactNode; foot?: ReactNode;
}) {
  return <PortalPage className="@container">
    {back ? <header className="flex min-h-14 flex-none items-center gap-1 px-2"><Button variant="ghost" aria-label="Volver" className="size-11 rounded-xl" onClick={back.go}><ChevronLeft aria-hidden="true" className="size-6" /></Button>
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{back.title}</span></header> : <AgencyBar agency={agency} />}
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="mx-auto w-full max-w-[35rem] px-5.5 pt-4 pb-8 @lg:pt-10">
      {above}{mark && <div className="mb-4.5">{mark}</div>}
      <h1 ref={heading} tabIndex={-1} className="text-[27px] leading-[1.17] font-semibold tracking-tight text-balance break-words outline-none">{title}</h1>
      <p className="mt-2.5 text-pretty break-words text-muted-foreground">{lead}</p>
      {children}
    </div></div>
    {foot && <BottomBar>{foot}</BottomBar>}
  </PortalPage>;
}
