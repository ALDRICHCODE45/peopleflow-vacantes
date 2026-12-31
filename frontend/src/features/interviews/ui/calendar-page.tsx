"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarClock, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Clock, Lock, LogIn, Plus } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { SaidBar, useSaid } from "@/components/feedback/said-bar";
import { StateCard } from "@/components/feedback/state-card";
import { UnreadableNotice } from "@/components/feedback/unreadable";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { givenName, listNames } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import { changeAction, takeBackAction } from "../actions";
import { draftOf, failureOf, ofInterview, ofPerson, ofRepeat, ofWaiting, planOf, type Subject } from "../form";
import type { Interview } from "../model";
import { clash, declined, starts, weekDays } from "../state";
import { addDays, clock, dayOf, instant, isDay, minuteOf, monday, nearDay, shortWeek, weekTitle } from "../time";
import { useCalendar, useNow } from "../use-calendar";
import { DayList, DayStrip } from "./agenda";
import { ChooseDialog } from "./choose-dialog";
import { InterviewSheet } from "./interview-sheet";
import { ScheduleForm } from "./schedule-form";
import { MiniMonth, WaitingList } from "./side";
import { Legend } from "./standing";
import { Week } from "./week";

const FAILURES: Readonly<Record<string, { title: string; description: string; icon: typeof Lock }>> = {
  unauthenticated: { title: "Tu sesión expiró", description: "Inicia sesión para ver tu calendario.", icon: LogIn },
  forbidden: { title: "No tienes acceso al calendario", description: "Es para quienes reclutan en la empresa.", icon: Lock },
};
const NONE: Interview[] = [];

/** Whether the week fits. Null until the screen is measured. */
function useWide(): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)"), read = () => setWide(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  return wide;
}

