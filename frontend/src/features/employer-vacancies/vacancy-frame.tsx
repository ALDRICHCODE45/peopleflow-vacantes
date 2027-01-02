"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Ellipsis, ExternalLink, FilePenLine } from "lucide-react";
import { cn } from "cn";
import { Arriving } from "@/components/motion/travel";
import { SiteHeader } from "@/components/company-dashboard/site-header";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { Badge } from "@/components/ui/badge";
import { Mark } from "@/components/motion/mark";
import { Pending } from "@/components/motion/pending";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { STAKEHOLDER_VACANCIES } from "@/features/identity/stakeholder-routes";
import { BoardLifecycle } from "@/features/pipeline-movement/board-lifecycle";
import type { CloseCoverage, Lifecycle } from "@/features/vacancy-lifecycle/model";
import { publicationStatus } from "@/features/vacancy-lifecycle/publication-status";
import { ReplacementBadges, ReplacementTags } from "@/features/vacancy-lifecycle/ui/replacement-badges";
import type { DocumentOverview } from "@/features/vacancy-documents/model";
import { ShareSubmenu } from "@/features/jobs/components/share-menu";
import { hasPublicPage, isEditablePublication, vacancyEditorHref, vacancyPipelineHref, vacancyPublicHref } from "./model";
import { VacancyTabRowContext } from "./vacancy-frame-slot";

export type VacancyTab = "pipeline" | "mapa" | "documentos" | "configuracion";
const TABS: Record<VacancyTab, { label: string; href: (vacancyId: string) => string }> = {
  pipeline: { label: "Pipeline", href: vacancyPipelineHref },
  mapa: { label: "Mapa", href: vacancyId => `/empresa/vacantes/${vacancyId}/mapa` },
  documentos: { label: "Documentos", href: vacancyId => `/empresa/vacantes/${vacancyId}/documentos` },
  // Desktop goes straight to /proceso; on phone, onClick overrides to the section list.
  configuracion: { label: "Configuración", href: vacancyId => `/empresa/vacantes/${vacancyId}/configuracion/proceso` },
};

/** S11: an employer sees every tab; a stakeholder enters the vacancy and sees only Documentos (read-only, download only). */
export function vacancyTabsFor(audience: "employer" | "stakeholder"): readonly VacancyTab[] {
  return audience === "stakeholder" ? ["documentos"] : ["pipeline", "mapa", "documentos", "configuracion"];
}

const TAB_CLASS = cn(
  "-mb-px flex min-h-10 items-center justify-center border-b-2 border-transparent px-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors sm:min-h-11",
  "hover:text-foreground focus-visible:pf-focus-outline aria-[current=page]:border-primary-text aria-[current=page]:text-foreground",
  // Phones: the artboard's segmented control, the current segment raised on a muted track.
  "max-sm:mb-0 max-sm:rounded-[10px] max-sm:border-b-0 max-sm:px-1.5 max-sm:text-[13px] max-sm:aria-[current=page]:bg-background max-sm:aria-[current=page]:shadow-sm dark:max-sm:aria-[current=page]:bg-foreground/10 dark:max-sm:aria-[current=page]:shadow-none",
);

type Props = {
  vacancyId: string;
  active: VacancyTab;
  /** The vacancy title once read; `undefined` shows `fallbackTitle` (while loading as a skeleton, after a failed read as text). */
  title?: string | undefined;
  fallbackTitle?: string;
  loading?: boolean;
  /** The lifecycle the caller already read (the seed, then the board's live one): state badges and the date lines come from it. */
  lifecycle?: Lifecycle | undefined;
  /** The publication read's date, used when the lifecycle carries none. */
  publishedAt?: string | null;
  /** The live coverage «Cubierta al cierre» needs: the board's on the pipeline tab, the draft list row's on the others (`readClosedCoverage`). */
  coverage?: CloseCoverage | undefined;
  /** False while the publication read failed: no state badge is invented. */
  showStatus?: boolean;
  /**
   * S11/S12: who is looking. A stakeholder gets Documentos only and the back crumb to the stakeholder list; the employer default
   * is every tab and the portfolio crumb. An explicit `tabs` wins over the audience's.
   */
  audience?: "employer" | "stakeholder";
  /**
   * The `vacancy` header of `document-overview`, for a stakeholder (who has no lifecycle read): the state badge and the
   * «Reemplazo»/«Privada» tags come from it when no `lifecycle` is given. It carries no dates.
   */
  vacancy?: DocumentOverview["vacancy"];
  /** Which tabs to offer; `[]` hides the tab row (the vacancy cannot be opened). */
  tabs?: readonly VacancyTab[];
  /** The live board owns a viewport-high frame on desktop; every other tab keeps page scrolling. */
  fill?: boolean;
  children: ReactNode;
};

