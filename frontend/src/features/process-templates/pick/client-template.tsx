"use client";

import { useState } from "react";
import { notifyActionResult } from "@/components/feedback/notify";
import { reach } from "@/features/clients/reach";
import { assignTemplateUseAction } from "../actions";
import type { Template } from "../definition";
import { failureText } from "../list/texts";
import { useTemplates } from "../list/use-templates";
import { TemplateCard, TemplateCardLoading, TemplateChooser } from "./template-choice";
import { whichTemplate } from "./which";

/** How the vacancies of a client start. Only the owner changes it; anybody of the agency sees it. */
export function ClientTemplate({ client }: { client: { id: string; name: string } }) {
  const { data, failure, reload, update } = useTemplates(), [choosing, setChoosing] = useState(false), [busy, setBusy] = useState(false);
  if (failure) return <TemplateCard title="No pudimos leer tus plantillas" detail="Revisa tu conexión y vuelve a intentarlo." template={null} label="Reintentar" onChange={() => void reload()} />;
  if (!data) return <TemplateCardLoading />;
  const which = whichTemplate(data, client.id), own = which?.why === "client" ? which.template : null, usual = whichTemplate(data, null);

  async function use(template: Template | null) {
    setChoosing(false);
    if (busy || (template?.id ?? null) === (own?.id ?? null)) return;
    setBusy(true);
    const result = await reach(assignTemplateUseAction(client.id, template?.id ?? null));
    setBusy(false);
    if (!result.ok) return notifyActionResult({ key: "client-template", type: "error", title: "No se pudo cambiar", description: failureText(result), reference: result.reference });
    update(old => old && { ...old, items: old.items.map(one => { const others = one.clients.filter(other => other.id !== client.id); return { ...one, clients: one.id === template?.id ? [...others, { id: client.id, name: client.name }] : others }; }) });
    notifyActionResult({ key: "client-template", type: "success", title: template ? `Con ${client.name} usarás «${template.name}»` : `${client.name} vuelve a la de tu empresa`, description: "Así empiezan sus vacantes nuevas. Las que ya tienes no cambian." });
  }

  const detail = !which ? "No tienes plantillas" : which.why === "client" ? "Sus vacantes nuevas empiezan así" : which.why === "company" ? "La de tu empresa. No tiene una propia" : "La que viene lista. No tiene una propia";
  return <>
    <TemplateCard title={which?.template.name ?? "Las columnas de siempre"} detail={detail} template={which?.template ?? null} label={busy ? "Cambiando…" : "Cambiar"} onChange={data.can_edit && data.items.length > 0 ? () => setChoosing(true) : undefined} />
    <TemplateChooser open={choosing} title={`¿Cómo trabajan con ${client.name}?`} description="Así empiezan sus vacantes nuevas. Las que ya tienes no cambian." templates={data.items} current={own?.id ?? null} client={client}
      none={{ title: "Sin una propia", detail: usual ? `Usa «${usual.template.name}», ${usual.why === "company" ? "la de tu empresa" : "la que viene lista"}` : "Usa las columnas de siempre" }} onClose={() => setChoosing(false)} onChoose={template => void use(template)} />
  </>;
}