/** Every interview that belongs to this recruiter or where they are invited, by week on a computer and by day on a phone. */
export function CalendarPage() {
  const params = useSearchParams(), pathname = usePathname(), wide = useWide(), now = useNow();
  const asked = params.get("dia"), selected = params.get("entrevista"), today = now && dayOf(now), day = isDay(asked) ? asked : today;
  const { calendar, failure, loading, read, put } = useCalendar(day);
  const [form, setForm] = useState<{ subject: Subject; start?: { day: string; minute: number } } | null>(null);
  const [moving, setMoving] = useState<Interview | null>(null), [asking, setAsking] = useState<{ interview: Interview; day: string; minute: number } | null>(null);
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null), [fresh, setFresh] = useState<string | null>(null), [choosing, setChoosing] = useState(false), [jumping, setJumping] = useState(false);
  const pushed = useRef(false), { said, say: tell, hush } = useSaid();

  const go = useCallback((next: { day?: string | null; interview?: string | null }, how: "push" | "replace" = "replace") => {
    const query = new URLSearchParams(window.location.search);
    for (const [name, value] of [["dia", next.day], ["entrevista", next.interview]] as const) if (value !== undefined) { if (value) query.set(name, value); else query.delete(name); }
    const url = query.size ? `${pathname}?${query}` : pathname;
    if (how === "push") window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
  }, [pathname]);
  const show = (target: string) => go({ day: target === today ? null : target });

  const interviews = calendar?.items ?? NONE, open = interviews.find(item => item.id === selected) ?? null;
  // On a phone, going back closes what is open instead of leaving the calendar.
  function select(interview: Interview) { pushed.current = true; go({ interview: interview.id }, "push"); }
  const close = useCallback(() => { if (pushed.current) { pushed.current = false; window.history.back(); } else go({ interview: null }); }, [go]);
  useEffect(() => { if (calendar && !loading && selected && !open) go({ interview: null }); }, [calendar, loading, selected, open, go]);
  useEffect(() => { if (!fresh) return; const timer = setTimeout(() => setFresh(null), 1500); return () => clearTimeout(timer); }, [fresh]);
  useEffect(() => {
    if (!moving || asking) return;
    const leave = (event: KeyboardEvent) => { if (event.code === "Escape") setMoving(null); };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [moving, asking]);

  const refuse = (title: string, description: string) => notifyActionResult({ key: "interview", type: "error", title, description });
  /** Where it landed, in the words of the emails. */
  const whereabouts = (interview: Interview) => `${nearDay(dayOf(starts(interview)))} a las ${clock(minuteOf(starts(interview)))}`;

  function landed(interview: Interview, told: boolean) {
    const changing = form?.subject.changing, who = givenName(interview.candidate.full_name);
    setForm(null); setFresh(interview.id); put(interview);
    show(dayOf(starts(interview)));
    if (changing) return tell(interview.sequence !== changing.sequence ? `Listo. La entrevista de ${who} es el ${whereabouts(interview)}.` : "Guardado.");
    tell(`${who}, ${whereabouts(interview)}.${told ? " Los correos salen en 1 minuto." : ""}`, () => void reach(takeBackAction(interview.vacancy.id, interview.id)).then(result => {
      if (result.ok) { put(null, interview.id); tell("Deshecho. Nadie recibió nada."); }
      else refuse("Ya no se puede deshacer", result.code === "interview_already_told" ? "La invitación ya salió. Si no va, cancélala y les avisamos." : "No se deshizo. Ábrela y cancélala si no va.");
    }));
  }
  function move(interview: Interview) {
    close();
    if (wide) { setMoving(interview); show(dayOf(starts(interview))); } else setForm({ subject: ofInterview(interview) });
  }
  function edit(interview: Interview) { close(); setForm({ subject: ofInterview(interview) }); }
  async function confirmMove() {
    if (!asking || !now || !calendar) return;
    const { interview, day: to, minute } = asking, subject = ofInterview(interview);
    setBusy(true); setWrong(null);
    const result = await reach(changeAction(interview.vacancy.id, interview.id, { ...planOf(subject, { ...draftOf(subject, new Date(0)), day: to, minute }, calendar.me), version: interview.version }));
    setBusy(false);
    if (result.ok) { setAsking(null); setMoving(null); setFresh(result.data.id); put(result.data); return tell(`Listo. La entrevista de ${givenName(interview.candidate.full_name)} es el ${whereabouts(result.data)}.`); }
    if (result.code === "interview_changed") { setAsking(null); setMoving(null); void read(); return refuse("No se movió", "Alguien respondió o la cambió hace un momento. Ya ves lo último: vuelve a moverla si todavía hace falta."); }
    if (result.code === "guest_without_email") { setAsking(null); setMoving(null); return setForm({ subject, start: { day: to, minute } }); }
    setWrong(failureOf(result, true));
  }

  if (failure) {
    const known = FAILURES[failure.code] ?? { title: "No pudimos cargar tu calendario", description: "Revisa tu conexión y vuelve a intentarlo.", icon: CircleAlert };
    return <div className="p-4 md:p-6"><h1 className="sr-only">Calendario</h1><StateCard icon={known.icon} tone={failure.code === "forbidden" ? "forbidden" : "error"} title={known.title} description={known.description}
      primaryAction={failure.code === "unauthenticated" ? { label: "Iniciar sesión", href: "/empresa/login" } : { label: "Reintentar", onClick: () => void read() }} /></div>;
  }
  if (!now || !day || !today || !calendar || wide === null) return <div aria-busy="true" className="flex min-h-0 flex-1"><h1 className="sr-only">Calendario</h1><span role="status" className="sr-only">Cargando tu calendario</span>
    <div aria-hidden="true" className="hidden w-75 shrink-0 border-r border-border p-4 lg:block"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="mt-6 h-24 rounded-2xl" /></div><div aria-hidden="true" className="flex-1 p-4 lg:p-6"><Skeleton className="h-10 w-56" /><Skeleton className="mt-5 h-96 rounded-2xl" /></div></div>;

  const waiting = calendar.to_schedule, first = monday(day), week = weekDays(first, interviews, today), missing = calendar.unreadable_items ?? 0;
  const pick = (subject: Subject) => { setChoosing(false); setMoving(null); setForm({ subject }); };
  const step = (weeks: number) => show(addDays(first, weeks * 7));
  const no = moving && declined(moving), can = no?.can_days.map(nearDay) ?? [];
  const taken = asking && clash(interviews, instant(asking.day, asking.minute), asking.interview.duration_minutes, asking.interview.id);
  const arrows = <><Button type="button" variant="ghost" size="icon" className="size-11 lg:size-10" aria-label="Semana anterior" onClick={() => step(-1)}><ChevronLeft aria-hidden="true" /></Button>
    <Button type="button" variant="ghost" size="icon" className="size-11 lg:size-10" aria-label="Semana siguiente" onClick={() => step(1)}><ChevronRight aria-hidden="true" /></Button></>;
  const spinner = loading && <Spinner className="ml-2 inline size-4 text-muted-foreground" aria-label="Leyendo" />, near = shortWeek(first, addDays(first, 6));

  return <div className="relative flex min-h-0 min-w-0 flex-1">
    <h1 className="sr-only">Calendario</h1>
    {wide ? <>
      <aside aria-label="Mes y por agendar" className="flex w-75 shrink-0 flex-col overflow-y-auto border-r border-border px-3.5 pt-3 pb-6">
        <MiniMonth day={day} today={today} interviews={interviews} onDay={show} />
        <h2 className="mt-5 mb-2.5 flex items-center gap-2 px-1 text-[15px] font-semibold">Por agendar{waiting.length > 0 && <span className="text-sm font-medium text-muted-foreground tabular-nums">{waiting.length}</span>}</h2>
        <WaitingList waiting={waiting} picked={form?.subject.participation ?? null} onPick={entry => pick(ofWaiting(entry))} /><Legend />
      </aside>
      <section aria-label="Semana" className="flex min-h-0 min-w-0 flex-1 flex-col bg-card">
        <header className="flex min-h-16 shrink-0 items-center gap-1.5 pr-4 pl-6"><h2 className="min-w-0 flex-1 truncate font-heading text-xl font-semibold tracking-tight" aria-live="polite">{weekTitle(week[0], week.at(-1)!, today)}{spinner}</h2>
          {arrows}<Button type="button" variant="outline" className="h-10" disabled={first === monday(today) && day === today} onClick={() => show(today)}>Hoy</Button>
          <Button type="button" className="ml-2 h-10" onClick={() => setChoosing(true)}><CalendarPlus aria-hidden="true" />Agendar entrevista</Button></header>
        {moving && <div role="status" className="mx-4 mb-3 flex min-h-13 items-center gap-2 rounded-2xl bg-brand-selected py-1.5 pr-2 pl-4 text-[15px] text-brand-selected-foreground"><span className="min-w-0 flex-1 text-pretty">Elige la hora nueva para <b className="font-semibold">{givenName(moving.candidate.full_name)}</b>. {can.length > 0 ? `${givenName(no!.name)} puede ${listNames(can)}. ` : ""}Todavía no le avisamos a nadie.</span>
          <Button type="button" variant="ghost" className="h-10 shrink-0 hover:bg-background/40" onClick={() => { setForm({ subject: ofInterview(moving) }); setMoving(null); }}><Clock aria-hidden="true" />Escribir la hora</Button><Button type="button" variant="ghost" className="h-10 shrink-0 hover:bg-background/40" onClick={() => setMoving(null)}>Dejarla igual</Button></div>}
        {missing > 0 && <div className="px-5 pb-2"><UnreadableNotice id="calendar-unreadable" count={missing} list="calendar" /></div>}
        <Week days={week} interviews={interviews} now={now} fresh={fresh} moving={moving} onOpen={select} onSpot={(interview, to, minute) => {
          if (instant(to, minute) <= now) return refuse("Esa hora ya pasó", "La entrevista sigue donde estaba.");
          setWrong(null); setAsking({ interview, day: to, minute });
        }} />
      </section>
    </> : <section aria-label="Agenda" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-0.5 pr-2 pl-4"><h2 className="min-w-0 flex-1 font-heading text-lg font-semibold tracking-tight"><button type="button" aria-haspopup="dialog" aria-label={`${near}, ir a otra fecha`} onClick={() => setJumping(true)} className="-ml-1.5 inline-flex min-h-11 max-w-full cursor-pointer items-center gap-1 rounded-lg px-1.5 outline-none focus-visible:pf-focus-outline"><span className="truncate">{near}</span><ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />{spinner}</button></h2>{arrows}{day !== today && <Button type="button" variant="ghost" className="h-11 px-3" onClick={() => show(today)}>Hoy</Button>}
        <Button type="button" size="icon" className="ml-1 size-11 rounded-full" aria-label="Agendar entrevista" onClick={() => setChoosing(true)}><Plus aria-hidden="true" /></Button></header>
      <DayStrip days={Array.from({ length: 7 }, (_, index) => addDays(first, index))} day={day} today={today} interviews={interviews} onDay={show} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border px-4 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {missing > 0 && <div className="pb-3"><UnreadableNotice id="calendar-unreadable" count={missing} list="calendar" /></div>}
        <DayList day={day} interviews={interviews} now={now} loading={loading} onOpen={select} />
        <h2 className="mt-8 mb-2.5 flex items-center gap-2 px-1 text-[17px] font-semibold tracking-tight">Por agendar{waiting.length > 0 && <span className="text-sm font-medium text-muted-foreground tabular-nums">{waiting.length}</span>}</h2>
        <WaitingList waiting={waiting} picked={null} onPick={entry => pick(ofWaiting(entry))} />
      </div></section>}

    <SaidBar said={said} onUndo={hush} />
    {open && <InterviewSheet key={`${open.id}:${open.version}`} interview={open} now={now} onClose={close} onMove={move} onEdit={edit} onSaid={text => { tell(text); void read(); }}
      onChanged={(next, text, undo) => { close(); put(next); if (next.outcome === "to_reschedule" && undo) return setForm({ subject: ofRepeat(next) }); tell(text, undo); }} />}
    {form && <ScheduleForm key={`${form.subject.participation}:${form.subject.changing?.id ?? "new"}`} {...form} interviews={interviews} me={calendar.me} now={now} onClose={() => setForm(null)} onDone={landed} onCurrent={put} />}
    <ConfirmActionDialog open={asking !== null} onOpenChange={next => { if (!next) setAsking(null); }} icon={CalendarClock} pending={busy} pendingLabel="Moviendo" cancelLabel="Dejarla igual" confirmLabel="Mover y avisar" onConfirm={() => void confirmMove()}
      title={asking ? `¿Mover la entrevista de ${givenName(asking.interview.candidate.full_name)} al ${nearDay(asking.day)}, ${clock(asking.minute)}?` : ""}
      description={asking ? `${taken ? `Se encima con ${taken.candidate.full_name}. ` : ""}Le avisamos a ${listNames(asking.interview.guests.map(guest => guest.me ? "ti" : givenName(guest.name)))} y les pedimos que confirmen otra vez.` : ""}>{wrong && <ActionStatus id="move-error" tone="error" text={wrong} />}</ConfirmActionDialog>
    {/* On a phone the month opens from the title. Choosing a month is only a step towards a day, which closes it. */}
    <Sheet open={jumping && !wide} onOpenChange={setJumping}><SheetContent side="bottom" className="gap-0 pb-[max(1rem,env(safe-area-inset-bottom))]"><SheetHeader className="pb-1"><SheetTitle>Ir a otra fecha</SheetTitle></SheetHeader>
      <div className="px-4"><MiniMonth day={day} today={today} interviews={interviews} onDay={(target, exact) => { show(target); if (exact) setJumping(false); }} /></div></SheetContent></Sheet>
    {choosing && <ChooseDialog waiting={waiting} onClose={() => setChoosing(false)} onWaiting={entry => pick(ofWaiting(entry))} onPerson={person => { const entry = waiting.find(one => one.candidate.participation_id === person.candidate.participation_id); pick(entry ? ofWaiting(entry) : ofPerson(person)); }} />}
  </div>;
}
