"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eye, Users } from "lucide-react";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { reach } from "@/features/clients/reach";
import type { Failure } from "@/features/clients/model";
import { pipelineLoadReason } from "@/features/employer-vacancies/vacancy-config/load-reason";
import { ProcessOrigin } from "@/features/employer-vacancies/vacancy-config/process-origin";
import { useRefreshFacts } from "@/features/employer-vacancies/vacancy-config/section-facts";
import { SectionHead } from "@/features/employer-vacancies/vacancy-config/section-head";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { loadProcessAction, previewProcessAction, saveProcessAction } from "../actions";
import type { Definition } from "../definition";
import { TemplateEditor } from "../map/template-editor";
import { TemplatePanel } from "../panels/template-panel";
import { bodyOf, changesOf, opened, type Impact, type Move, type VacancyProcess as Process } from "./model";
import { ReviewDialog } from "./review-dialog";
import { ProcessSkeleton } from "./skeleton";
import { together } from "@/lib/reads/together";

const TOLD = "vacancy-process";
const WRONG: Record<string, string> = {
  process_edit_forbidden: "Solo el dueño y quien lleva la vacante cambian su proceso.", process_finished: "Esta vacante ya terminó: su proceso solo se puede ver.", stage_occupied: "Alguien acaba de llegar a una columna que quitaste. Vuelve a guardar y elige a dónde pasa.",
  substate_in_use: "Hay alguien en un paso que quitaste. Cámbialo de paso en el pipeline y vuelve a guardar.", delivery_fulfilled: "La entrega ya se cumplió: la columna donde cuenta no se puede cambiar.", fulfillment_confirmation_required: "Contar la entrega en esa columna la daría por cumplida. Cámbiala en Entrega y plazas.",
  uncertain: "No sabemos si se guardó. Abre la página otra vez para ver cómo quedó.", unauthenticated: "Tu sesión terminó. Entra de nuevo en otra pestaña y vuelve a guardar.",
};

/** «Proceso»: how this vacancy advances, changed over its own map. The template it started with is not touched. */
export function VacancyProcess({ vacancyId }: { vacancyId: string }) {
  const [attempt, setAttempt] = useState(0), [loaded, setLoaded] = useState<{ id: string; attempt: number; process?: Process; error?: string } | null>(null);
  // One line of title: under it, the map and its tools have to fit in the screen of a laptop. What is not saved takes the place of the other button.
  const head = (actions: ReactNode) => <ProcessOrigin place={(origin, save) => <SectionHead title="Proceso" description={<>{origin}{origin && ". "}Lo que cambies aquí es solo de esta vacante.</>} backHref={`/empresa/vacantes/${vacancyId}/configuracion`} actions={actions || save} />} />;
  useEffect(() => {
    let live = true;
    void reach(together(loadProcessAction, vacancyId)).then(result => { if (live) setLoaded({ id: vacancyId, attempt, ...(result.ok ? { process: result.data } : { error: result.code === "uncertain" ? "no_response" : result.code }) }); });
    return () => { live = false; };
  }, [vacancyId, attempt]);
  const again = () => setAttempt(count => count + 1);
  if (loaded?.id !== vacancyId || loaded.attempt !== attempt) return <>{head(null)}<ProcessSkeleton /></>;
  if (!loaded.process) return <>{head(null)}<DraftEditErrorState reason={pipelineLoadReason(loaded.error ?? "")} onRetry={again} /></>;
  return <Editor key={attempt} vacancyId={vacancyId} first={loaded.process} head={head} onReload={again} />;
}

function Editor({ vacancyId, first, head, onReload }: { vacancyId: string; first: Process; head: (actions: ReactNode) => ReactNode; onReload: () => void }) {
  const [process, setProcess] = useState(first), current = useRef(first), refresh = useRefreshFacts(), start = useMemo(() => ({ name: "Proceso", definition: opened(first) }), [first]);
  const [asking, setAsking] = useState<{ impact: Impact; now: Definition; decide: (moves: Move[] | null) => void } | null>(null), [changed, setChanged] = useState(false);
  const people = useMemo(() => Object.fromEntries(Object.entries(process.ids).map(([key, id]) => [id, process.people[key] ?? 0])), [process]);
  const stepsInUse = useMemo(() => Object.fromEntries(Object.entries(process.steps_in_use).map(([key, steps]) => [process.ids[key], steps])), [process]);
  const fail = (failure: Failure) => {
    // Somebody saved something else: whose stays is not decided for them.
    if (failure.code === "vacancy_process_changed") setChanged(true);
    else notifyActionResult({ key: TOLD, type: "error", title: "No se guardó el proceso", description: `${WRONG[failure.code] ?? "Algo salió mal. Vuelve a intentarlo."} Lo que cambiaste sigue aquí.`, reference: failure.reference });
    return false as const;
  };
  async function save(_: string, now: Definition) {
    const body = bodyOf(current.current, now), impact = await reach(previewProcessAction(vacancyId, body));
    if (!impact.ok) return fail(impact);
    let moves: Move[] = [];
    if (impact.data.touches_people) {
      const decided = await new Promise<Move[] | null>(decide => setAsking({ impact: impact.data, now, decide }));
      setAsking(null);
      if (!decided) return false;
      moves = decided;
    }
    const result = await reach(saveProcessAction(vacancyId, { ...body, moves, confirm_impact: impact.data.touches_people }));
    if (!result.ok) return fail(result);
    current.current = result.data; setProcess(result.data); refresh();
    // In the place of «Quitaste…»: what was saved is not undone from there.
    notifyActionResult({ key: "template-column", type: "success", title: "Guardaste el proceso", description: "Solo cambia en esta vacante." });
    return { definition: opened(result.data) };
  }
  return <>
    <TemplateEditor template={start} readOnly={!process.can_edit} backHref="" onSave={save} vacancy={{ id: vacancyId, people, stepsInUse, changesOf, head: actions => <>{head(actions)}
      {/* A finished vacancy already said it, for the whole section. */}
      {process.read_only_reason === "not_responsible" && <p className="flex items-center gap-2.5 text-sm text-muted-foreground"><Eye aria-hidden="true" className="size-4.5 shrink-0" />Lo cambian el dueño y quien lleva la vacante. Tú lo puedes ver.</p>}</> }}
      renderPanel={props => <TemplatePanel {...props} />} />
    {asking && <ReviewDialog impact={asking.impact} before={opened(process)} now={asking.now} onDecide={asking.decide} />}
    <ConfirmActionDialog open={changed} onOpenChange={setChanged} icon={Users} title="Alguien más cambió este proceso" description="Lo guardaron mientras lo editabas, así que lo tuyo no se guardó. Puedes ver cómo quedó, y ahí volver a hacer tus cambios. O quedarte aquí para revisar lo que hiciste."
      confirmLabel="Ver cómo quedó" cancelLabel="Quedarme aquí" onConfirm={() => { setChanged(false); onReload(); }} />
  </>;
}
