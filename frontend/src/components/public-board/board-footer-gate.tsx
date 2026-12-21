"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * The marketing footer goes under the board, but not under the application form (`/vacantes/<id>/postular`): a task with a
 * clear end keeps its exits to the form's own (back to the vacancy, the header), not a dozen site links below the
 * «Enviar postulación» step (enclosed-checkout practice). Path only: no session, the HTML stays cacheable (S7).
 */
export function BoardFooterGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  return /\/postular\/?$/.test(pathname) ? null : children;
}
