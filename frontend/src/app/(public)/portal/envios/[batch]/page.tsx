import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readBatches, readGroup, readMe, readMine } from "@/features/client-portal/server";
import { PortalApp } from "@/features/client-portal/ui/portal-app";
import { viewOf } from "@/features/client-portal/view";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

type Props = { params: Promise<{ batch: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The vacancy, never a candidate's name: titles stay in the browser's history and in its tabs. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { batch } = await params;
  const group = UUID.test(batch) ? await readGroup(batch) : null;
  return { title: { absolute: group?.ok ? `Candidatos para ${group.data.batch.vacancy_title}` : "Tus candidatos" } };
}

export default async function PortalGroupPage({ params, searchParams }: Props) {
  const { batch } = await params;
  if (!UUID.test(batch)) redirect("/portal");
  const [me, group, batches, mine] = await Promise.all([readMe(), readGroup(batch), readBatches(), readMine()]);
  // `/portal` knows how to explain every way of not being able to be here.
  if (!me.ok || !group.ok) {
    if ((!me.ok && me.reason === "unavailable") || (!group.ok && group.reason === "unavailable")) throw new Error("client portal unavailable");
    redirect("/portal");
  }
  const search = await searchParams;
  // Only to point at the other groups, and to say their interviews: this page works without either.
  const others = batches.ok ? batches.data.items.filter(entry => entry.id !== batch) : [];
  return <PortalApp key={batch} initial={group.data} me={me.data} start={viewOf({ c: one(search.c), fin: one(search.fin) }, group.data.items)} interviews={mine.ok ? mine.data.items : []} others={others.length} pending={others.filter(entry => entry.answered < entry.total).length} />;
}
