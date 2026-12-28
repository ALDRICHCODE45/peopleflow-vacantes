"use client";

import { Fragment, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowRight, Building2, CircleAlert, Copy, Ellipsis, LogIn, Plus, Route } from "lucide-react";
import { StateCard } from "@/components/feedback/state-card";
import { notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { reach } from "@/features/clients/reach";
import type { Template } from "../definition";
import { MAX_TEMPLATE_NAME } from "../edit";
import { PIECE_ICONS } from "../icons";
import { archiveTemplateAction, assignTemplateUseAction, createTemplateAction } from "../actions";
import { ArchiveDialog } from "./archive-dialog";
import { CreateDialog } from "./create-dialog";
import { TemplatePath } from "./template-path";
import { factsOf, failureText, whatText } from "./texts";
import { useTemplates } from "./use-templates";

const CARD = "@container/card relative flex flex-col gap-4 rounded-3xl bg-card p-4 ring-1 ring-border sm:p-5";
const pageOf = (id: string) => `/empresa/plantillas/${id}`;

/** First the one of everybody, then those of some client. */
const rank = (template: Template) => template.company_default ? 0 : template.clients.length > 0 ? 1 : 2;

/** How the agency works: its templates, each one recognized by its path. */
export function TemplatesPage() {
  const router = useRouter(), { data, failure, reload, update } = useTemplates();
  const [creating, setCreating] = useState(false), [archiving, setArchiving] = useState<Template | null>(null), [busy, setBusy] = useState<string | null>(null);
  const create = useRef<HTMLButtonElement>(null);
  const templates = [...data?.items ?? []].sort((a, b) => rank(a) - rank(b)), mine = data?.can_edit ?? false, recommended = data?.recommended_id ?? null;

  /** Copying it by hand is only another way of «Nueva plantilla»: its page opens, where its name is changed. */
  async function duplicate(template: Template) {
    setBusy(template.id);
    const taken = new Set(templates.map(one => one.name.toLowerCase()));
    let name = "";
    for (let copy = 1; !name || taken.has(name.toLowerCase()); copy++) { const end = copy > 1 ? ` ${copy}` : ""; name = `${`Copia de ${template.name}`.slice(0, MAX_TEMPLATE_NAME - end.length).trim()}${end}`; }
    const result = await reach(createTemplateAction(crypto.randomUUID(), name, template.definition));
    setBusy(null);
    if (result.ok) return router.push(pageOf(result.data.id));
    notifyActionResult({ key: "template-duplicate", type: "error", title: `No se pudo duplicar «${template.name}»`, description: failureText(result), reference: result.reference });
  }

  async function spread(template: Template, on: boolean) {
    setBusy(template.id);
    const result = await reach(assignTemplateUseAction(null, on ? template.id : null));
    setBusy(null);
    if (!result.ok) return notifyActionResult({ key: "template-use", type: "error", title: "No se pudo cambiar", description: failureText(result), reference: result.reference });
    update(old => old && { ...old, items: old.items.map(one => ({ ...one, company_default: on && one.id === template.id })) });
    notifyActionResult({ key: "template-use", type: "success", title: on ? `Toda la agencia usa «${template.name}»` : `«${template.name}» ya no es la de toda la agencia`, description: on ? "Así empiezan las vacantes nuevas, menos las de un cliente que tenga la suya." : undefined });
  }

  async function archive() {
    if (!archiving) return;
    const { id, name } = archiving, result = await reach(archiveTemplateAction(id));
    setArchiving(null);
    if (!result.ok) return notifyActionResult({ key: "template-archive", type: "error", title: `No se pudo archivar «${name}»`, description: failureText(result), reference: result.reference });
    update(old => old && { ...old, recommended_id: old.recommended_id === id ? null : old.recommended_id, items: old.items.filter(one => one.id !== id) });
    notifyActionResult({ key: "template-archive", type: "success", title: `Archivaste «${name}»` });
  }

  const content = () => {
    if (failure) {
      const out = failure.code === "unauthenticated";
      return <StateCard icon={out ? LogIn : CircleAlert} tone={failure.code === "forbidden" ? "forbidden" : "error"} title={out ? "Tu sesión expiró" : failure.code === "forbidden" ? "No tienes acceso" : "No pudimos cargar tus plantillas"} description={failure.code === "forbidden" ? "Las plantillas son para quienes trabajan en la agencia." : failureText(failure)}
        primaryAction={out ? { label: "Iniciar sesión", href: "/empresa/login" } : { label: "Reintentar", onClick: () => void reload() }} />;
    }
    if (!data) return <Loading />;
    if (templates.length === 0) return <StateCard icon={Route} tone="info" title="No tienes plantillas" description="Las vacantes nuevas empiezan solo con las columnas de siempre." />;
    return <ul aria-label="Plantillas" className="flex flex-col gap-3">{templates.map(template => <li key={template.id} className={`group ${CARD} transition-shadow hover:ring-2 hover:ring-brand-selected-edge`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><h2 className="text-[17px] leading-snug font-semibold wrap-anywhere"><Link href={pageOf(template.id)} className="outline-none after:absolute after:inset-0 after:z-1 after:rounded-3xl focus-visible:after:pf-focus-outline">{template.name}</Link></h2>
          <Users template={template} /></div>
        {mine && <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="ghost" aria-label={`Acciones de ${template.name}`} disabled={busy !== null} className="relative z-1 -mt-1 -mr-1.5 size-10 shrink-0 rounded-xl pointer-coarse:size-11" />}><Ellipsis aria-hidden="true" className="size-5" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-60">
            <DropdownMenuItem onClick={() => spread(template, !template.company_default)}><Building2 aria-hidden="true" />{template.company_default ? "Dejar de usarla en toda la agencia" : "Usarla en toda la agencia"}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => duplicate(template)}><Copy aria-hidden="true" />Duplicar</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setArchiving(template)}><Archive aria-hidden="true" />Archivar</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      <TemplatePath columns={template.definition.columns} />
      <Facts template={template} />
    </li>)}</ul>;
  };

  return <>
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 flex-col gap-2"><h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">Cómo trabaja tu agencia</h1>
        <p className="max-w-3xl text-sm text-pretty text-muted-foreground">Cada vacante nueva empieza con una de estas. Cambiar una plantilla no mueve las vacantes que ya tienes.{data && !mine && " Solo el dueño de la agencia las cambia."}</p></div>
      {mine && <Button ref={create} type="button" className="h-10 shrink-0 max-sm:h-11 max-sm:w-full" onClick={() => setCreating(true)}><Plus aria-hidden="true" data-icon="inline-start" />Nueva plantilla</Button>}
    </header>
    {content()}
    {mine && <>
      <CreateDialog open={creating} templates={templates} recommendedId={recommended} onOpenChange={setCreating} onCreated={made => update(old => old && { ...old, items: [...old.items, made] })} finalFocus={() => create.current ?? true} />
      <ArchiveDialog template={archiving} templates={templates} recommendedId={recommended} onOpenChange={open => { if (!open) setArchiving(null); }} onConfirm={archive} />
    </>}
  </>;
}

