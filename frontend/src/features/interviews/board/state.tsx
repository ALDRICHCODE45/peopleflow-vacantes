"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { notifyActionResult } from "@/components/feedback/notify";
import { givenName, listNames } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import type { Participation } from "@/features/pipeline-movement/model";
import { cancelAction, findPeopleAction, loadCalendarAction, loadOfVacancyAction, takeBackAction } from "../actions";
import { tellNews } from "@/lib/news";
import { ofInterview, ofPerson, ofRepeat, ofWaiting, type Subject, type With } from "../form";
import type { Interview } from "../model";
import { isOver, starts } from "../state";
import { addDays, clock, dayOf, instant, minuteOf, nearDay } from "../time";
import { InterviewSheet } from "../ui/interview-sheet";
import { ScheduleForm } from "../ui/schedule-form";
import { useNow } from "../use-calendar";
import { together } from "@/lib/reads/together";

const withOf = (word: string): With | null => word === "recruiter" || word === "client" || word === "both" ? word : null;
const REFRESH_MS = 60_000;
/** What the API reads at once is 45 days: enough to warn about what overlaps. */
const DAYS = 42;
type Form = { subject: Subject; interviews: Interview[]; me: string };

/** The interviews of a vacancy that are to come, or that nobody has said how they went, for its board and its candidates. */
function useVacancyInterviewsState(vacancyId: string, participations: readonly Participation[] | undefined) {
  const [items, setItems] = useState<Interview[] | null>(null);
  const [form, setForm] = useState<Form | null>(null), [open, setOpen] = useState<Interview | null>(null), [preparing, setPreparing] = useState<string | null>(null);
  const live = useRef(true), generation = useRef(0), dropping = useRef(new Map<string, Interview[]>()), now = useNow();
  const read = useCallback(async () => {
    const mine = ++generation.current, result = await reach(together(loadOfVacancyAction, vacancyId));
    // A failed reading keeps what is on screen: without it the board still works, and an interview can be scheduled.
    if (live.current && mine === generation.current && result.ok) setItems(result.data.items);
  }, [vacancyId]);
  useEffect(() => {
    live.current = true;
    void read();
    const onVisible = () => { if (document.visibilityState === "visible") void read(); };
    const timer = setInterval(onVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => { live.current = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [read]);

  const say = useCallback((title: string, description: string | undefined, person: string, undo?: () => unknown) => notifyActionResult({ key: "interview", type: "success", title, description, person, ...(undo ? { action: { title: "Deshacer", onClick: undo } } : {}) }), []);
  const refuse = useCallback((title: string, description: string, person?: string) => notifyActionResult({ key: "interview", type: "error", title, description, person }), []);
  /** The words of the interview's panel, where the first sentence is what happened. */
  const relay = (text: string, person: string, undo?: () => unknown) => { const [title, ...rest] = text.split(/\.\s+/); say(title.replace(/\.$/, ""), rest.join(". ") || undefined, person, undo); };
  const byCandidate = useMemo(() => {
    const out = new Map<string, Interview[]>();
    for (const item of [...items ?? []].sort((a, b) => starts(a).getTime() - starts(b).getTime())) out.set(item.candidate.participation_id, [...out.get(item.candidate.participation_id) ?? [], item]);
    return out;
  }, [items]);
  const put = (next: Interview) => {
    generation.current++;
    setItems(old => [...(old ?? []).filter(item => item.id !== next.id), ...(next.status === "scheduled" && !next.outcome ? [next] : [])]);
    void read();
  };

  /** Opens the form with what already takes those days, and with the days the client gave. */
  async function prepare(id: string, subjectOf: (waiting?: Subject, person?: Subject) => Subject, name?: string) {
    if (preparing) return;
    setPreparing(id);
    const today = dayOf(new Date());
    const [calendar, people] = await Promise.all([reach(loadCalendarAction(instant(today, 0).toISOString(), instant(addDays(today, DAYS), 0).toISOString())), name ? reach(together(findPeopleAction, name)) : null]);
    if (!live.current) return;
    setPreparing(null);
    if (!calendar.ok) return refuse("No se pudo abrir el formulario", calendar.code === "unauthenticated" ? "Tu sesión expiró. Vuelve a entrar." : "Revisa tu conexión y vuelve a intentar.");
    const waiting = calendar.data.to_schedule.find(entry => entry.candidate.participation_id === id), person = people?.ok ? people.data.items.find(entry => entry.candidate.participation_id === id) : undefined;
    setOpen(null);
    setForm({ subject: subjectOf(waiting && ofWaiting(waiting), person && ofPerson(person)), interviews: calendar.data.items, me: calendar.data.me });
  }
  const schedule = (item: Participation) => prepare(item.id, (waiting, person) => ({ ...waiting ?? person ?? { participation: item.id, name: item.candidate.full_name, vacancy: { id: vacancyId, title: "Esta vacante" }, client: null, days: [], changing: null }, stage: item.stage_id, with: item.interview_due ? withOf(item.interview_due.with) : waiting?.with }), item.candidate.full_name);
  const edit = (interview: Interview, subject = ofInterview(interview)) => prepare(interview.candidate.participation_id, () => subject);

  function landed(next: Interview, told: boolean) {
    const changing = form?.subject.changing, person = next.candidate.full_name, who = givenName(person), when = `${nearDay(dayOf(starts(next)))} a las ${clock(minuteOf(starts(next)))}`;
    // The board says who lacks an interview: it reads again.
    setForm(null); put(next); tellNews();
    if (changing) return next.sequence !== changing.sequence ? say("Entrevista cambiada", `${who}, ${when}.`, person) : say("Cambios guardados", `La entrevista de ${who} sigue a la misma hora.`, person);
    say("Entrevista agendada", `${who}, ${when}.${told ? " Los correos salen en 1 minuto." : ""}`, person, () => reach(takeBackAction(next.vacancy.id, next.id)).then(result => {
      if (!result.ok) return refuse("Ya no se puede deshacer", "La invitación ya salió. Si no va, cancélala y les avisamos.", person);
      setItems(old => (old ?? []).filter(item => item.id !== next.id)); void read(); tellNews(); say("Deshecho", "Nadie recibió nada.", person);
    }));
  }

  /** What was chosen in the discard dialog, done only once the candidate is really out (interviews-v1 E13). */
  useEffect(() => {
    for (const [id, interviews] of dropping.current) {
      if (!participations?.some(item => item.id === id && item.discard)) continue;
      dropping.current.delete(id);
      void Promise.all(interviews.map(item => reach(cancelAction(item.vacancy.id, item.id, item.version, null)))).then(results => {
        if (live.current) void read();
        const person = interviews[0].candidate.full_name, names = [...new Set(interviews.flatMap(item => item.guests.filter(guest => guest.told && !guest.me).map(guest => givenName(guest.name))))];
        if (results.every(result => result.ok)) say("Entrevista cancelada", names.length > 0 ? `Le avisamos a ${listNames(names)}.` : "Quien ya tenía la invitación recibe un aviso.", person);
        else refuse("Su entrevista sigue en pie", "No se pudo cancelar. Está en tu bandeja para que lo intentes otra vez.", person);
      });
    }
  }, [participations, read, say, refuse]);

  const ofCandidate = (id: string) => byCandidate.get(id) ?? [];
  return {
    now, preparing, schedule,
    /** The nearest one to come, or the last that nobody has said how it went. */
    nextOf: (id: string) => ofCandidate(id).find(item => now && !isOver(item, now)) ?? ofCandidate(id).at(-1),
    /** Those that discarding somebody would leave standing. */
    toCancel: (id: string) => ofCandidate(id).filter(item => now && !isOver(item, now) && item.can.cancel),
    cancelOnceOut: (id: string, interviews: Interview[]) => { if (interviews.length > 0) dropping.current.set(id, interviews); else dropping.current.delete(id); },
    open: setOpen,
    host: <>
      {open && now && <InterviewSheet key={`${open.id}:${open.version}`} interview={open} now={now} onClose={() => setOpen(null)} onMove={item => void edit(item)} onEdit={item => void edit(item)} onSaid={text => { relay(text, open.candidate.full_name); void read(); }}
        onChanged={(next, text, undo) => { setOpen(null); put(next); /* How it went may be what their column was waiting for. */ tellNews(); if (next.outcome === "to_reschedule" && undo) return void edit(next, ofRepeat(next)); relay(text, next.candidate.full_name, undo); }} />}
      {form && now && <ScheduleForm key={`${form.subject.participation}:${form.subject.changing?.id ?? "new"}`} {...form} now={now} onClose={() => setForm(null)} onDone={landed} onCurrent={put} />}
    </>,
  };
}
export type VacancyInterviews = ReturnType<typeof useVacancyInterviewsState>;
const Context = createContext<VacancyInterviews | null>(null);
/** Null outside a board: the pieces that read it simply do not show. */
export const useVacancyInterviews = () => useContext(Context);
export function VacancyInterviewsProvider({ vacancyId, participations, children }: { vacancyId: string; participations: readonly Participation[] | undefined; children: ReactNode }) {
  return <Context.Provider value={useVacancyInterviewsState(vacancyId, participations)}>{children}</Context.Provider>;
}
/** The form and the interview, wherever they were asked for. Inside a side panel when there is one open, so that it stays open. */
export const InterviewHost = () => useVacancyInterviews()?.host ?? null;
