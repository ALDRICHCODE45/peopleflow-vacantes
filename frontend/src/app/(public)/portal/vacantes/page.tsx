import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { calendarDay } from "@/features/client-portal/dates";
import { givenName } from "@/features/client-portal/model";
import { readBatches, readHome, readMe, readMine } from "@/features/client-portal/server";
import { Access, FreshOnReturn } from "@/features/client-portal/ui/access";
import { MyInterviewsHome } from "@/features/client-portal/ui/my-interviews";
import { AgencyBar, PortalPage } from "@/features/client-portal/ui/parts";
import { CoveredList, VacancyList, WaitsForYou } from "@/features/client-portal/ui/vacancy-list";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";
export const metadata: Metadata = { title: { absolute: "Tus vacantes" } };

/** Where the client comes back to: what waits for them, how each vacancy goes and what is already covered. */
export default async function PortalVacanciesPage() {
  const [me, home, batches, mine] = await Promise.all([readMe(), readHome(), readBatches(), readMine()]);
  if (!me.ok || !home.ok) {
    // Inside, `/portal` would send them back here: what cannot be read is a failure, never a way round.
    if (me.ok || me.reason === "unavailable") throw new Error("client portal unavailable");
    redirect("/portal");
  }
  // Without the groups this page only loses the faces and the way to the old ones.
  const groups = batches.ok ? batches.data.items : [], now = new Date(), today = calendarDay(now, "America/Mexico_City");
  const { waiting, vacancies, covered } = home.data;
  return <PortalPage>
    <FreshOnReturn />
    <AgencyBar agency={me.data.agency_name} action={<Access me={me.data} groups={groups.length} />} className="mx-auto w-full max-w-280 sm:min-h-18 sm:px-8" />
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto w-full max-w-280 px-5 pt-2 pb-12 sm:px-8 sm:pt-5">
      <h1 className="text-[28px] leading-[1.15] font-semibold tracking-tight text-balance break-words sm:text-[34px]">Hola, {givenName(me.data.contact_name)}</h1>
      <p className="mt-2 mb-5.5 text-base text-pretty text-muted-foreground sm:text-[17px]">{vacancies.length > 0 ? "Así van tus vacantes." : "Aquí ves cómo va lo que buscas con nosotros."}</p>
      <WaitsForYou waiting={waiting} batches={groups} me={me.data} now={now} />
      {mine.ok && <MyInterviewsHome initial={mine.data.items} />}
      <VacancyList vacancies={vacancies} today={today} />
      <CoveredList covered={covered} />
      {groups.length > 0 && <p className="mt-7"><Link href="/portal/envios" prefetch={false} className="inline-flex min-h-11 items-center gap-1 rounded-md font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline">Todas las personas que te hemos presentado<ChevronRight aria-hidden="true" className="size-4.5 flex-none" /></Link></p>}
    </div></div>
  </PortalPage>;
}
