import type { ReactNode } from "react";
import { Departures } from "@/components/motion/travel";
import { cn } from "@/lib/utils";
import { PublicBoardHeader } from "@/components/public-board/board-header";
import { PublicBoardFooter } from "@/components/public-board/board-footer";
import { BoardFooterGate } from "@/components/public-board/board-footer-gate";
import { BOARD_MAIN } from "@/components/public-board/board-frame";
import { VacancyBreadcrumb } from "@/components/candidate-dashboard/vacancy-header";

/**
 * The public board's frame (odd/tasks/public-board-chrome.md S6, design 04 «Barra conectada»): the marketing site's header
 * and footer around the board, the same for every viewer, and no sidebar (the candidate shell steps aside on /vacantes*).
 * The content keeps its own h1 and server reads; the frame reads nothing per viewer (cacheable, S7). Width and the gap
 * under the bar are the site's (S8, board-frame.ts).
 */
export default function VacancyLayout({ children }: { children: ReactNode }) {
  return <>
    {/* «Ir al contenido» skip link: it jumps past the site navigation. */}
    <a href="#contenido-vacantes" className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-card focus:p-4 focus:text-foreground focus:outline-2 focus:outline-ring">Ir al contenido</a>
    <Departures />
    <PublicBoardHeader />
    <main id="contenido-vacantes" tabIndex={-1} className={cn(BOARD_MAIN, "outline-none max-lg:has-data-[slot=public-job-detail]:pt-3")}>
      <VacancyBreadcrumb />
      {children}
    </main>
    <BoardFooterGate><PublicBoardFooter /></BoardFooterGate>
  </>;
}
