"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { Copy } from "lucide-react";
import { notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { reach } from "@/features/clients/reach";
import { assignTemplateUseAction, createTemplateAction, loadAsTemplateAction, loadVacancySettingsAction } from "../actions";
import type { Definition } from "../definition";
import { MAX_TEMPLATE_NAME } from "../edit";
import { TemplateMiniPath } from "../list/template-mini-path";
import { failureText, whatText } from "../list/texts";
import { useTemplates } from "../list/use-templates";
import type { VacancyTemplate } from "../model";
import type { Requester } from "./vacancy-template";
import { together } from "@/lib/reads/together";

type Props = { vacancy: string; title: string; client: Requester };
/** Where the two things go, when it is not one beside the other. */
export type OriginParts = (origin: ReactNode, save: ReactNode) => ReactNode;

/** Where a vacancy came from, and the shortest way of making a template: saving one that already works well. */
export function VacancyOrigin({ vacancy, title, client, place }: Props & { place?: OriginParts }) {
  const { data } = useTemplates(), [now, setNow] = useState<VacancyTemplate | null>(null), [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let here = true;
    void reach(together(loadVacancySettingsAction, vacancy)).then(result => { if (here && result.ok) setNow(result.data); });
    return () => { here = false; };
  }, [vacancy]);
  // Only a template that is still there can be opened; the vacancy keeps its own copy whatever happens to it.
  const origin = data?.items.find(({ id }) => id === now?.template?.id), LINK = cn("rounded-md font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline", !place && "inline-flex min-h-10 items-center");
  const from = now?.template && <>Empezó con {origin ? <Link href={`/empresa/plantillas/${origin.id}`} className={LINK}>«{now.template.name}»</Link> : <span className="font-semibold text-foreground">«{now.template.name}»</span>}{origin && now.template.version !== null && origin.version > now.template.version && ", que cambió después"}{now.can_change && <>. <Link href={`/empresa/vacantes/borradores/${vacancy}#draft-template`} className={LINK}>Cambiar</Link></>}</>;
  const save = data?.can_edit && <Button ref={button} type="button" variant="outline" className="h-10 rounded-xl px-3.5" onClick={() => setOpen(true)}><Copy aria-hidden="true" data-icon="inline-start" />Guardar como plantilla</Button>;
  const dialog = <SaveAsTemplate open={open} vacancy={vacancy} title={title} client={client} onClose={() => setOpen(false)} finalFocus={button} />;
  if (place) return <>{place(from, save)}{dialog}</>;
  if (!from && !save) return null;
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{from && <p className="min-w-0 text-sm text-muted-foreground">{from}</p>}{save}{dialog}</div>;
}

function SaveAsTemplate({ open, onClose, finalFocus, ...props }: Props & { open: boolean; onClose: () => void; finalFocus: React.RefObject<HTMLButtonElement | null> }) {
  const busy = useRef(false);
  return <Dialog open={open} onOpenChange={next => { if (!next && !busy.current) onClose(); }}>
    <DialogContent finalFocus={finalFocus} className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-lg">{open && <Form {...props} busy={busy} onClose={onClose} />}</DialogContent>
  </Dialog>;
}

