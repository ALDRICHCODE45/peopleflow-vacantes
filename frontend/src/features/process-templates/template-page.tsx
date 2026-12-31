"use client";

import { useRef, useState } from "react";
import { CircleAlert, Route, Users } from "lucide-react";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { StateCard } from "@/components/feedback/state-card";
import { Skeleton } from "@/components/ui/skeleton";
import { reach } from "@/features/clients/reach";
import { changeTemplateAction, loadTemplatesAction } from "./actions";
import type { Definition } from "./definition";
import { failureText } from "./list/texts";
import { useTemplates } from "./list/use-templates";
import { TemplateEditor } from "./map/template-editor";
import { TemplatePanel } from "./panels/template-panel";
import { together } from "@/lib/reads/together";

const LIST = "/empresa/plantillas";
const told = "template-saved";

/** One template, open in its map. */
export function TemplatePage({ id }: { id: string }) {
  const { data, failure, reload } = useTemplates();
  const template = data?.items.find(one => one.id === id), version = useRef<number | null>(null);
  /** Somebody else saved it meanwhile: saving waits until it is decided whose stays. */
  const [conflict, setConflict] = useState<{ decide: (mine: boolean) => void } | null>(null);

  if (failure) return <Middle><StateCard icon={CircleAlert} tone="error" title="No pudimos abrir la plantilla" description={failureText(failure)} primaryAction={{ label: "Reintentar", onClick: () => void reload() }} /></Middle>;
  if (!data) return <Loading />;
  if (!template) return <Middle><StateCard icon={Route} tone="info" title="Esta plantilla ya no está" description="Puede que la hayan archivado. Las vacantes que empezaron con ella no cambian." primaryAction={{ label: "Ver tus plantillas", href: LIST }} /></Middle>;

  async function save(name: string, definition: Definition): Promise<boolean | { name: string }> {
    const result = await reach(changeTemplateAction(id, version.current ?? template!.version, name, definition));
    if (result.ok) {
      version.current = result.data.version;
      notifyActionResult({ key: told, type: "success", title: `Guardaste «${result.data.name}»`, description: "Las vacantes nuevas empiezan así." });
      return true;
    }
    if (result.code === "process_template_name_taken") return { name: failureText(result) };
    if (result.code === "process_template_changed") {
      const now = await reach(together(loadTemplatesAction)), theirs = now.ok ? now.data.items.find(one => one.id === id) : undefined;
      if (theirs) {
        const mine = await new Promise<boolean>(decide => setConflict({ decide }));
        setConflict(null);
        if (!mine) return false;
        version.current = theirs.version;
        return save(name, definition);
      }
    }
    notifyActionResult({ key: told, type: "error", title: "No se pudo guardar", description: `${failureText(result)} Lo que escribiste sigue aquí.`, reference: result.reference });
    return false;
  }

  return <>
    <TemplateEditor template={template} readOnly={!data.can_edit} backHref={LIST} renderPanel={props => <TemplatePanel {...props} />} onSave={save} />
    <ConfirmActionDialog open={conflict !== null} onOpenChange={open => { if (!open) conflict?.decide(false); }} onConfirm={() => conflict?.decide(true)} icon={Users}
      title="Alguien más guardó esta plantilla" description="La cambiaron mientras la editabas. Si guardas la tuya, se pierde lo que guardó la otra persona. Si no, abre la plantilla otra vez para ver la suya." confirmLabel="Guardar la mía" cancelLabel="Todavía no" />
  </>;
}

const Middle = ({ children }: { children: React.ReactNode }) => <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center p-4">{children}</div>;

function Loading() {
  return <div aria-busy="true" className="flex min-h-0 flex-1 flex-col max-md:min-h-[calc(100dvh-var(--header-height))]"><span role="status" className="sr-only">Abriendo la plantilla</span>
    <div className="flex min-h-17 items-center gap-3 border-b border-border bg-card px-4"><Skeleton className="size-9 rounded-xl" /><div className="flex flex-col gap-2"><Skeleton className="h-4.5 w-52" /><Skeleton className="h-3 w-32" /></div></div>
    <div className="flex flex-1 items-center justify-around gap-4 px-6 max-md:flex-col max-md:items-start max-md:justify-start max-md:pt-6 md:pl-36">{[0, 1, 2, 3, 4].map(index => <Skeleton key={index} className="size-17 rounded-[20px]" />)}</div>
  </div>;
}
