"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Download, ZoomIn, ZoomOut } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { openPdf } from "@/lib/pdf/open";
import { cvPath, fetchPdf } from "../api";
import { InlineError, PortalSheet } from "./sheets";

const MAX_PAGES = 20;
/** Drawn wider than a phone so that zooming in stays sharp. */
const DRAWN_WIDTH = 720;

type State = { phase: "loading" | "ready" | "failed"; total: number; drawn: number };

/** The CV as pages, inside the portal: nothing to download, no other app to open. */
export function CvSheet({ open, onClose, submission, name }: { open: boolean; onClose: () => void; submission: string; name: string }) {
  const pages = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>({ phase: "loading", total: 0, drawn: 0 });
  const [attempt, setAttempt] = useState(0);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let destroy: (() => void) | undefined;
    setState({ phase: "loading", total: 0, drawn: 0 });
    setNear(false);
    void (async () => {
      try {
        const { task, draw } = await openPdf(await fetchPdf(submission, controller.signal));
        destroy = () => { void task.destroy(); };
        if (controller.signal.aborted) return destroy();
        const pdf = await task.promise;
        const total = Math.min(pdf.numPages, MAX_PAGES);
        pages.current?.replaceChildren();
        // One at a time, in order: the first page is on screen while the rest are still being drawn.
        for (let number = 1; number <= total; number += 1) {
          const canvas = await draw(await pdf.getPage(number), DRAWN_WIDTH);
          if (controller.signal.aborted) return;
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `CV de ${name}, página ${number} de ${pdf.numPages}`);
          canvas.className = "block h-auto w-full rounded-md bg-card shadow-sm";
          pages.current?.append(canvas);
          setState({ phase: "ready", total: pdf.numPages, drawn: number });
        }
      } catch {
        if (!controller.signal.aborted) setState({ phase: "failed", total: 0, drawn: 0 });
      }
    })();
    return () => { controller.abort(); destroy?.(); };
  }, [open, submission, name, attempt]);

  const count = state.total ? `${state.total} ${state.total === 1 ? "página" : "páginas"}` : state.phase === "failed" ? undefined : "Abriendo";
  return <PortalSheet open={open} onClose={onClose} tall title={`CV de ${name}`} description={count}
    footer={<div className="flex gap-2.5">
      <Button variant="outline" disabled={state.phase !== "ready"} aria-pressed={near} onClick={() => setNear(value => !value)} className="h-12 flex-1 rounded-xl text-[15px]">{near ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}{near ? "Alejar" : "Acercar"}</Button>
      <a href={cvPath(submission)} download className={cn(buttonVariants({ variant: "outline" }), "h-12 flex-1 rounded-xl text-[15px]")}><Download aria-hidden="true" />Descargar</a>
    </div>}>
    {state.phase === "failed" && <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-4">
      <InlineError>No pudimos mostrar el CV. Vuelve a intentar o descárgalo.</InlineError>
      <Button variant="outline" className="h-11 rounded-xl px-4 text-[15px]" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</Button>
    </div>}
    {state.phase === "loading" && <div aria-busy="true"><span role="status" className="sr-only">Abriendo el CV</span><Skeleton aria-hidden="true" className="aspect-[1/1.414] w-full rounded-md" /></div>}
    <div className={cn(near && "-mx-4 overflow-x-auto px-4")} data-swipe-ignore="">
      <div ref={pages} className={cn("grid gap-4", near && "w-[190%]")} hidden={state.phase !== "ready"} />
    </div>
    {state.phase === "ready" && state.drawn === MAX_PAGES && state.total > MAX_PAGES && <p className="mt-3 text-sm text-muted-foreground">Aquí ves las primeras {MAX_PAGES}. Descárgalo para leer el resto.</p>}
  </PortalSheet>;
}
