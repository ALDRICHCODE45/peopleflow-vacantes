"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Undo2, UserStar, Zap, ZapOff } from "lucide-react";
import { cn } from "cn";
import { notifyActionResult } from "@/components/feedback/notify";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { reach } from "@/features/clients/reach";
import { pipelineLoadReason } from "@/features/employer-vacancies/vacancy-config/columns-module";
import { AnswererCard } from "@/features/approvals/ui/answerer-card";
import { ConfigReadOnlyNotice, useConfigLifecycle } from "@/features/employer-vacancies/vacancy-config/lifecycle";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { adjustAutomationAction, loadVacancySettingsAction } from "../actions";
import { MODES, WHENS } from "../automations";
import type { VacancyAutomation, VacancyTemplate } from "../model";

type Mode = "auto" | "propose";
type Change = { enabled: boolean; mode?: Mode };
const keyOf = (one: VacancyAutomation) => `${one.stage_id}-${one.kind}`;

/** What it says of itself, with nothing about the person who is responsible that the vacancy does not know. */
function wordsOf(one: VacancyAutomation): { title: string; detail: string } {
  if (one.kind === "return") return { title: one.when === "team_rejected" ? "El encargado dice que no" : "Tu cliente dice que no", detail: !one.applies ? `En «${one.stage_name}» no aplica: ya no está antes la columna a la que regresaba`
    : one.enabled ? `De «${one.stage_name}» regresa a «${one.next_name}»` : `Se queda en «${one.stage_name}» y te pregunta` };
  const notice = one.kind === "notice", title = notice ? `Alguien llega a «${one.stage_name}»` : one.when && one.when !== "client_rejected" && one.when !== "team_rejected" ? WHENS[one.when].title : `Sale de «${one.stage_name}»`;
  if (!one.applies) return { title, detail: `En «${one.stage_name}» no aplica: ${one.next_name === "Placement" ? "contratar siempre lo confirmas tú" : "le falta lo que esperaba"}` };
  const what = notice ? `Avisa a ${one.to === "team" ? "todo su equipo" : "quien es responsable"}: «${one.text}»` : `De «${one.stage_name}» a «${one.next_name}»`;
  return { title, detail: one.enabled ? what : `${what}. ${notice ? "Apagada: no avisa" : one.kind === "approval" ? "Apagado: no se le pregunta a nadie" : "Apagada: lo mueves tú"}` };
}
const doneWords = ({ enabled, mode }: Change) => mode ? mode === "auto" ? "Ahora pasa solo" : "Ahora te lo propone" : enabled ? "Encendida en esta vacante" : "Apagada solo en esta vacante";

export function VacancyAutomationsModule({ draftId }: { draftId: string }) {
  const [attempt, setAttempt] = useState(0), { readOnly } = useConfigLifecycle();
  const [loaded, setLoaded] = useState<{ id: string; data?: VacancyTemplate; error?: string } | null>(null);
  useEffect(() => {
    let current = true;
    void reach(loadVacancySettingsAction(draftId)).then(result => { if (current) setLoaded({ id: draftId, ...(result.ok ? { data: result.data } : { error: result.code === "uncertain" ? "no_response" : result.code }) }); });
    return () => { current = false; };
  }, [draftId, attempt]);

  if (loaded?.id !== draftId) return <AutomationsSkeleton />;
  if (!loaded.data) return <DraftEditErrorState reason={pipelineLoadReason(loaded.error ?? "")} onRetry={() => { setLoaded(null); setAttempt(value => value + 1); }} />;
  return <Automations key={draftId} draftId={draftId} start={loaded.data} readOnly={readOnly} />;
}

