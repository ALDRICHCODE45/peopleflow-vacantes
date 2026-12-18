import type { ReactNode } from "react";
import { PublicBoardHeader } from "@/components/public-board/board-header";
import { PublicBoardFooter } from "@/components/public-board/board-footer";
import { BoardFooterGate } from "@/components/public-board/board-footer-gate";
import { VacancyBreadcrumb } from "@/components/candidate-dashboard/vacancy-header";

/**
 * The public board's frame (odd/tasks/public-board-chrome.md S6, design 04 «Barra conectada»): the marketing site's header
 * and footer around the board, the same for every viewer, and no sidebar (the candidate shell steps aside on /vacantes*).
 * The content keeps its own h1 and server reads; the frame reads nothing per viewer (cacheable, S7).
 */
export default function VacancyLayout({ children }: { children: ReactNode }) {
  return <>
    {/* «Ir al contenido» skip link: it jumps past the site navigation. */}
    <a href="#contenido-vacantes" className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-card focus:p-4 focus:text-foreground focus:outline-2 focus:outline-ring">Ir al contenido</a>
    <PublicBoardHeader />
    <main id="contenido-vacantes" tabIndex={-1} className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-6 px-4 py-6 outline-none lg:px-6">
      <VacancyBreadcrumb />
      {children}
    </main>
    <BoardFooterGate><PublicBoardFooter /></BoardFooterGate>
  </>;
}
