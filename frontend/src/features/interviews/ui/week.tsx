"use client";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Pointer } from "react";
import { cn } from "cn";
import type { Interview } from "../model";
import { clash, hoursOf, place, standing, starts, withWhom, type Placed } from "../state";
import { capital, clock, dayNumber, dayOf, instant, longDay, minuteOf, nearDay, weekdayName } from "../time";
import { givenName } from "@/features/client-portal/model";
import { Standing } from "./standing";

/** Pixels of an hour: 45 minutes hold a name, an hour and what it says. */
export const HOUR = 80;
const px = (minutes: number) => minutes / 60 * HOUR;
/** Below this there is room for one line only, and a name still has to be read and pressed. */
const SMALLEST = 26, ONE_LINE = 44, TWO_LINES = 62;

function Event({ entry, day, origin, now, fresh, faded, onOpen, onGrab }: { entry: Placed; day: string; origin: number; now: Date; fresh: boolean; faded: boolean; onOpen: (interview: Interview) => void; onGrab?: (event: Pointer<HTMLButtonElement>) => void }) {
  const { interview, from, to, lane, lanes } = entry, { tone, label } = standing(interview, now), height = Math.max(SMALLEST, px(to - from) - 3), name = interview.candidate.full_name;
  return <button type="button" data-interview={interview.id} onClick={() => onOpen(interview)} onPointerDown={onGrab} aria-label={`${name}, ${longDay(day)}, ${clock(from)}, ${withWhom(interview)}. ${label}`}
    style={{ top: px(from - origin) + 1, height, left: `calc(${lane / lanes * 100}% + 4px)`, width: `calc(${100 / lanes}% - ${lanes > 1 ? 6 : 10}px)` }}
    className={cn("@container/event absolute z-1 flex cursor-pointer flex-col justify-start overflow-hidden rounded-xl bg-brand-selected text-left text-[13px] leading-[1.28] text-brand-selected-foreground outline-none hover:z-3 hover:shadow-md focus-visible:z-3 focus-visible:pf-focus-outline motion-safe:transition-shadow",
      height > ONE_LINE ? height > TWO_LINES ? "py-1.5" : "py-0.5" : "justify-center py-0", lanes > 1 ? "px-1.5" : "px-2.5", tone === "no" && "bg-card ring-[1.5px] ring-status-danger/45 ring-inset", tone === "ask" && "bg-card ring-[1.5px] ring-primary ring-inset", tone === "done" && "bg-muted text-muted-foreground", faded && "opacity-40", onGrab && "touch-pan-y",
      fresh && "motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:fade-in motion-safe:duration-300")}>
    <span className={cn("block shrink-0 truncate font-semibold", tone !== "done" && "text-foreground")}><span className="@max-[4.5rem]/event:hidden">{name}</span><span aria-hidden="true" className="hidden @max-[4.5rem]/event:inline">{givenName(name)}</span>{height <= ONE_LINE && <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{clock(from)}</span>}</span>
    {height > ONE_LINE && <span className="block truncate text-muted-foreground tabular-nums">{clock(from)}<span className="@max-[4.5rem]/event:hidden"> · {withWhom(interview)}</span></span>}
    {height > TWO_LINES - 6 && <Standing interview={interview} now={now} className="text-[12.5px] @max-[4.5rem]/event:[&>span]:sr-only" />}
  </button>;
}

/** Steps of the block that follows the pointer: any other minute is written (S1.1). */
const STEP = 15;
/** Less than this is a click with an unsteady hand. */
const DRAG_PX = 6;
type Spot = { day: string; minute: number };

/** The block that shows where it would go, and what is wrong with that hour. */
function Ghost({ spot, minutes, origin, interviews, skip, now }: { spot: Spot; minutes: number; origin: number; interviews: readonly Interview[]; skip: string; now: Date }) {
  const at = instant(spot.day, spot.minute), gone = at <= now, taken = !gone && clash(interviews, at, minutes, skip);
  return <div aria-hidden="true" style={{ top: px(spot.minute - origin) + 1, height: Math.max(SMALLEST, px(minutes) - 3) }} className={cn("pointer-events-none absolute right-1.5 left-1 z-4 overflow-hidden rounded-xl bg-primary px-2.5 py-1 text-[13px] leading-snug text-primary-foreground shadow-lg", taken && "bg-card text-status-review ring-2 ring-status-review ring-inset", gone && "bg-muted text-muted-foreground shadow-none")}>
    <b className={cn("block font-semibold tabular-nums", taken && "text-foreground")}>{clock(spot.minute)} a {clock(spot.minute + minutes)}</b>{gone ? "Ya pasó" : taken ? `Se encima con ${givenName(taken.candidate.full_name)}` : ""}</div>;
}

/**
 * The week by hours. What is out of the office's hours stretches it; nothing is ever drawn outside. An interview still to
 * come can be dragged with a mouse, or moved by choosing its new hour: `onSpot` asks before anybody is told.
 */
