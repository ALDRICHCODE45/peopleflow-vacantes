"use client";

import { useId, useRef, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { notifyActionResult } from "@/components/feedback/notify";
import { reach } from "@/features/clients/reach";
import type { Template } from "../definition";
import { MAX_TEMPLATE_NAME } from "../edit";
import { createTemplateAction } from "../actions";
import { failureText } from "./texts";
import { TemplateMiniPath } from "./template-mini-path";

type Props = { templates: Template[]; recommendedId: string | null; onOpenChange: (open: boolean) => void; onCreated: (template: Template) => void };

export function CreateDialog({ open, finalFocus, ...props }: Props & { open: boolean; finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"] }) {
  const busy = useRef(false);
  return <Dialog open={open} onOpenChange={next => { if (!busy.current) props.onOpenChange(next); }}>
    <DialogContent finalFocus={finalFocus} className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-lg">{open && <Create {...props} busy={busy} />}</DialogContent>
  </Dialog>;
}

function Create({ templates, recommendedId, onOpenChange, onCreated, busy }: Props & { busy: React.RefObject<boolean> }) {
  const router = useRouter(), field = useId(), input = useRef<HTMLInputElement>(null);
  // The same id every time it is sent: pressing twice, or again after a lost answer, never makes two.
  const [id] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(""), [from, setFrom] = useState(recommendedId ?? templates[0]?.id), [wrong, setWrong] = useState<string | null>(null), [sending, setSending] = useState(false);
  const base = templates.find(template => template.id === from) ?? templates[0];
  const refuse = (text: string) => { setWrong(text); input.current?.focus(); };

  async function create() {
    if (busy.current || !base) return;
    if (!name.trim()) return refuse("Escribe un nombre para la plantilla.");
    busy.current = true; setSending(true); setWrong(null);
    const result = await reach(createTemplateAction(id, name.trim(), base.definition));
    busy.current = false;
    if (result.ok) {
      onCreated(result.data);
      onOpenChange(false);
      return router.push(`/empresa/plantillas/${result.data.id}`);
    }
    setSending(false);
    if (result.code === "process_template_name_taken") return refuse(failureText(result));
    notifyActionResult({ key: "template-create", type: "error", title: "No se pudo crear la plantilla", description: failureText(result), reference: result.reference });
  }

  return <form className="contents" onSubmit={event => { event.preventDefault(); void create(); }}>
    <DialogHeader><DialogTitle className="pr-10 leading-snug">Nueva plantilla</DialogTitle><DialogDescription className="pr-10">Empieza de una que ya tienes y cámbiala. La otra se queda como está.</DialogDescription></DialogHeader>
    <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 py-1">
      <Field data-invalid={wrong ? true : undefined}>
        <FieldLabel htmlFor={`${field}-name`}>Nombre</FieldLabel>
        <Input id={`${field}-name`} ref={input} autoFocus value={name} maxLength={MAX_TEMPLATE_NAME} disabled={sending} aria-invalid={!!wrong} aria-describedby={wrong ? `${field}-wrong` : undefined} placeholder="Por ejemplo, Puestos de almacén" onChange={event => { setName(event.target.value); setWrong(null); }} className="h-11 text-base sm:text-sm" />
        {wrong && <FieldError id={`${field}-wrong`}>{wrong}</FieldError>}
      </Field>
      <fieldset disabled={sending} className="flex flex-col gap-2.5"><legend className="mb-2.5 text-sm font-medium">Empezar de</legend>
        {templates.map(template => <label key={template.id} className="flex cursor-pointer flex-col gap-3 rounded-2xl p-3.5 ring-1 ring-border ring-inset hover:bg-muted/50 has-checked:bg-brand-selected has-checked:ring-2 has-checked:ring-brand-selected-edge has-focus-visible:pf-focus-outline">
          <span className="flex items-center gap-2.5 text-[15px] font-semibold"><input type="radio" name={`${field}-from`} checked={template.id === base?.id} onChange={() => setFrom(template.id)} aria-label={template.name} className="size-4.5 shrink-0 accent-primary outline-none" /><span className="min-w-0 wrap-anywhere">{template.name}</span></span>
          <TemplateMiniPath small columns={template.definition.columns} />
        </label>)}
      </fieldset>
    </div>
    <DialogFooter><Button type="button" variant="outline" className="h-10" disabled={sending} onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" className="h-10" disabled={sending || !base} aria-busy={sending}>{sending && <Spinner aria-hidden="true" />}Crear y abrir</Button></DialogFooter>
  </form>;
}