type Identity = Pick<Props, "title" | "lifecycle" | "publishedAt" | "coverage" | "vacancy">;
/** Each tab reads on its own: while the next one does, the name and the state of the same vacancy stay instead of blinking. */
let lastSeen: { who: string; identity: Identity } | null = null;
/** Tests only. */
export const forgetVacancy = () => { lastSeen = null; };

/**
 * S9: the one frame of an employer vacancy. Above the tabs an identity row (title, state/«Reemplazo»/«Privada» badges, dates and
 * close reason); the tabs Pipeline · Documentos · Configuración as plain links; then the tab's content. The top bar keeps only the
 * menu, the «‹ Vacantes» crumb and the theme toggle. The caller passes what its own read already produced, so the frame reads nothing.
 */
export function VacancyFrame({ vacancyId, active, fallbackTitle = "Vacante", loading: reading = false, showStatus = true, audience = "employer", tabs = vacancyTabsFor(audience), fill = false, children, ...given }: Props) {
  const router = useRouter();
  const who = `${audience}:${vacancyId}`, kept = lastSeen?.who === who ? lastSeen.identity : null, loading = reading && !kept;
  // What this tab has not said yet is what the one before said.
  const title = given.title ?? (reading ? kept?.title : undefined), lifecycle = given.lifecycle ?? kept?.lifecycle, vacancy = given.vacancy ?? kept?.vacancy, publishedAt = given.publishedAt ?? kept?.publishedAt, coverage = given.coverage ?? kept?.coverage;
  const { title: readTitle, lifecycle: readLifecycle, publishedAt: readDate, coverage: readCoverage, vacancy: readVacancy } = given;
  useEffect(() => {
    if (reading || !readTitle) return;
    const before = lastSeen?.who === who ? lastSeen.identity : {};
    lastSeen = { who, identity: { title: readTitle, lifecycle: readLifecycle ?? before.lifecycle, publishedAt: readDate ?? before.publishedAt, coverage: readCoverage ?? before.coverage, vacancy: readVacancy ?? before.vacancy } };
  }, [reading, who, readTitle, readLifecycle, readDate, readCoverage, readVacancy]);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // On phone, the Configuración tab shows the section list instead of jumping to /proceso.
  const handleConfigClick = useCallback((e: React.MouseEvent) => {
    if (!window.matchMedia("(min-width: 768px)").matches) {
      e.preventDefault();
      router.push(`/empresa/vacantes/${vacancyId}/configuracion`);
    }
  }, [router, vacancyId]);
  const status = lifecycle ? publicationStatus(lifecycle.publication, "accent", lifecycle.process)
    : vacancy ? publicationStatus(vacancy.publication, "accent", vacancy.process ?? undefined) : undefined;
  // The way back to the editor, and sharing, belong to a live vacancy; a stakeholder gets neither. A private replacement has no public page.
  const live = audience === "employer" && !reading && given.lifecycle?.publication ? given.lifecycle.publication : null;
  const editable = live !== null && isEditablePublication(live);
  const publicPage = live !== null && hasPublicPage({ status: live, visibility: lifecycle?.visibility });
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", fill && "md:h-full md:flex-none md:overflow-hidden")} aria-busy={reading}>
      {/* `title={null}` (not omitted: that reads «Dashboard») leaves only menu, back crumb and theme toggle. */}
      <SiteHeader title={null} parent={{ label: "Vacantes", href: audience === "stakeholder" ? STAKEHOLDER_VACANCIES : "/empresa/vacantes" }} />
      <div className="@container/main flex min-h-0 flex-1 flex-col">
        <DashboardPageContent width="screen-2xl" className="min-h-0 flex-1 gap-0">
          {/* The top-bar crumb reads as plain text on desktop: a stakeholder, who has no tabs to leave by, gets an explicit way back. */}
          {audience === "stakeholder" && <Link href={STAKEHOLDER_VACANCIES} data-pf-vacancy-back="" className="mb-2 inline-flex min-h-10 w-fit shrink-0 items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:pf-focus-outline"><ArrowLeft aria-hidden="true" className="size-4" />Volver a Vacantes</Link>}
          <div data-pf-vacancy-identity="" className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-1 pb-1 max-sm:pb-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
              {loading
                ? <><h1 className="sr-only">{fallbackTitle}</h1><Skeleton aria-hidden="true" className="h-7 w-64 max-w-full" /><Skeleton aria-hidden="true" className="h-5 w-20" /></>
                : <h1 className="font-heading text-xl font-semibold tracking-tight [overflow-wrap:anywhere]"><Arriving id={`vacancy:${vacancyId}`}>{title ?? fallbackTitle}</Arriving></h1>}
              {!loading && showStatus && status && (lifecycle || vacancy) && <><Badge variant={status.variant} dot>{status.label}</Badge>{lifecycle ? <ReplacementBadges lifecycle={lifecycle} /> : <ReplacementTags kind={vacancy?.kind} visibility={vacancy?.visibility} />}</>}
            </div>
            <div className="flex min-w-0 items-center gap-3 sm:ml-auto">
              <div className="flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground empty:hidden sm:text-right">
                {lifecycle && <BoardLifecycle lifecycle={lifecycle} publishedAt={publishedAt} {...(coverage ? { coverage } : {})} />}
              </div>
              {(editable || publicPage) && <VacancyActionsMenu vacancyId={vacancyId} title={title ?? fallbackTitle} editable={editable} publicPage={publicPage} />}
            </div>
          </div>
          {tabs.length > 0 && <div data-pf-vacancy-tabs="" className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b max-sm:grid max-sm:border-b-0">
            <nav aria-label="Secciones de la vacante">
              <ul className="relative flex gap-7 max-sm:gap-0.5 max-sm:rounded-2xl max-sm:bg-muted max-sm:p-1">
                <Mark line id="vacancy" className="bg-background shadow-sm [--ink:var(--primary-text)] max-sm:rounded-[10px] dark:bg-foreground/10 dark:shadow-none" />
                {tabs.map(tab => <li key={tab} className="flex max-sm:min-w-0 max-sm:flex-auto">
                  <Link href={TABS[tab].href(vacancyId)} onClick={tab === "configuracion" ? handleConfigClick : undefined} aria-current={tab === active ? "page" : undefined} className={cn(TAB_CLASS, "max-sm:flex-1")}>{TABS[tab].label}<Pending /></Link>
                </li>)}
              </ul>
            </nav>
            <div ref={setSlot} className="min-w-0 empty:hidden" />
          </div>}
          <VacancyTabRowContext.Provider value={tabs.length > 0 ? slot : undefined}>
            <div data-pf-view="" className="flex min-h-0 flex-1 flex-col gap-5 pt-4 md:gap-6">{children}</div>
          </VacancyTabRowContext.Provider>
        </DashboardPageContent>
      </div>
    </div>
  );
}

