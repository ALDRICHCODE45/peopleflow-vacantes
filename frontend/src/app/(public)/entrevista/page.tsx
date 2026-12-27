import { Hourglass, Link2Off, Mail, WifiOff } from "lucide-react";
import { BigButton, Notice, NoticeIcon, PortalPage } from "@/features/client-portal/ui/parts";
import { readInterview } from "@/features/interview-guest/server";
import { GuestApp } from "@/features/interview-guest/ui/guest-app";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/** Where every link of an interview lands. Reading answers nothing (interviews-v1 E7). */
export default async function InterviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const search = await searchParams, link = one(search.enlace), wish = one(search.respuesta);
  if (!link) return <PortalPage><Notice icon={<NoticeIcon><Mail /></NoticeIcon>} title="Entra desde tu correo"><p>Abre el enlace del correo de tu entrevista. No necesitas contraseña.</p></Notice></PortalPage>;
  const reading = await readInterview(link);
  if (reading.ok) return <GuestApp key={link} link={link} initial={reading.data} wish={wish === "si" || wish === "no" ? wish : null} />;
  if (reading.reason === "rate_limited") return <PortalPage><Notice icon={<NoticeIcon><Hourglass /></NoticeIcon>} title="Espera unos minutos"><p>Hubo demasiados intentos desde tu conexión. En diez minutos puedes volver a abrir el enlace: sigue siendo válido.</p></Notice></PortalPage>;
  if (reading.reason === "unavailable") return <PortalPage><Notice icon={<NoticeIcon><WifiOff /></NoticeIcon>} title="No pudimos abrir tu entrevista"
    action={<form action="/entrevista" method="get"><input type="hidden" name="enlace" value={link} />{wish && <input type="hidden" name="respuesta" value={wish} />}<BigButton type="submit" className="w-full">Volver a intentar</BigButton></form>}><p>Algo falló de nuestro lado. Tu enlace sigue siendo válido.</p></Notice></PortalPage>;
  return <PortalPage><Notice icon={<NoticeIcon><Link2Off /></NoticeIcon>} title="Este enlace no funciona">
    <p>Puede estar incompleto, o la entrevista ya pasó. Busca en tu correo el mensaje más reciente y ábrelo desde ahí.</p><p>Si lo necesitas, responde ese correo: le llega a quien te invitó.</p></Notice></PortalPage>;
}
