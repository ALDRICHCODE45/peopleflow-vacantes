"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { reach } from "@/features/clients/reach";
import { changeVacancyTemplateAction, loadVacancySettingsAction } from "../actions";
import type { Template } from "../definition";
import { failureText } from "../list/texts";
import { useTemplates } from "../list/use-templates";
import type { VacancyTemplate } from "../model";
import { TemplateCard, TemplateCardLoading, TemplateChooser } from "./template-choice";
import { whichTemplate, type Which } from "./which";
import { together } from "@/lib/reads/together";

export type Requester = { id: string; name: string } | null;
const ASK = "¿Cómo van a trabajar esta vacante?", LATER = "Después puedes ajustar lo que quieras, solo para esta vacante.";

const reason = ({ why }: Which, client: Requester) => why === "hand" ? "La elegiste para esta vacante" : why === "client" ? `Es la que usas con ${client?.name}` : why === "company" ? "Es la de tu empresa" : "Es la que viene lista. Puedes elegir otra";

/** The template of a vacancy that is being made: it follows the client, until somebody chooses one by hand. */
export function NewVacancyTemplate({ client, gone, onTemplate }: { client: Requester; /** It changes when the API says that the chosen one is not there any more. */ gone: number; onTemplate: (template: Template | null) => void }) {
  const { data, failure, reload } = useTemplates(), [hand, setHand] = useState<string | null>(null), [choosing, setChoosing] = useState(false);
  const which = data && whichTemplate(data, client?.id ?? null, hand), chosen = which?.template ?? null, tell = useRef(onTemplate);
  useEffect(() => { tell.current = onTemplate; });
  useEffect(() => { if (data) tell.current(chosen); }, [data, chosen]);
  useEffect(() => { if (gone > 0) { setHand(null); void reload(); } }, [gone, reload]);

  if (failure) return <TemplateCard title="No pudimos leer tus plantillas" detail="Puedes seguir: la vacante empieza con la de tu cliente o la de tu empresa, pero sin sus preguntas." template={null} label="Reintentar" onChange={() => void reload()} />;
  if (!data) return <TemplateCardLoading />;
  return <>
    <TemplateCard title={which ? `Trabajarán con «${which.template.name}»` : "Trabajarán con las columnas de siempre"} detail={which ? reason(which, client) : "No tienes plantillas"} template={chosen} onChange={data.items.length > 0 ? () => setChoosing(true) : undefined} />
    <TemplateChooser open={choosing} title={ASK} description={LATER} templates={data.items} current={chosen?.id ?? null} client={client} onClose={() => setChoosing(false)} onChoose={template => { setHand(template?.id ?? null); setChoosing(false); }} />
  </>;
}

/** The one of a draft that is already saved. Changing it replaces how the vacancy is configured, so it asks. */
export function DraftTemplate({ vacancy, client, onChanged }: { vacancy: string; client: Requester; /** The one before is as it is today, that may not be how it was copied. */ onChanged: (template: Template, before: Template | null) => void }) {
  const { data } = useTemplates(), [now, setNow] = useState<VacancyTemplate | null>(null), [failed, setFailed] = useState(false);
  const [choosing, setChoosing] = useState(false), [asked, setAsked] = useState<Template | null>(null), [busy, setBusy] = useState(false);
  const here = useRef(false);
  const load = useCallback(async () => {
    setFailed(false);
    const result = await reach(together(loadVacancySettingsAction, vacancy));
    if (!here.current) return;
    if (result.ok) setNow(result.data); else setFailed(true);
  }, [vacancy]);
  useEffect(() => { here.current = true; void load(); return () => { here.current = false; }; }, [load]);

  if (failed) return <TemplateCard title="No pudimos leer con qué plantilla empezó" detail="Lo demás de la vacante sigue igual." template={null} label="Reintentar" onChange={() => void load()} />;
  if (!now) return <TemplateCardLoading />;
  // How a published vacancy is worked is changed in its configuration.
  if (!now.can_change) return null;
  const usual = data && whichTemplate(data, client?.id ?? null), other = usual?.why === "client" && usual.template.id !== now.template?.id ? usual.template : null;

  async function change() {
    if (!asked) return;
    setBusy(true);
    const result = await reach(changeVacancyTemplateAction(vacancy, asked.id));
    setBusy(false); setAsked(null);
    if (!result.ok) {
      const text = result.code === "process_template_not_available" ? "Alguien la archivó. Elige otra." : result.code === "vacancy_already_published" ? "Ya está publicada. Lo que quieras cambiar está en su configuración." : failureText(result);
      notifyActionResult({ key: "vacancy-template", type: "error", title: "No se pudo cambiar la plantilla", description: text, reference: result.reference });
      return void load();
    }
    onChanged(asked, data?.items.find(one => one.id === now?.template?.id) ?? null);
    setNow(result.data);
    notifyActionResult({ key: "vacancy-template", type: "success", title: `Ahora trabaja con «${asked.name}»`, description: asked.definition.questions.length > 0 ? "Sus preguntas ya están en el formulario. Guarda el borrador para quedarte con ellas." : undefined });
  }

  return <>
    <TemplateCard title={now.template ? `Trabaja con «${now.template.name}»` : "Empezó sin plantilla"} detail={other ? `Con ${client?.name} usas «${other.name}»` : "Mientras sea borrador la puedes cambiar"} template={data?.items.find(one => one.id === now.template?.id) ?? null} onChange={data?.items.length ? () => setChoosing(true) : undefined} />
    {data && <TemplateChooser open={choosing} title={ASK} description={LATER} templates={data.items} current={now.template?.id ?? null} client={client} onClose={() => setChoosing(false)} onChoose={template => { setChoosing(false); if (template && template.id !== now.template?.id) setAsked(template); }} />}
    <ConfirmActionDialog open={asked !== null} onOpenChange={next => { if (!next && !busy) setAsked(null); }} onConfirm={change} icon={ArrowRightLeft} pending={busy} pendingLabel="Cambiando…" confirmLabel="Cambiar plantilla"
      title={`¿Cambiar a «${asked?.name ?? ""}»?`} description="Reemplaza cómo está configurada esta vacante: sus columnas, pasos, checklist, entrega y lo que recibe tu cliente. Lo que hayas ajustado ahí se pierde. El puesto y lo demás del formulario no cambian." />
  </>;
}
