import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock, DoorOpen, Hourglass, Link2Off, MailCheck, WifiOff } from "lucide-react";
import { givenName, type Entry } from "@/features/client-portal/model";
import { readBatches, readEntry, readMe } from "@/features/client-portal/server";
import { AgencyBar, BigButton, BottomBar, Notice, NoticeIcon, PersonAvatar, PortalPage } from "@/features/client-portal/ui/parts";
import { EmailForm, PostForm } from "@/features/client-portal/ui/post-form";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * Where every link and every ended session lands. Somebody who is already inside goes straight on; a good link offers
 * one button; anything else says what happened and who can help. It never says whether an address belongs to a client.
 */
export default async function PortalEntryPage({ searchParams }: { searchParams: Search }) {
  const search = await searchParams;
  if (search.salir) return <Plain><Notice icon={<NoticeIcon><DoorOpen /></NoticeIcon>} title="Saliste del portal" action={<BigButton nativeButton={false} variant="outline" className="w-full" render={<Link href="/portal" prefetch={false} />}>Volver a entrar</BigButton>}><p>Tus respuestas quedaron guardadas.</p></Notice></Plain>;

  const [link, me] = await Promise.all([readEntry(), readMe()]);
  if (me.ok) {
    const batches = await readBatches();
    if (batches.ok && batches.data.items.length > 0) {
      const wanted = link.ok ? batches.data.items.find(batch => batch.id === link.data.batch_id) : undefined;
      // A link for a group this session did not receive belongs to somebody else: it must be entered on its own.
      if (wanted) redirect(`/portal/envios/${wanted.id}`);
      if (!link.ok) redirect(batches.data.items.length === 1 ? `/portal/envios/${batches.data.items[0].id}` : "/portal/envios");
    }
  }
  if (search.enviado) return <Sent to={search.enviado === "enlace" && link.ok ? link.data.masked_email : null} />;
  if (search.error === "espera") return <Plain><Notice icon={<NoticeIcon><Hourglass /></NoticeIcon>} title="Espera unos minutos"><p>Se pidieron demasiados enlaces desde tu conexión. En diez minutos puedes pedir otro.</p></Notice></Plain>;
  if (link.ok) return link.data.state === "valid" ? <Welcome entry={link.data} failed={Boolean(search.error)} /> : <Ended entry={link.data} failed={Boolean(search.error)} />;
  if (link.reason === "rate_limited") return <Plain><Notice icon={<NoticeIcon><Hourglass /></NoticeIcon>} title="Espera unos minutos"><p>Hubo demasiados intentos desde tu conexión. En diez minutos puedes volver a abrir el enlace: sigue siendo válido.</p></Notice></Plain>;
  if (link.reason === "unavailable" || (!me.ok && me.reason === "unavailable")) return <Plain><Notice icon={<NoticeIcon><WifiOff /></NoticeIcon>} title="No pudimos abrir tu portal" action={<Retry />}><p>Algo falló de nuestro lado. Tus respuestas siguen guardadas.</p></Notice></Plain>;
  return <Plain><Notice icon={<NoticeIcon><Link2Off /></NoticeIcon>} title={link.reason === "missing" ? "Entra desde tu correo" : "Este enlace no funciona"}>
    <p>{link.reason === "missing" ? "Abre el enlace del correo que te mandaron con los candidatos, o pide uno nuevo. No necesitas contraseña." : "Puede que esté incompleto o que la propuesta ya no esté disponible. Pide uno nuevo y te llega a tu correo."}</p>
    {search.error === "enlace" && <Failed />}
    <EmailForm failed={search.error === "correo"} /></Notice></Plain>;
}

const Plain = ({ children }: { children: React.ReactNode }) => <PortalPage>{children}</PortalPage>;

const Retry = () => <form action="/portal" method="get"><BigButton type="submit" className="w-full">Volver a intentar</BigButton></form>;

function Welcome({ entry, failed }: { entry: Entry; failed: boolean }) {
  const people = entry.count === 1 ? "1 candidato" : `${entry.count} candidatos`;
  return <PortalPage>
    <AgencyBar agency={entry.agency_name} />
    <Notice icon={<PersonAvatar name={entry.recruiter_name} size="lg" tone="brand" />} title={`Hola, ${givenName(entry.contact_first_name)}`}>
      <p>{entry.recruiter_name} te mandó {people} para {entry.vacancy_title}.</p>
    </Notice>
    <BottomBar>
      {failed && <p role="alert" className="mb-2.5 text-[15px] leading-snug text-status-danger">No pudimos entrar. Tu enlace sigue siendo válido: vuelve a intentar.</p>}
      <p className="mb-3 text-sm leading-normal text-pretty text-muted-foreground">Vas a ver datos personales. Úsalos solo para esta vacante. <a href="/aviso-de-privacidad" target="_blank" rel="noreferrer" className="font-semibold text-primary-text underline-offset-4 hover:underline">Cómo los cuidamos</a></p>
      <PostForm action="/portal/api/enter" label={entry.count === 1 ? "Ver al candidato" : "Ver a los candidatos"} busy="Entrando" />
    </BottomBar>
  </PortalPage>;
}

const Failed = () => <p role="alert" className="mb-2.5 text-[15px] leading-snug text-status-danger">No pudimos mandarlo. Vuelve a intentar.</p>;

/** The same words for everybody who types an address: whether it belongs to a client is nobody else's business. */
const Sent = ({ to }: { to: string | null }) => <Plain>
  <Notice icon={<NoticeIcon><MailCheck /></NoticeIcon>} title="Revisa tu correo" action={<BigButton nativeButton={false} variant="outline" className="w-full" render={<Link href="/portal" prefetch={false} />}>No me llegó</BigButton>}>
    {to ? <p>Te mandamos un enlace nuevo a <strong className="font-semibold text-foreground">{to}</strong>.</p> : <p>Si a esa dirección le mandaron candidatos, le llega un enlace nuevo.</p>}
    <p>Puede tardar un par de minutos. Revisa también el correo no deseado.</p>
  </Notice>
</Plain>;

function Ended({ entry, failed }: { entry: Entry; failed: boolean }) {
  return <PortalPage>
    <AgencyBar agency={entry.agency_name} />
    <Notice icon={<NoticeIcon><Clock /></NoticeIcon>} title={entry.state === "consumed" ? "Este enlace ya se usó" : "Este enlace ya venció"} action={<>{failed && <Failed />}<PostForm action="/portal/api/renew" label="Mandarme un enlace nuevo" busy="Mandándolo" /></>}>
      <p>{entry.state === "consumed" ? "Cada enlace abre el portal una vez, en el teléfono o la computadora donde lo tocaste." : "Los enlaces duran 14 días."} Lo que hayas respondido sigue guardado.</p>
      <p>Pide otro y te llega a <strong className="font-semibold text-foreground">{entry.masked_email}</strong>.</p>
    </Notice>
  </PortalPage>;
}
