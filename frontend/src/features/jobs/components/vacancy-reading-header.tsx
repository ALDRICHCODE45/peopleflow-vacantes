"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useReadingViewport } from "@/components/public-board/phone-viewport";
import { ShareMenu } from "./share-menu";

type Slots = { title: Element | null; share: Element | null };

/**
 * Below `lg` the vacancy fills two empty places in the board header: its title, shown once the `h1` has scrolled away, and
 * «Compartir». The header lives in the cached layout and reads no vacancy, so the page sends them there.
 */
export function VacancyReadingHeader({ title, company }: { title: string; company?: string | undefined }) {
  const reading = useReadingViewport();
  const marker = useRef<HTMLSpanElement>(null);
  const [slots, setSlots] = useState<Slots | null>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!reading) { setSlots(null); setAway(false); return; }
    setSlots({ title: document.querySelector("[data-pf-board-title]"), share: document.querySelector("[data-pf-board-share]") });
    const heading = marker.current?.closest("article")?.querySelector("h1");
    if (!heading || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => { const last = entries.at(-1); if (last) setAway(!last.isIntersecting); }, { rootMargin: "-56px 0px 0px" });
    observer.observe(heading);
    return () => observer.disconnect();
  }, [reading]);
  return <>
    <span ref={marker} hidden />
    {slots?.title && createPortal(<span data-shown={away} className="block translate-y-1.5 truncate opacity-0 transition duration-200 ease-[cubic-bezier(.16,1,.3,1)] data-[shown=true]:translate-y-0 data-[shown=true]:opacity-100 motion-reduce:transition-none">{title}</span>, slots.title)}
    {slots?.share && createPortal(<ShareMenu title={title} company={company} iconOnly className="size-11 rounded-xl active:scale-95" />, slots.share)}
  </>;
}
