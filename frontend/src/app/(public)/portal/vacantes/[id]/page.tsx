import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cn } from "cn";
import { ChevronLeft, Mail, SearchX } from "lucide-react";
import { calendarDay } from "@/features/client-portal/dates";
import { givenName } from "@/features/client-portal/model";
import { readBatches, readMe, readVacancy } from "@/features/client-portal/server";
import { Access, FreshOnReturn } from "@/features/client-portal/ui/access";
import { AgencyBar, BigButton, Notice, NoticeIcon, PersonAvatar, PortalPage } from "@/features/client-portal/ui/parts";
import { SentGroups } from "@/features/client-portal/ui/vacancy-list";
import { VacancyRoad } from "@/features/client-portal/ui/vacancy-road";
import { VacancyTimes } from "@/features/client-portal/ui/vacancy-times";
import { targetText, vacancyLine } from "@/features/client-portal/vacancies";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const vacancy = UUID.test(id) ? await readVacancy(id) : null;
  return { title: { absolute: vacancy?.ok ? vacancy.data.title : "Tus vacantes" } };
}

/** One vacancy with its path open: who is where, how long it has taken and what they were sent. */
export default async function PortalVacancyPage({ params }: Props) {
  const { id } = await params;
  if (!UUID.test(id)) redirect("/portal/vacantes");
  const [me, vacancy, batches] = await Promise.all([readMe(), readVacancy(id), readBatches()]);
  if (!me.ok) {
    if (me.reason === "unavailable") throw new Error("client portal unavailable");
    redirect("/portal");
  }
  const groups = batches.ok ? batches.data.items : [];
  const bar = <AgencyBar agency={me.data.agency_name} action={<Access me={me.data} groups={groups.length} />} className="mx-auto w-full max-w-280 sm:min-h-18 sm:px-8" />;
  if (!vacancy.ok) {
    if (vacancy.reason !== "unknown") throw new Error("client portal unavailable");
    return <PortalPage>{bar}<Notice icon={<NoticeIcon><SearchX /></NoticeIcon>} title="Esta vacante ya no está aquí" action={<BigButton nativeButton={false} className="w-full" render={<Link href="/portal/vacantes" prefetch={false} />}>Ver tus vacantes</BigButton>}><p>Puede que ya no la compartan contigo. Si la esperabas, escríbele a tu reclutador.</p></Notice></PortalPage>;
  }
  const { title, contact, path, stops, times, openings, hired } = vacancy.data, today = calendarDay(new Date(), "America/Mexico_City"), target = targetText(vacancy.data, today);
  const aside = groups.some(batch => batch.vacancy_id === id);
  const main = Boolean(path && stops) || Boolean(times && times.ours + times.yours > 0);
  return <PortalPage>
    <FreshOnReturn />
    {bar}
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto w-full max-w-280 px-5 pb-12 sm:px-8">
      <Link href="/portal/vacantes" prefetch={false} className="-ml-1.5 inline-flex min-h-11 items-center gap-1 rounded-xl pr-2.5 text-[15px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:pf-focus-outline"><ChevronLeft aria-hidden="true" className="size-5" />Tus vacantes</Link>
      <div className="flex flex-col gap-4 pt-1 pb-5 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="min-w-0"><h1 className="text-[27px] leading-[1.15] font-semibold tracking-tight text-balance break-words sm:text-[32px]">{title}</h1><p className="mt-2 text-base text-pretty text-muted-foreground">{vacancyLine(vacancy.data, today)}.{target && ` ${target}.`}</p></div>
        {contact && <div className="flex flex-none items-center gap-3"><PersonAvatar name={contact.name} tone="brand" /><div className="min-w-0 text-[15px] leading-snug"><p className="font-semibold break-words">{contact.name}</p>
          <a href={`mailto:${contact.email}?subject=${encodeURIComponent(title)}`} className="inline-flex min-h-8 items-center gap-1.5 rounded-md font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline pointer-coarse:min-h-11"><Mail aria-hidden="true" className="size-4" />Escribirle a {givenName(contact.name)}</a></div></div>}
      </div>
      <div className={main && aside ? "grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-5" : cn("grid grid-cols-[minmax(0,1fr)] gap-3.5", !main && "max-w-[36rem]")}>
        {main && <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:gap-5">{path && stops && <VacancyRoad path={path} stops={stops} me={me.data} contact={contact && givenName(contact.name)} />}{times && <VacancyTimes times={times} over={hired !== null && hired >= openings} />}</div>}
        {aside && <SentGroups batches={groups} vacancy={id} />}
        {!main && !aside && <p className="rounded-3xl bg-card px-6 py-10 text-center text-pretty text-muted-foreground ring-1 ring-border">Todavía no hay nada que mostrarte aquí. Te escribimos cuando tengamos a alguien que presentarte.</p>}
      </div>
    </div></div>
  </PortalPage>;
}