function Form({ vacancy, title, client, busy, onClose }: Props & { busy: React.RefObject<boolean>; onClose: () => void }) {
  const router = useRouter(), field = useId(), input = useRef<HTMLInputElement>(null);
  const [id] = useState(() => crypto.randomUUID()), [name, setName] = useState((client ? `Como trabajamos con ${client.name}` : `Como «${title}»`).slice(0, MAX_TEMPLATE_NAME)), [use, setUse] = useState(client !== null);
  const [definition, setDefinition] = useState<Definition | null>(null), [failed, setFailed] = useState(false), [wrong, setWrong] = useState<string | null>(null), [sending, setSending] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let here = true;
    setFailed(false);
    void reach(together(loadAsTemplateAction, vacancy)).then(result => { if (!here) return; if (result.ok) setDefinition(result.data.definition); else setFailed(true); });
    return () => { here = false; };
  }, [vacancy, attempt]);
  const refuse = (text: string) => { setWrong(text); input.current?.focus(); };

  async function save() {
    if (busy.current || !definition) return;
    if (!name.trim()) return refuse("Escribe un nombre para la plantilla.");
    busy.current = true; setSending(true); setWrong(null);
    const made = await reach(createTemplateAction(id, name.trim(), definition)), used = made.ok && client && use ? await reach(assignTemplateUseAction(client.id, id)) : null;
    busy.current = false; setSending(false);
    if (!made.ok) {
      if (made.code === "process_template_name_taken") return refuse(failureText(made));
      return notifyActionResult({ key: "template-save-as", type: "error", title: "No se pudo guardar la plantilla", description: failureText(made), reference: made.reference });
    }
    onClose();
    const missed = used && !used.ok;
    notifyActionResult({ key: "template-save-as", type: missed ? "warning" : "success", title: `Guardaste «${made.data.name}»`, description: missed ? `Pero no quedó para ${client!.name}. Elígela en su ficha, en Clientes.` : used ? `Las vacantes nuevas de ${client!.name} empiezan así.` : "Ya la puedes elegir en tus vacantes nuevas.", action: { title: "Ver plantilla", onClick: () => router.push(`/empresa/plantillas/${id}`) } });
  }

  return <form className="contents" onSubmit={event => { event.preventDefault(); void save(); }}>
    <DialogHeader><DialogTitle className="pr-10 leading-snug">Guardar como plantilla</DialogTitle><DialogDescription className="pr-10">Tus próximas vacantes podrán empezar como esta.</DialogDescription></DialogHeader>
    <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 py-1">
      <Field data-invalid={wrong ? true : undefined}><FieldLabel htmlFor={`${field}-name`}>Nombre</FieldLabel>
        <Input id={`${field}-name`} ref={input} autoFocus onFocus={event => event.target.select()} value={name} maxLength={MAX_TEMPLATE_NAME} disabled={sending} aria-invalid={!!wrong} aria-describedby={wrong ? `${field}-wrong` : undefined} onChange={event => { setName(event.target.value); setWrong(null); }} className="h-11 text-base sm:text-sm" />
        {wrong && <FieldError id={`${field}-wrong`}>{wrong}</FieldError>}</Field>
      <section className="flex flex-col gap-3"><h3 className="text-sm font-medium">Qué se guarda</h3>
        {failed ? <p role="alert" className="text-sm">No pudimos leer cómo está configurada. <Button type="button" variant="outline" className="ml-1 h-10" onClick={() => setAttempt(value => value + 1)}>Reintentar</Button></p>
          : !definition ? <div aria-busy="true"><span role="status" className="sr-only">Leyendo cómo está configurada</span><Skeleton aria-hidden="true" className="h-7 w-full" /></div>
          : <><TemplateMiniPath columns={definition.columns} /><p className="text-sm text-pretty text-muted-foreground">{whatText(definition)}</p></>}
        <p className="text-sm text-pretty text-muted-foreground">No se guardan el puesto, el sueldo, el equipo ni los candidatos.</p></section>
      {client && <div className="flex min-h-12 items-center gap-3"><label htmlFor={`${field}-use`} className="min-w-0 flex-1 cursor-pointer"><span id={`${field}-use-label`} className="block text-[15px] font-medium">Usarla con {client.name}</span><span className="block text-sm text-muted-foreground">Sus vacantes nuevas empiezan así</span></label>
        <Switch id={`${field}-use`} aria-labelledby={`${field}-use-label`} checked={use} disabled={sending} onCheckedChange={setUse} /></div>}
    </div>
    <DialogFooter><Button type="button" variant="outline" className="h-10" disabled={sending} onClick={onClose}>Cancelar</Button><Button type="submit" className="h-10" disabled={sending || !definition} aria-busy={sending}>{sending && <Spinner aria-hidden="true" />}Guardar plantilla</Button></DialogFooter>
  </form>;
}