function Automations({ draftId, start, readOnly }: { draftId: string; start: VacancyTemplate; readOnly: boolean }) {
  // What the vacancy has, and over it what was just pressed and is still on its way.
  const [now, setNow] = useState(start), [going, setGoing] = useState<{ id: number; key: string; change: Change }[]>([]);
  const version = useRef(start.version), line = useRef(Promise.resolve()), count = useRef(0);
  const put = useCallback((data: VacancyTemplate) => { version.current = data.version; setNow(data); }, []);

  /** One after another, each over the version that the one before left. */
  function adjust(one: VacancyAutomation, change: Change) {
    const id = ++count.current, key = keyOf(one), notice = { key: "vacancy-automation" };
    setGoing(all => [...all, { id, key, change }]);
    line.current = line.current.then(async () => {
      const result = await reach(adjustAutomationAction(draftId, one.stage_id, one.kind, { version: version.current, ...change }));
      if (result.ok) { put(result.data); notifyActionResult({ ...notice, type: "success", title: doneWords(change), description: one.kind === "notice" ? wordsOf(one).title : `${wordsOf(one).title}, en «${one.stage_name}»` }); }
      else if (result.code === "process_settings_changed" || result.code === "not_found") {
        const fresh = await reach(loadVacancySettingsAction(draftId));
        if (fresh.ok) put(fresh.data);
        notifyActionResult({ ...notice, type: "warning", title: "Alguien la cambió antes", description: "Así está ahora. Si todavía hace falta, cámbiala otra vez." });
      } else notifyActionResult({ ...notice, type: "error", title: "No se guardó el cambio", description: result.code === "forbidden" ? "No tienes permiso para configurar esta vacante." : "Sigue como estaba. Vuelve a intentar.", reference: result.reference });
      setGoing(all => all.filter(other => other.id !== id));
    });
  }

  const rows = now.automations.map(one => going.reduce((shown, { key, change }) => key === keyOf(one) ? { ...shown, ...change } : shown, one));
  if (rows.length === 0) return <SectionEmpty icon={ZapOff} tone="empty" title="Esta vacante no hace nada sola" description="Las automatizaciones se ponen en la plantilla, en la línea entre dos columnas. Las vacantes que ya empezaron no cambian." primaryAction={{ label: "Ver plantillas", href: "/empresa/plantillas" }} />;
  return <section aria-labelledby="automations-heading" className="flex flex-col gap-4">
    <Heading />
    {readOnly && <ConfigReadOnlyNotice />}
    {rows.some(one => one.kind === "approval" && one.enabled) && <AnswererCard vacancyId={draftId} readOnly={readOnly} />}
    <Card className="gap-0 py-0"><ul className="divide-y divide-border">{rows.map(one => <Row key={keyOf(one)} one={one} readOnly={readOnly} onAdjust={change => adjust(one, change)} />)}</ul></Card>
    <p className="text-sm text-pretty text-muted-foreground">PeopleFlow nunca descarta ni contrata a nadie. Las reglas nuevas se ponen en la plantilla.</p>
  </section>;
}

const Heading = () => <div className="flex flex-col gap-1"><h3 id="automations-heading" className="font-heading text-base font-semibold">Lo que hace PeopleFlow solo</h3>
  <p className="text-sm text-pretty text-muted-foreground">Lo que cambies aquí es solo para esta vacante. La plantilla se queda igual.</p></div>;

/** What it is, and at its right how it acts. On a phone the switch stays beside the name and the choice goes below, wide. */
function Row({ one, readOnly, onAdjust }: { one: VacancyAutomation; readOnly: boolean; onAdjust: (change: Change) => void }) {
  const { title, detail } = wordsOf(one), on = one.applies && one.enabled, Icon = one.kind === "notice" ? Bell : one.kind === "return" ? Undo2 : one.kind === "approval" ? UserStar : Zap;
  return <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 max-sm:px-4">
    <span aria-hidden="true" className={cn("grid size-11 shrink-0 place-items-center rounded-xl", !on ? "bg-muted text-muted-foreground" : one.kind === "notice" || one.kind === "return" ? "bg-brand-selected text-primary-text" : one.mode === "auto" ? "bg-primary text-primary-foreground" : "bg-card text-primary-text ring-2 ring-primary ring-inset")}><Icon className={cn("size-5", on && one.kind === "advance" && one.mode === "auto" && "fill-current")} /></span>
    <div className="min-w-0 flex-1"><p className={cn("text-[15px] leading-snug font-semibold text-pretty break-words", !on && "text-muted-foreground")}>{title}</p><p className="mt-0.5 text-sm leading-snug text-pretty break-words text-muted-foreground">{detail}</p></div>
    {on && (one.kind === "advance" || one.kind === "approval") && <ToggleGroup variant="segmented" aria-label={`Qué hace: ${title}, ${detail}`} value={[one.mode ?? "propose"]} disabled={readOnly} className="max-sm:order-last max-sm:w-full max-sm:data-[variant=segmented]:h-12"
      onValueChange={([mode]: string[]) => { if (mode === "auto" || mode === "propose") onAdjust({ enabled: true, mode }); }}>
      {(["auto", "propose"] as const).map(mode => <ToggleGroupItem key={mode} value={mode} className="max-sm:h-full max-sm:flex-1">{MODES[mode].title}</ToggleGroupItem>)}</ToggleGroup>}
    {/* The client's yes always arrives: what is chosen is whether it moves them. */}
    {one.applies && one.when !== "client_approved" && <Switch checked={one.enabled} disabled={readOnly} aria-label={`${title}, ${one.stage_name}`} onCheckedChange={enabled => onAdjust({ enabled })} />}
  </li>;
}

export function AutomationsSkeleton() {
  return <section aria-busy="true" aria-label="Automatizaciones" className="flex flex-col gap-4"><span role="status" className="sr-only">Cargando automatizaciones</span>
    <div aria-hidden="true" className="flex flex-col gap-2"><Skeleton className="h-5 w-56" /><Skeleton className="h-4 w-96 max-w-full" /></div>
    <Card aria-hidden="true" className="gap-0 divide-y divide-border py-0">{[0, 1, 2].map(row => <div key={row} className="flex items-center gap-4 px-5 py-4"><Skeleton className="size-11 shrink-0 rounded-xl" /><div className="flex min-w-0 flex-1 flex-col gap-2"><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-3.5 w-64 max-w-full" /></div><Skeleton className="h-10 w-14 rounded-full" /></div>)}</Card></section>;
}
