"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The public board's way back, in the content under the «Marca mínima» bar (design 03: «← Vacantes / …»). Pathname only:
 * no identity or extra vacancy read. Below `lg` the vacancy's way back is in the header (vacancy-phone S3).
 * The board itself (`/vacantes`) has no crumb; its hero opens the page.
 */
export function VacancyBreadcrumb() {
  const pathname = usePathname();
  const segments = pathname?.split("/").filter(Boolean) ?? [];
  const jobId = segments[1];
  if (!jobId) return null;
  const postular = segments[2] === "postular";
  const parent = postular ? { label: "Detalle de la vacante", href: `/vacantes/${jobId}` } : { label: "Vacantes", href: "/vacantes" };
  return <nav aria-label="Ruta de navegación" className={cn("-my-2 flex min-w-0 items-center gap-2 text-sm", !postular && "max-lg:hidden")}>
    <Link href={parent.href} className="inline-flex min-h-10 min-w-0 items-center gap-1.5 rounded-sm text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:pf-focus-outline max-sm:font-medium max-sm:text-foreground">
      <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{parent.label}</span>
    </Link>
    <span aria-hidden="true" className="shrink-0 text-muted-foreground max-sm:hidden">/</span>
    {/* Phones keep only the back link; the current crumb stays announced. */}
    <span aria-current="page" className="min-w-0 truncate font-medium text-foreground max-sm:sr-only">{postular ? "Postulación" : "Detalle de la vacante"}</span>
  </nav>;
}
