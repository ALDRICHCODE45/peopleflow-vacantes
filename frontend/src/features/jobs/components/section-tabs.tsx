"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useReadingViewport } from "@/components/public-board/phone-viewport";
import { cn } from "@/lib/utils";

const CurrentSection = createContext<string | null>(null);
/** A section counts as current a little before its heading reaches the tabs. */
const LEAD = 48;

/** The vacancy's section links. Below `lg` they stay under the header and mark the section being read; on desktop they are plain links. */
export function SectionTabs({ children }: { children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const reading = useReadingViewport();
  useEffect(() => {
    if (!reading) { setCurrent(null); return; }
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!nav.current) return;
      const line = nav.current.getBoundingClientRect().bottom + LEAD;
      let found: string | null = null;
      // Read the links on every pass: the company's tab arrives after the rest.
      for (const link of nav.current.querySelectorAll<HTMLAnchorElement>("a[href^='#']")) {
        const id = link.hash.slice(1);
        const section = document.getElementById(id);
        if (section && (found === null || section.getBoundingClientRect().top <= line)) found = id;
      }
      setCurrent(found);
    };
    const schedule = () => { frame ||= requestAnimationFrame(measure); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [reading]);
  // Keep the marked tab in view inside its own strip; scrollIntoView would move the page too.
  useEffect(() => {
    const link = current && nav.current?.querySelector<HTMLElement>(`a[href="#${current}"]`);
    if (link && nav.current) nav.current.scrollLeft = link.offsetLeft - (nav.current.clientWidth - link.offsetWidth) / 2;
  }, [current]);
  return <CurrentSection value={current}><nav ref={nav} aria-label="Secciones de la vacante" className="pf-job-section-nav relative max-lg:motion-safe:scroll-smooth">{children}</nav></CurrentSection>;
}

export function SectionTab({ id, label, className }: { id: string; label: string; className?: string }) {
  const current = useContext(CurrentSection) === id;
  return <a href={`#${id}`} aria-current={current ? "true" : undefined} className={cn(className)}>{label}</a>;
}