export function Week({ days, interviews, now, fresh, moving, onOpen, onSpot }: { days: string[]; interviews: readonly Interview[]; now: Date; fresh: string | null; moving: Interview | null; onOpen: (interview: Interview) => void; onSpot: (interview: Interview, day: string, minute: number) => void }) {
  const [spot, setSpot] = useState<Spot | null>(null), [dragged, setDragged] = useState<Interview | null>(null), justDragged = useRef(false);
  const moved = dragged ?? moving, columnsRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!moving) setSpot(null); }, [moving]);
  const today = dayOf(now), columns = days.map(day => ({ day, placed: place(interviews, day) }));
  const { from, to } = hoursOf(columns.flatMap(column => column.placed)), hours = Array.from({ length: (to - from) / 60 }, (_, index) => from + index * 60);
  const scroller = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null);
  const first = days[0];
  // It opens where the day is, not at the top of an empty morning.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const wanted = days.includes(today) ? Math.min(minuteOf(now) - 90, 13 * 60) : 8 * 60 + 24;
    box.scrollTop = px(Math.max(0, Math.max(wanted, 8 * 60 + 24) - from));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only when another week is opened: a refresh never moves what is being read.
  }, [first]);
  // The bar of the scroll takes width from the hours and not from the names of the days.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const fit = () => head.current?.style.setProperty("padding-right", `${box.offsetWidth - box.clientWidth}px`);
    const watcher = new ResizeObserver(fit);
    fit(); watcher.observe(box);
    return () => watcher.disconnect();
  }, []);
  /** The day and the hour under the pointer; `grab` is where in the block it was taken. */
  function spotAt(x: number, y: number, minutes: number, grab = 0): Spot | null {
    for (const column of columnsRef.current?.querySelectorAll<HTMLElement>("[data-day]") ?? []) {
      const box = column.getBoundingClientRect();
      if (x < box.left || x >= box.right) continue;
      const minute = Math.round(((y - grab - box.top) / HOUR * 60 + from) / STEP) * STEP;
      return { day: column.dataset.day!, minute: Math.max(from, Math.min(to - Math.min(minutes, to - from), minute)) };
    }
    return null;
  }
  function grab(event: Pointer<HTMLButtonElement>, interview: Interview) {
    if (event.button !== 0 || event.pointerType === "touch") return;
    const { clientX, clientY } = event, offset = clientY - event.currentTarget.getBoundingClientRect().top;
    let going = false, last: Spot | null = null;
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", drop); window.removeEventListener("keydown", leave, true); setDragged(null); setSpot(null); };
    const move = (next: globalThis.PointerEvent) => {
      if (!going && Math.hypot(next.clientX - clientX, next.clientY - clientY) < DRAG_PX) return;
      if (!going) { going = true; setDragged(interview); }
      next.preventDefault();
      last = spotAt(next.clientX, next.clientY, interview.duration_minutes, offset);
      setSpot(last);
    };
    const drop = () => {
      stop();
      if (!going) return;
      // The click that ends a drag opens nothing.
      justDragged.current = true; setTimeout(() => { justDragged.current = false; }, 60);
      if (last && !(last.day === dayOf(starts(interview)) && last.minute === minuteOf(starts(interview)))) onSpot(interview, last.day, last.minute);
    };
    const leave = (next: KeyboardEvent) => { if (next.code === "Escape") { going = false; stop(); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", drop); window.addEventListener("keydown", leave, true);
  }
  const grid = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` };
  return <div className="flex min-h-0 flex-1 flex-col">
    <div ref={head} aria-hidden="true" className="grid shrink-0 border-b border-border" style={grid}><span />{days.map(day => <div key={day} className={cn("px-2 pb-2.5 text-center text-[13px] text-muted-foreground", day === today && "font-semibold text-primary-text")}>
      {day === today ? `Hoy, ${weekdayName(day)}` : capital(weekdayName(day))}<span className={cn("block text-lg leading-tight font-semibold tabular-nums", day !== today && "text-foreground")}>{dayNumber(day)}</span></div>)}</div>
    <div ref={scroller} tabIndex={0} role="region" aria-label="Horario de la semana" className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:pf-focus-outline">
      <div ref={columnsRef} className={cn("relative grid", moving && "[&_[data-interview]]:pointer-events-none", dragged && "cursor-grabbing select-none")} style={{ ...grid, height: px(to - from) + 12 }}>
        <div aria-hidden="true" className="relative">{hours.map(hour => <span key={hour} className="absolute right-2.5 -translate-y-1/2 text-xs text-muted-foreground tabular-nums first:translate-y-0.5" style={{ top: px(hour - from) }}>{clock(hour)}</span>)}</div>
        {columns.map(({ day, placed }) => <section key={day} aria-label={capital(nearDay(day))} data-day={day} onPointerMove={moving ? event => setSpot(spotAt(event.clientX, event.clientY, moving.duration_minutes)) : undefined} onPointerLeave={moving ? () => setSpot(null) : undefined}
          onClick={moving ? event => { const chosen = spotAt(event.clientX, event.clientY, moving.duration_minutes); if (chosen && instant(chosen.day, chosen.minute) > now) onSpot(moving, chosen.day, chosen.minute); } : undefined}
          className={cn("relative border-l border-border", day < today && "bg-muted/35", day === today && "bg-brand-wash/60", moving && day >= today && "cursor-pointer")}
          style={{ backgroundImage: "linear-gradient(var(--border) 1px, transparent 1px)", backgroundSize: `100% ${HOUR}px` }}>
          {day === today && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-2 h-0.5 bg-primary before:absolute before:-top-[3px] before:-left-1 before:size-2 before:rounded-full before:bg-primary" style={{ top: px(minuteOf(now) - from), display: minuteOf(now) < from || minuteOf(now) > to ? "none" : undefined }} />}
          {placed.length === 0 && <p className="sr-only">Sin entrevistas</p>}
          {placed.map(entry => <Event key={entry.interview.id} entry={entry} day={day} origin={from} now={now} fresh={fresh === entry.interview.id} faded={moved?.id === entry.interview.id} onOpen={interview => { if (!justDragged.current) onOpen(interview); }}
            onGrab={!moving && entry.interview.can.change ? event => grab(event, entry.interview) : undefined} />)}
          {moved && spot?.day === day && <Ghost spot={spot} minutes={moved.duration_minutes} origin={from} interviews={interviews} skip={moved.id} now={now} />}
        </section>)}
      </div>
    </div>
  </div>;
}

export const byStart = (a: Interview, b: Interview) => starts(a).getTime() - starts(b).getTime();
