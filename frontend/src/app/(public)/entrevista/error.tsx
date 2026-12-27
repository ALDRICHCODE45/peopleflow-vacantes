"use client";

import { WifiOff } from "lucide-react";
import { BigButton, Notice, NoticeIcon, PortalPage } from "@/features/client-portal/ui/parts";

export default function InterviewError({ reset }: { error: Error; reset: () => void }) {
  return <PortalPage>
    <Notice icon={<NoticeIcon><WifiOff /></NoticeIcon>} title="No pudimos abrir tu entrevista" action={<BigButton className="w-full" onClick={() => { reset(); window.location.reload(); }}>Volver a intentar</BigButton>}>
      <p>Puede ser tu conexión o algo de nuestro lado. Lo que hayas respondido sigue guardado.</p>
    </Notice>
  </PortalPage>;
}