const MANY = 3;
/** Who starts with it: the whole agency stands out, because it is the one of whoever has none. */
function Users({ template: { company_default, clients } }: { template: Template }) {
  const total = clients.length + Number(company_default), rest = clients.length - MANY;
  if (total === 0) return <p className="mt-1.5 text-sm leading-6 text-muted-foreground">Todavía no la usa nadie</p>;
  return <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm leading-6 text-muted-foreground">{total > 1 ? "La usan" : "La usa"}{" "}
    {company_default && <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-selected px-2.5 text-[13px] font-medium text-brand-selected-foreground"><Building2 aria-hidden="true" className="size-3.5" />toda la agencia</span>}
    {clients.slice(0, MANY).map(client => <Fragment key={client.id}>{" "}<span className="max-w-full truncate rounded-full bg-muted px-2.5 dark:ring-1 dark:ring-border text-[13px] font-medium text-foreground">{client.name}</span></Fragment>)}
    {rest > 0 && <>{" "}<span>y {rest} más</span></>}</p>;
}

/** What it adds to the path, and that behind it there is a map. */
function Facts({ template: { definition } }: { template: Template }) {
  const facts = factsOf(definition);
  return <div className="flex items-end justify-between gap-4">
    {facts.length > 0 ? <ul aria-label="Lo que incluye" className="flex min-w-0 flex-wrap gap-x-5 gap-y-1.5">{facts.map(({ piece, text }) => { const Icon = PIECE_ICONS[piece]; return <li key={piece} className="flex items-center gap-2 text-sm"><Icon aria-hidden="true" className={cn("size-4 shrink-0", piece === "client" ? "text-primary-text" : piece === "delivered" ? "text-status-success" : "text-muted-foreground")} />{text}</li>; })}</ul>
      : <p className="text-sm text-pretty text-muted-foreground">{whatText(definition)}</p>}
    <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground transition-[translate,color] group-hover:text-primary-text motion-safe:group-hover:translate-x-1" />
  </div>;
}

const Loading = () => <div aria-busy="true" className="flex flex-col gap-3"><span role="status" className="sr-only">Cargando tus plantillas</span>
  {[0, 1, 2].map(row => <div key={row} aria-hidden="true" className={CARD}><div className="flex flex-col gap-2"><Skeleton className="h-5 w-52" /><Skeleton className="h-3.5 w-36" /></div>
    <Skeleton className="h-[52px] rounded-2xl @3xl/card:h-[133px]" /><Skeleton className="h-3.5 w-3/5" /></div>)}</div>;
