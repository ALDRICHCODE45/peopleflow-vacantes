import { BellOff, Check, Link2Off } from "lucide-react";
import { givenName } from "@/features/client-portal/model";
import { readEntry } from "@/features/client-portal/server";
import { AgencyBar, Notice, NoticeIcon, PortalPage } from "@/features/client-portal/ui/parts";
import { PostForm } from "@/features/client-portal/ui/post-form";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

/** Where the footer of an email leads. It asks before changing anything, because mail filters open every link. */
export default async function PortalRemindersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const search = await searchParams;
  const link = await readEntry();
  // The group may be gone by now, and stopping its reminders must still work: the names are only a courtesy.
  const agency = link.ok ? link.data.agency_name : null;
  const recruiter = link.ok ? givenName(link.data.recruiter_name) : "quien te mandó los candidatos";
  return <PortalPage>
    {agency && <AgencyBar agency={agency} />}
    {search.listo
      ? <Notice icon={<NoticeIcon><Check /></NoticeIcon>} title="Listo, sin recordatorios"><p>Te seguirán llegando los candidatos nuevos y las respuestas de {recruiter}.</p></Notice>
      : search.error === "enlace" || link.ok === false && link.reason === "missing"
        ? <Notice icon={<NoticeIcon><Link2Off /></NoticeIcon>} title="Este enlace ya no sirve"><p>Abre «Dejar de recibir recordatorios» desde el correo más reciente.</p></Notice>
        : <Notice icon={<NoticeIcon><BellOff /></NoticeIcon>} title="¿Dejar de recibir recordatorios?" action={<>
          {search.error && <p role="alert" className="mb-2.5 text-[15px] leading-snug text-status-danger">No pudimos guardarlo. Vuelve a intentar.</p>}
          <PostForm action="/portal/api/reminders" label="No recordarme más" busy="Guardando" />
        </>}><p>Ya no te avisaremos cuando te falten candidatos por responder.</p><p>Te seguirán llegando los candidatos nuevos y las respuestas de {recruiter}.</p></Notice>}
  </PortalPage>;
}
