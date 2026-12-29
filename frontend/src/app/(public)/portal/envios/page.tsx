import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { when } from "@/features/client-portal/dates";
import { givenName, groupPeople, groupProgress, type Batch } from "@/features/client-portal/model";
import { readBatches, readMe, readMine } from "@/features/client-portal/server";
import { Access, FreshOnReturn } from "@/features/client-portal/ui/access";
import { MyInterviewsHome } from "@/features/client-portal/ui/my-interviews";
import { AgencyBar, PortalPage } from "@/features/client-portal/ui/parts";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

/** Every group this person received, the ones that still wait for an answer first. */
export default async function PortalGroupsPage() {
  const [me, batches, mine] = await Promise.all([readMe(), readBatches(), readMine()]);
  if (!me.ok || !batches.ok) redirect("/portal");
  if (batches.data.items.length === 0) redirect("/portal/vacantes");
  const items = batches.data.items;
  const waiting = items.filter(batch => batch.answered < batch.total);
  const done = items.filter(batch => batch.answered >= batch.total);
  return <PortalPage>
    <FreshOnReturn />
    <AgencyBar home agency={me.data.agency_name} action={<Access me={me.data} groups={1} />} />
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto w-full max-w-[42.5rem] px-5 pt-2 pb-8">
      <h1 className="text-[28px] leading-[1.15] font-semibold tracking-tight text-balance">{waiting.length === 0 ? "Ya respondiste todo" : waiting.length === 1 ? "Tienes un grupo por responder" : `Tienes ${waiting.length} grupos por responder`}</h1>
      {mine.ok && <MyInterviewsHome initial={mine.data.items} />}
      {waiting.length > 0 && <Groups items={waiting} label="Por responder" />}
      {done.length > 0 && <><h2 className="mt-7.5 text-[19px] leading-snug font-semibold tracking-[-0.01em]">Respondidos</h2><Groups items={done} label="Respondidos" /></>}
    </div></div>
  </PortalPage>;
}

function Groups({ items, label }: { items: Batch[]; label: string }) {
  return <ul aria-label={label} className="mt-3.5 grid gap-2.5">{items.map(batch => <li key={batch.id}>
    <Link href={`/portal/envios/${batch.id}`} prefetch={false} className="pf-portal-press flex min-h-18 items-center gap-3 rounded-2xl bg-card py-3.5 pr-3.5 pl-4 ring-1 ring-border outline-none hover:ring-brand-selected-edge focus-visible:pf-focus-outline">
      <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold break-words">{batch.vacancy_title}</span>
        {groupPeople(batch) && <span className="mt-0.5 block text-[15px] break-words">{groupPeople(batch)}</span>}
        {groupProgress(batch) && <span className="mt-0.5 block text-sm text-muted-foreground tabular-nums">{groupProgress(batch)}</span>}
        <span className="block text-sm text-muted-foreground">{givenName(batch.recruiter_name)} {batch.total === 1 ? "te lo mandó" : "te los mandó"} {when(batch.sent_at, "America/Mexico_City")}</span></span>
      <ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" />
    </Link></li>)}</ul>;
}
