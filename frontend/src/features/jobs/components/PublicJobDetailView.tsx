import { Fragment, type ComponentProps, type ReactNode } from "react";
import { Arriving } from "@/components/motion/travel";
import { SavedJobControl } from "@/features/saved-vacancies/save-control";
import { BanknoteIcon, CalendarDaysIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card as SurfaceCard, CardContent as SurfaceContent, CardDescription as SurfaceDescription, CardHeader as SurfaceHeader, CardTitle as SurfaceTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { DraftRichDescriptionContent } from "../drafts/ui/draft-rich-description";
import { PublicApplyLink } from "./public-apply-link";
import { PublicOwnerActions } from "./public-owner-actions";
import { formatPublishedDate } from "../formatters";
import type { PublicJobDetail } from "../types";
import type { DraftPublicDetail } from "./public-detail-presentation";
import { PublicCompanyAvatar } from "./PublicCompanyAvatar";
import { PublicApplicants, PublicScreeningInfo } from "./public-application-info";
import { PublicJobFacts, PublicPhoneFacts, publicJobHeroFacts } from "./public-job-facts";
import { publicDetailBenefits, publicDetailSections } from "./public-detail-content";
import { PublicRequirementsProfile } from "./public-requirements-profile";
import { RequirementsText } from "./requirements-text";
import { BenefitsList } from "./benefits-list";
import { SectionTab, SectionTabs } from "./section-tabs";
import { VacancyReadingHeader } from "./vacancy-reading-header";
import { PublicSalary } from "./public-salary";
import { PublicShareButton } from "./public-share-button";
import { PUBLIC_ACTION_CARD, PUBLIC_DETAIL_ASIDE, PUBLIC_DETAIL_BODY, PUBLIC_DETAIL_CARD, PUBLIC_DETAIL_GRID, PUBLIC_DETAIL_HEADER, PUBLIC_DETAIL_HERO, PUBLIC_DETAIL_SECTION, IDLE_STATUS_SLOT_COLLAPSED, READING_ANCHOR, READING_ARTICLE, READING_BODY, READING_FACTS, READING_FLAT, READING_HEADER, READING_PAY, READING_TABS } from "./public-vacancy-layout";

/** The modal owns the surface in previews: semantic groups, not nested Cards. */
function PreviewSection({ children }: ComponentProps<"div">) { return <section className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">{children}</section>; }
function PreviewHeader({ children, className }: ComponentProps<"div">) { return <header className={cn("grid auto-rows-min items-start gap-2", className)}>{children}</header>; }
function PreviewContent({ children, className }: ComponentProps<"div">) { return <div className={cn("flex min-w-0 flex-col gap-6", className)}>{children}</div>; }
function PreviewText({ children, className }: ComponentProps<"div">) { return <div className={className}>{children}</div>; }

type Props = ({ job: PublicJobDetail; preview?: false; companyLoading?: never } | { job: DraftPublicDetail; preview: true; companyLoading?: boolean }) & { belowContent?: ReactNode; companyTab?: ReactNode };

/** Shared content; only modal surfaces and unavailable live actions differ. */
export function PublicJobDetailView({ job, preview = false, companyLoading = false, belowContent, companyTab }: Props) {
  /** Classes of the one-column reading layout: the real page only. */
  const reading = (classes: string) => preview ? undefined : classes;
  const company = job.company;
  const hasCompanySlot = company !== null || companyLoading;
  const Card = preview ? PreviewSection : SurfaceCard;
  const CardHeader = preview ? PreviewHeader : SurfaceHeader;
  const CardContent = preview ? PreviewContent : SurfaceContent;
  const CardTitle = preview ? PreviewText : SurfaceTitle;
  const CardDescription = preview ? PreviewText : SurfaceDescription;
  const sections = publicDetailSections(job);
  const benefits = publicDetailBenefits(job);
  return <article data-slot="public-job-detail" className={cn("flex w-full flex-col gap-6", reading(READING_ARTICLE))}>
    {companyLoading && <span role="status" className="sr-only">Cargando empresa</span>}
    <Card className={cn(PUBLIC_DETAIL_HERO, reading(READING_FLAT))}>
      {/* The owner verbs' third column exists only while their slot is shown (S2): every other viewer keeps the full title width.
          Before hydration the cached HTML holds the hint-pending slot for everyone (S7); when the pre-paint hint hides it
          (visitor, known candidate) the column goes too, or its empty track's gap would narrow the title until React drops it. */}
      <CardHeader className={cn(hasCompanySlot && PUBLIC_DETAIL_HEADER, hasCompanySlot && "lg:has-[[data-owner-actions]]:grid-cols-[4rem_minmax(0,1fr)_auto] lg:[html[data-pf-role-hint=none]_&]:has-[[data-role-hint-pending]]:grid-cols-[4rem_minmax(0,1fr)] lg:[html[data-pf-role-hint=candidate]_&]:has-[[data-role-hint-pending]]:grid-cols-[4rem_minmax(0,1fr)]", reading(READING_HEADER))}>
        {hasCompanySlot && <div className={cn("col-start-1 row-span-3 row-start-1", reading("max-lg:row-span-1 max-lg:[&_[data-company-logo-tile]]:size-12"))}>{companyLoading ? <Skeleton aria-hidden="true" className="size-16 rounded-2xl" /> : company && <PublicCompanyAvatar company={company} detail />}</div>}
        {hasCompanySlot && <CardDescription className={cn("col-start-2 row-start-1", reading("max-lg:self-center max-lg:text-base max-lg:text-foreground"))}>{companyLoading ? <Skeleton aria-hidden="true" className="h-5 w-36 max-w-full" /> : company?.name}</CardDescription>}
        <CardTitle className={cn("min-w-0", hasCompanySlot && "col-start-2 row-start-2", reading("max-lg:col-span-full max-lg:col-start-1"))}><h1 className={cn("font-heading text-2xl font-semibold tracking-tight text-balance break-words sm:text-4xl", reading("max-sm:text-[1.75rem] max-sm:leading-[1.15]"))}><Arriving id={`job:${job.id}`}>{job.title}</Arriving></h1>{!preview && <VacancyReadingHeader title={job.title} company={company?.name} />}</CardTitle>
        <div className={cn("flex min-w-0 flex-wrap gap-2", hasCompanySlot && "col-start-2 row-start-3", reading("max-lg:hidden"))}>{publicJobHeroFacts(job).map(({ key, value, Icon }) => <Badge key={key} variant="secondary">{key === "work_mode" && <Icon aria-hidden="true" />}{value}</Badge>)}</div>
        {!preview && job.source === "vacancy" && <PublicOwnerActions jobId={job.id} title={job.title} className={hasCompanySlot ? "col-span-full row-start-4 lg:col-span-1 lg:col-start-3 lg:row-span-3 lg:row-start-1 lg:self-start" : "mt-2"} />}
      </CardHeader>
      {!preview && job.published_at && <CardContent className={READING_FACTS}><PublicPhoneFacts job={job} /><p className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-4 shrink-0" /><span>Publicada el <time dateTime={job.published_at}>{formatPublishedDate(job.published_at)}</time></span></p></CardContent>}
    </Card>
    <div className={cn(PUBLIC_DETAIL_GRID, reading(READING_FLAT))}>
      <div className={cn("flex min-w-0 flex-col gap-6", reading(READING_BODY))}>
        <Card className={cn(PUBLIC_DETAIL_CARD, reading("max-lg:hidden"))}>
          <CardHeader><CardTitle><h2 className="text-lg font-semibold">La vacante de un vistazo</h2></CardTitle></CardHeader>
          <CardContent><PublicJobFacts job={job} /></CardContent>
        </Card>
        {sections.length > 0 && <Card className={cn(PUBLIC_DETAIL_CARD, reading(READING_FLAT))}>
          <CardHeader className={reading(READING_TABS)}><SectionTabs>{sections.map(section => <SectionTab key={section.id} id={section.id} label={section.label} />)}{companyTab}</SectionTabs></CardHeader>
          <CardContent className={cn(PUBLIC_DETAIL_BODY, reading("max-lg:gap-7 max-lg:px-0 max-lg:text-base max-lg:[overflow-wrap:anywhere]"))}>
            {sections.map(({ id }, index) => <Fragment key={id}>
              {index > 0 && <Separator />}
              <section id={id} className={cn(PUBLIC_DETAIL_SECTION, reading(READING_ANCHOR))}>
                {id === "descripcion" && <>
                  <h2 className="text-xl font-semibold tracking-tight">Sobre la vacante</h2>
                  <div className="pf-job-description max-w-prose break-words">
                    {job.source === "vacancy" && job.description !== null
                      ? <DraftRichDescriptionContent description={job.description} />
                      : <div className="flex flex-col gap-5">{job.description_plain.split(/\n\s*\n/u).map((text, key) => <p key={key} className="whitespace-pre-line">{text}</p>)}</div>}
                  </div>
                </>}
                {id === "requisitos" && <>
                  <div className="flex flex-col gap-2"><h2 className="text-xl font-semibold tracking-tight">Lo que buscamos</h2><p className={cn("text-muted-foreground", reading("max-lg:hidden"))}>Conocimientos y experiencia para este puesto.</p></div>
                  <PublicRequirementsProfile profile={job.requirements_profile} />
                  {job.requirements.required?.trim() && <div className="flex max-w-prose flex-col gap-4"><h3 className="font-semibold">Requisitos indispensables</h3><RequirementsText text={job.requirements.required} /></div>}
                  {job.requirements.preferred?.trim() && <div className="flex max-w-prose flex-col gap-4"><h3 className="font-semibold">También valoramos</h3><RequirementsText text={job.requirements.preferred} /></div>}
                </>}
                {id === "habilidades" && <>
                  <h2 className="text-xl font-semibold tracking-tight">Habilidades</h2>
                  <ul className="flex flex-wrap gap-2">{job.skills.map((skill, key) => <li key={key} className="min-w-0 max-w-full"><Badge variant="secondary" className="h-auto max-w-full whitespace-normal break-words">{skill}</Badge></li>)}</ul>
                </>}
                {id === "beneficios" && <>
                  <div className="flex flex-col gap-2"><h2 className="text-xl font-semibold tracking-tight">Beneficios para ti</h2><p className={cn("text-muted-foreground", reading("max-lg:hidden"))}>Más allá de tu compensación.</p></div>
                  <BenefitsList benefits={benefits} />
                </>}
              </section>
            </Fragment>)}
          </CardContent>
        </Card>}
        {belowContent}
      </div>
      <aside aria-label="Compensación y postulación" className={cn(PUBLIC_DETAIL_ASIDE, reading(READING_PAY))}>
        <Card className={cn(PUBLIC_ACTION_CARD, reading(READING_FLAT))}>
          <CardHeader className={reading("max-lg:sr-only")}><CardTitle><h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><BanknoteIcon aria-hidden="true" className="size-5" />Compensación</h2></CardTitle></CardHeader>
          <CardContent className={cn("flex flex-col gap-6", reading("max-lg:gap-4 max-lg:px-0"))}>
            <div data-pf-main-pay=""><PublicSalary job={job} detail /></div>
            <Separator className={reading("max-lg:hidden")} />
            {/* The idle status slot under the apply row reserves 40 px: it gives that height back (never display:none, so its live region stays mounted). */}
            <div data-public-actions="" className={cn("flex flex-col gap-2", IDLE_STATUS_SLOT_COLLAPSED)}>
              {/* Legacy catalog rows have no apply endpoint: an honest note, never a dead-end CTA. */}
              {preview ? <Button type="button" disabled className="h-12 w-full">Disponible al publicar</Button> : job.source === "legacy" ? <>
                <p className="text-sm text-muted-foreground">Esta vacante no recibe postulaciones en línea.</p>
                <SavedJobControl jobId={job.id} title={job.title} placement="detail" />
              </> :
                // Wherever the phone bar is on the page, it carries these two (vacancy-phone S4).
                <div className="max-lg:[body:has([data-pf-apply-bar])_&]:hidden"><SavedJobControl jobId={job.id} title={job.title} placement="detail"><PublicApplyLink jobId={job.id} /></SavedJobControl></div>}
              {/* Below lg «Compartir» lives in the header. */}
              {!preview && <div className="max-lg:hidden"><PublicShareButton title={job.title} company={company?.name} /></div>}
              {(job.applicants !== null || job.screening_questions !== null) && <div data-public-application-info="" className={cn("flex flex-col items-center gap-1.5 pt-1 text-sm text-muted-foreground", reading("max-lg:items-start max-lg:pt-0"))}>
                <PublicApplicants applicants={job.applicants} />
                <PublicScreeningInfo count={job.screening_questions} />
              </div>}
            </div>
          </CardContent>
        </Card>
      </aside>
    </div>
  </article>;
}
