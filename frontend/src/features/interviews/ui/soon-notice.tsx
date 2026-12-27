"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NextInterview } from "@/features/inbox/model";
import { webLink } from "../state";
import { clock, dayOf, minuteOf } from "../time";
import { wayOf } from "./standing";

const MINUTE = 60_000, BEFORE = 10 * MINUTE, /** Who enters does it at the hour, or just after. */ AFTER = 5 * MINUTE;
const CLOSED = "peopleflow.interviews.soon";
const keyOf = (next: NextInterview) => `${next.id}:${next.starts_at}`;
const closed = () => { try { return window.sessionStorage.getItem(CLOSED); } catch { return null; } };

/** Ten minutes before an interview, in any page of the company (interviews-v1 E11). It goes away on its own, or for good when it is closed. */
export function SoonNotice({ next }: { next: NextInterview | null }) {
  const [shown, setShown] = useState<NextInterview | null>(null), [now, setNow] = useState(0), [hidden, setHidden] = useState<string | null>(null);
  useEffect(() => {
    setNow(Date.now());
    // Once it starts the API no longer says it; before, that it says nothing means that it was moved or cancelled.
    setShown(old => next ?? (old && Date.parse(old.starts_at) <= Date.now() ? old : null));
  }, [next]);
  useEffect(() => { setHidden(closed()); }, []);
  useEffect(() => { if (!shown) return; const timer = setInterval(() => setNow(Date.now()), 10_000); return () => clearInterval(timer); }, [shown]);
  if (!shown || hidden === keyOf(shown)) return null;
  const at = new Date(shown.starts_at), left = at.getTime() - now;
  if (left > BEFORE || left <= -AFTER) return null;
  const minutes = Math.ceil(left / MINUTE), link = webLink(shown.place), way = wayOf(shown.mode), Way = way.icon, place = shown.place ?? way.missing;
  const calendar = `/empresa/calendario?dia=${dayOf(at)}&entrevista=${shown.id}`;
  function close() { setHidden(keyOf(shown!)); try { window.sessionStorage.setItem(CLOSED, keyOf(shown!)); } catch { /* It lasts until the page goes. */ } }
  return <aside aria-label="Tu próxima entrevista" className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-card py-2.5 pr-2 pl-3 shadow-lg ring-1 ring-border motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-3">
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-selected text-brand-selected-foreground"><Way className="size-[18px]" /></span>
    {/* Said once: the minutes that go by are only seen. */}
    <span role="status" className="sr-only">A las {clock(minuteOf(at))} tienes la entrevista de {shown.candidate_name}.</span>
    <span className="min-w-0 flex-1"><span aria-hidden="true" className="block text-[13px] font-semibold text-primary-text tabular-nums">{minutes > 0 ? `Tu entrevista es en ${minutes} minuto${minutes === 1 ? "" : "s"}` : "Tu entrevista empieza ahora"}</span>
      <Link href={calendar} aria-label={`Ver la entrevista de ${shown.candidate_name}`} className="block truncate rounded-sm text-[15px] font-semibold underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline">{shown.candidate_name}</Link>
      {!link && place && <span className="block truncate text-[13px] text-muted-foreground" title={place}>{place}</span>}</span>
    {link ? <Button className="h-11 shrink-0" nativeButton={false} render={<a href={link} target="_blank" rel="noreferrer noopener" />}>{shown.mode === "video" ? <Video aria-hidden="true" data-icon="inline-start" /> : <ExternalLink aria-hidden="true" data-icon="inline-start" />}{shown.mode === "video" ? "Entrar" : "Abrir"}</Button>
      : <Button variant="outline" className="h-11 shrink-0" nativeButton={false} render={<Link href={calendar} />}>{shown.mode === "video" ? "Ponerlo" : "Ver"}</Button>}
    <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground" aria-label="Cerrar el aviso" onClick={close}><X aria-hidden="true" /></Button>
  </aside>;
}
