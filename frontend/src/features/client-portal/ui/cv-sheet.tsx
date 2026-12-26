"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Download, ZoomIn, ZoomOut } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { openPdf } from "@/lib/pdf/open";
import { cvPath, fetchPdf } from "../api";
import { InlineError, PortalSheet } from "./sheets";
import { MAX, MIN, STEP, useZoom } from "./zoom";

const MAX_PAGES = 20;
/** Every page is drawn this wide: sharp on a phone until almost twice its size. */
const DRAWN_WIDTH = 720;
/** Device pixels. Safari draws nothing on a canvas of more than 16 megapixels. */
const WIDEST = 3300;
/** How many pages may be drawn bigger at once: each one takes tens of megabytes. */
const SHARP_PAGES = 2;

type State = { phase: "loading" | "ready" | "failed"; total: number; drawn: number };
type Draw = Awaited<ReturnType<typeof openPdf>>["draw"];
type Page = { proxy: Parameters<Draw>[0]; canvas: HTMLCanvasElement; width: number };

/** The CV as pages, inside the portal: nothing to download, no other app to open. */
export function CvSheet({ open, onClose, submission, name }: { open: boolean; onClose: () => void; submission: string; name: string }) {
  const [state, setState] = useState<State>({ phase: "loading", total: 0, drawn: 0 });
  const [attempt, setAttempt] = useState(0);
  const { box, sheet, scale, by } = useZoom(open && state.phase === "ready");
  const pages = useRef<HTMLDivElement>(null);
  const drawn = useRef<Page[]>([]);
  const draw = useRef<Draw | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let destroy: (() => void) | undefined;
    setState({ phase: "loading", total: 0, drawn: 0 });
    void (async () => {
      try {
        const opened = await openPdf(await fetchPdf(submission, controller.signal));
        destroy = () => { void opened.task.destroy(); };
        if (controller.signal.aborted) return destroy();
        const pdf = await opened.task.promise;
        const total = Math.min(pdf.numPages, MAX_PAGES);
        draw.current = opened.draw;
        drawn.current = [];
        pages.current?.replaceChildren();
        // One at a time, in order: the first page is on screen while the rest are still being drawn.
        for (let number = 1; number <= total; number += 1) {
          const proxy = await pdf.getPage(number);
          const canvas = await opened.draw(proxy, DRAWN_WIDTH);
          if (controller.signal.aborted) return;
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `CV de ${name}, página ${number} de ${pdf.numPages}`);
          canvas.className = "block h-auto w-full rounded-md bg-card shadow-sm";
          pages.current?.append(canvas);
          drawn.current.push({ proxy, canvas, width: DRAWN_WIDTH });
          setState({ phase: "ready", total: pdf.numPages, drawn: number });
        }
      } catch {
        if (!controller.signal.aborted) setState({ phase: "failed", total: 0, drawn: 0 });
      }
    })();
    return () => { controller.abort(); destroy?.(); draw.current = null; drawn.current = []; };
  }, [open, submission, name, attempt]);

  // Bigger pages need more pixels: the ones being looked at are drawn again, and the rest go back to the usual size.
  useEffect(() => {
    const view = box.current;
    if (!view || state.phase !== "ready") return;
    let timer = 0;
    let stopped = false;
    const sharpen = async () => {
      const wanted = Math.min(Math.ceil(view.clientWidth * scale), Math.floor(WIDEST / Math.min(Math.max(window.devicePixelRatio || 1, 1), 3)));
      const seen = view.getBoundingClientRect();
      let left = wanted > DRAWN_WIDTH ? SHARP_PAGES : 0;
      for (const page of drawn.current) {
        const place = page.canvas.getBoundingClientRect();
        const width = left > 0 && place.bottom > seen.top && place.top < seen.bottom ? wanted : DRAWN_WIDTH;
        if (width === wanted) left -= 1;
        if (width === page.width || !draw.current) continue;
        page.width = width;
        const canvas = await draw.current(page.proxy, width).catch(() => null);
        if (stopped) { page.width = 0; return; }
        if (!canvas) continue;
        for (const { name: key, value } of page.canvas.attributes) if (key !== "width" && key !== "height") canvas.setAttribute(key, value);
        // The old one stays until this one is ready, and gives its memory back at once.
        page.canvas.replaceWith(canvas);
        page.canvas.width = page.canvas.height = 0;
        page.canvas = canvas;
      }
    };
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(() => void sharpen(), 160); };
    soon();
    if (scale > MIN) view.addEventListener("scroll", soon, { passive: true });
    return () => { stopped = true; window.clearTimeout(timer); view.removeEventListener("scroll", soon); };
  }, [box, scale, state.phase]);

  const count = state.total ? `${state.total} ${state.total === 1 ? "página" : "páginas"}` : state.phase === "failed" ? undefined : "Abriendo";
  const ready = state.phase === "ready";
  return <PortalSheet open={open} onClose={onClose} tall bare title={`CV de ${name}`} description={count}
    footer={<div className="flex items-center gap-2">
      <Button variant="outline" size="icon" aria-label="Alejar" disabled={!ready || scale <= MIN} onClick={() => by(1 / STEP)} className="size-12 rounded-xl"><ZoomOut aria-hidden="true" className="size-5" /></Button>
      <span role="status" className="w-13 text-center text-sm font-medium text-muted-foreground tabular-nums">{Math.round(scale * 100)} %</span>
      <Button variant="outline" size="icon" aria-label="Acercar" disabled={!ready || scale >= MAX} onClick={() => by(STEP)} className="size-12 rounded-xl"><ZoomIn aria-hidden="true" className="size-5" /></Button>
      <a href={cvPath(submission)} download className={cn(buttonVariants({ variant: "outline" }), "h-12 min-w-0 flex-1 rounded-xl text-[15px]")}><Download aria-hidden="true" />Descargar</a>
    </div>}>
    <div ref={box} tabIndex={ready ? 0 : undefined} role="group" aria-label={`Páginas del CV de ${name}`} data-swipe-ignore={scale > MIN ? "" : undefined}
      className="min-h-0 flex-1 touch-pan-x touch-pan-y overflow-auto overscroll-contain bg-muted outline-none focus-visible:pf-focus-outline-inset">
      {state.phase === "failed" && <div className="m-4 flex flex-col items-start gap-3 rounded-2xl bg-card p-4">
        <InlineError>No pudimos mostrar el CV. Vuelve a intentar o descárgalo.</InlineError>
        <Button variant="outline" className="h-11 rounded-xl px-4 text-[15px]" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</Button>
      </div>}
      {state.phase === "loading" && <div aria-busy="true" className="p-4"><span role="status" className="sr-only">Abriendo el CV</span><Skeleton aria-hidden="true" className="aspect-[1/1.414] w-full rounded-md" /></div>}
      {/* Margins in % grow with the pages, so that the point under the fingers does not drift. */}
      <div ref={sheet} hidden={!ready} className="w-full will-change-transform">
        <div ref={pages} className="p-[4%] [&>canvas+canvas]:mt-[4%]" />
        {ready && state.drawn === MAX_PAGES && state.total > MAX_PAGES && <p className="px-4 pb-4 text-sm text-muted-foreground">Aquí ves las primeras {MAX_PAGES}. Descárgalo para leer el resto.</p>}
      </div>
    </div>
  </PortalSheet>;
}
