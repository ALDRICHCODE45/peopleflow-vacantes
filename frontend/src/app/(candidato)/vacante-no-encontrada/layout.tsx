import type { ReactNode } from "react";
import { PublicBoardHeader } from "@/components/public-board/board-header";
import { PublicBoardFooter } from "@/components/public-board/board-footer";
import { VacancyBreadcrumb } from "@/components/candidate-dashboard/vacancy-header";

/**
 * The public board's «vacante no encontrada» frame: the same connected header and marketing footer as /vacantes (S6; the
 * candidate shell steps aside here too, so the sidebar's header would have no provider), without the board's loading boundary.
 */
export default function VacanteNoEncontradaLayout({ children }: { children: ReactNode }) {
  return <>
    <PublicBoardHeader />
    <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-6 px-4 py-6 lg:px-6">
      {/* The rewrite keeps the visited /vacantes/<id> URL, so the board's breadcrumb leads back to «Vacantes». */}
      <VacancyBreadcrumb />
      {children}
    </main>
    <PublicBoardFooter />
  </>;
}