/**
 * S2: a live vacancy's actions in one ⋯ menu at the identity row's right end: back to the editor, the public page (new tab) and
 * «Compartir» as a submenu. The copy outcome is a toast plus this row's `sr-only` status, since the menu closes on activation.
 */
function VacancyActionsMenu({ vacancyId, title, editable, publicPage }: { vacancyId: string; title: string; editable: boolean; publicPage: boolean }) {
  const [message, setMessage] = useState("");
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Acciones de la publicación" />}><Ellipsis aria-hidden="true" /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-52">
        {editable && <DropdownMenuItem className="min-h-10 whitespace-nowrap" render={<Link href={vacancyEditorHref(vacancyId)} />}><FilePenLine aria-hidden="true" />Editar publicación</DropdownMenuItem>}
        {publicPage && <DropdownMenuItem className="min-h-10 whitespace-nowrap" render={<Link href={vacancyPublicHref(vacancyId)} target="_blank" rel="noopener noreferrer" />}><ExternalLink aria-hidden="true" />Ver página pública<span className="sr-only"> (se abre en una pestaña nueva)</span></DropdownMenuItem>}
        {publicPage && <ShareSubmenu title={title} url={vacancyPublicHref(vacancyId)} onOutcome={setMessage} />}
      </DropdownMenuContent>
    </DropdownMenu>
    <p role="status" className="sr-only">{message}</p>
  </>;
}
