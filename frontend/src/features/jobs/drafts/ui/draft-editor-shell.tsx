"use client";

import { createContext, useEffect, useRef, useState, useSyncExternalStore, type MouseEventHandler, type ReactNode } from "react";
import { AlertCircle, ArrowRight, Banknote, BriefcaseBusiness, Check, ClipboardCheck, Eye, FileText, Info, LockKeyhole, MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { editorReadiness } from "../pipeline/publication-model";
import type { DraftFormState } from "./draft-form-state";
import { DraftPublicDetail } from "./draft-public-detail";
import { publicCompensationGaps, publicCompensationGapsMessage } from "./draft-preview";
import { loadCompanyStateAction } from "@/features/employer-company/actions";
import type { PublicJobDetail } from "../../types";
import type { Lifecycle } from "@/features/vacancy-lifecycle/model";
import { publicationStatus } from "@/features/vacancy-lifecycle/publication-status";
import { together } from "@/lib/reads/together";

export const DraftPreviewContext = createContext<MouseEventHandler<HTMLButtonElement> | undefined>(undefined);

export const EDITOR_SECTIONS = ["Información básica", "Descripción y perfil", "Compensación y beneficios", "Preguntas de filtro", "Revisión y publicación"] as const;
export const EDITOR_DESCRIPTIONS = ["Los detalles que dan forma a tu próxima contratación.", "Presenta la oportunidad y el perfil que buscas.", "Una oferta transparente, con todos sus beneficios.", "Haz las preguntas que realmente importan.", "Todo en su lugar antes de dar el siguiente paso."] as const;
const icons = [BriefcaseBusiness, FileText, Banknote, MessageSquare, ClipboardCheck];
function pendingCopy(count: number) { return count === 1 ? "1 detalle pendiente. Puedes completarlo a tu ritmo." : `${count} detalles pendientes. Puedes completarlos a tu ritmo.`; }

const desktopQuery = "(min-width: 1024px)";
function subscribeDesktop(onChange: () => void) {
  const media = window.matchMedia?.(desktopQuery);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}
const desktopSnapshot = () => window.matchMedia?.(desktopQuery).matches ?? false;
const serverSnapshot = () => false;

export function DraftEditorShell({ state, published, publication = published === null ? undefined : published ? "published" : null, process, step, onStep, readiness, stepInvalid = [], actions, children }: {
  state: DraftFormState; published: boolean | null; publication?: Lifecycle["publication"]; process?: Lifecycle["process"]; step: number; onStep: (step: number) => void;
  readiness: ReturnType<typeof editorReadiness>;
  /** Steps whose last validation reported an error: they show an error marker instead of a tick. */
  stepInvalid?: readonly boolean[];
  /** Page-level actions of a published vacancy (pipeline, share, public page), next to the preview. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const status = publicationStatus(publication, "success", process);
  // A record that was ever published is a vacancy, not a draft, whatever its state now.
  const salaryGaps = publicCompensationGaps(state.compensation);
  const live = publication !== undefined && publication !== null;
  const [preview, setPreview] = useState(false);
  const [company, setCompany] = useState<PublicJobDetail["company"] | null>(null);
  const [companyLoading, setCompanyLoading] = useState(false);
  const companyRequest = useRef(0);
  const previewActive = useRef(false);
  const previewOpener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => () => { companyRequest.current += 1; }, []);
  function changePreview(open: boolean) {
    previewActive.current = open;
    setPreview(open);
    if (!open) companyRequest.current += 1;
  }
  function openPreview(event: React.MouseEvent<HTMLButtonElement>) {
    if (previewActive.current) return;
    previewOpener.current = event.currentTarget;
    changePreview(true);
    setCompany(null);
    setCompanyLoading(true);
    const request = ++companyRequest.current;
    // One read per explicit opening, never on render, focus, reconnect or automatic retry.
    void together(loadCompanyStateAction).then(result => {
      if (request !== companyRequest.current) return;
      // The /me/company decoder currently exposes no logo. Use the real name's avatar fallback.
      setCompany(result.kind === "exists" && result.company.name.trim()
        ? { id: result.company.id, name: result.company.name, logo_url: null } : null);
      setCompanyLoading(false);
    }).catch(() => {
      if (request !== companyRequest.current) return;
      setCompany(null);
      setCompanyLoading(false);
    });
  }
  const desktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, serverSnapshot);
  return <>
    <header className="flex flex-wrap items-start justify-between gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-xl font-semibold">{live ? "Editar vacante" : "Nueva vacante"}</h1>
          <Badge variant={status.variant} dot={publication !== undefined}>{status.label}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">{live ? "Ajusta los datos de tu vacante y guarda para conservar los cambios." : "Completa los datos y publícala cuando esté lista."}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        <Button type="button" variant="outline" className="min-h-10" onClick={openPreview} aria-haspopup="dialog"><Eye aria-hidden="true" data-icon="inline-start" />Vista previa</Button>
      </div>
    </header>
    <Tabs value={step} onValueChange={value => { if (typeof value === "number") onStep(value); }} orientation={desktop ? "vertical" : "horizontal"} className="grid min-w-0 grid-cols-1 items-start gap-7 lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-6">
        {/* Phones scroll the tabs sideways; the fade on the right edge says there is more. */}
        <div className="overflow-x-auto p-1 max-lg:[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] lg:overflow-visible">
        <TabsList mark={false} activateOnFocus aria-label="Secciones de la vacante" className="h-auto gap-1 bg-transparent p-0 lg:w-full lg:items-stretch">
          {EDITOR_SECTIONS.map((title, index) => {
            const Icon = icons[index]; const invalid = stepInvalid[index] === true; const complete = readiness.sectionComplete[index] === true && !invalid;
            return <TabsTrigger key={title} value={index} aria-label={invalid ? `${title}, hay errores por corregir` : complete ? `${title}, completo` : title} data-complete={complete} data-invalid={invalid || undefined} className="min-h-11 justify-start gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-normal text-muted-foreground hover:bg-muted hover:text-foreground data-active:bg-primary/10 data-active:font-medium data-active:text-primary-text data-active:shadow-none">
              <Icon aria-hidden="true" /><span className="flex-1 whitespace-nowrap text-left">{title}</span>
              {invalid ? <AlertCircle aria-hidden="true" data-icon="inline-end" className="text-destructive" /> : complete && <Check aria-hidden="true" data-icon="inline-end" />}
              {index === 4 && readiness.pending > 0 && <Badge variant="secondary">{readiness.pending}</Badge>}
            </TabsTrigger>;
          })}
        </TabsList>
        </div>
        <Separator />
        <div className="flex flex-col gap-3">
          <Progress value={readiness.percent} aria-label="Lista para publicar"><ProgressLabel>Lista para publicar</ProgressLabel><ProgressValue /></Progress>
          <p className="text-sm leading-6 text-muted-foreground">{readiness.pending ? pendingCopy(readiness.pending) : readiness.serverKnown ? "Todo listo. Tu próxima contratación está a un paso." : "Los datos del editor están completos."}</p>
          {!readiness.serverKnown && <p className="text-xs text-muted-foreground">La solicitud y la entrega se suman al progreso cuando guardas el borrador.</p>}
          <Button type="button" variant="link" className="min-h-10 self-start" onClick={() => onStep(4)}>Ver qué falta<ArrowRight aria-hidden="true" data-icon="inline-end" /></Button>
        </div>
        <Card size="sm" className="hidden lg:flex"><CardHeader><CardTitle><h2 className="flex items-center gap-2"><Info aria-hidden="true" className="size-4" />A tu ritmo</h2></CardTitle><CardDescription>{status.notice}</CardDescription></CardHeader></Card>
      </aside>
      <div className="min-w-0"><DraftPreviewContext value={openPreview}>{children}</DraftPreviewContext></div>
    </Tabs>
    {/* Official dialog-demo composition, controlled for two openers; never wrap the editor in its modal root. */}
    <Dialog open={preview} onOpenChange={changePreview}>
      <DialogContent finalFocus={previewOpener} showCloseButton={false} className="flex h-dvh max-h-dvh max-w-full flex-col rounded-none sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:max-w-[min(64rem,calc(100vw-2rem))] sm:rounded-2xl">
        <DialogHeader><DialogTitle>Vista previa pública</DialogTitle><DialogDescription>Así verán esta oportunidad las personas candidatas.</DialogDescription></DialogHeader>
        {salaryGaps.length > 0 && <p role="note" data-pf-salary-hidden="" className="flex items-start gap-2 rounded-2xl bg-muted/50 px-3 py-2 text-sm text-muted-foreground"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{publicCompensationGapsMessage(salaryGaps)} Elígelo en «Compensación y beneficios».</p>}
        <div data-slot="draft-preview-body" className="min-h-0 flex-1 overflow-y-auto"><DraftPublicDetail state={state} company={company} companyLoading={companyLoading} /></div>
        <DialogFooter>
          <p className="flex flex-1 items-start gap-2 text-sm text-muted-foreground"><LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{published === null ? "Solo tú puedes ver esta vista previa. El estado de publicación está por confirmar." : published ? "Solo tú puedes ver esta vista previa. Esta vacante ya está publicada." : "Solo tú puedes ver esta vista previa. Aún no está publicada."}</p>
          <DialogClose render={<Button type="button" variant="outline" className="min-h-10" />}>Cerrar</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
