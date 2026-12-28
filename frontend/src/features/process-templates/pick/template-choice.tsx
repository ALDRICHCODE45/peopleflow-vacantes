"use client";

import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Template } from "../definition";
import { TemplateMiniPath } from "../list/template-mini-path";
import { whatText } from "../list/texts";
import { isOf } from "./which";

const BOX = "@container/card flex flex-col gap-3.5 rounded-2xl bg-card p-4 ring-1 ring-border";

/** Which template is used here and why, with its path. Whoever shows it says what changing it means. */
export function TemplateCard({ title, detail, template, children, onChange, label = "Cambiar" }: { title: string; detail: string; template: Template | null; children?: ReactNode; onChange?: () => void; label?: string }) {
  const id = useId();
  return <section aria-labelledby={id} className={BOX}>
    <div className="flex items-start gap-3"><div className="min-w-0 flex-1" aria-live="polite"><h4 id={id} className="text-[15px] leading-snug font-semibold wrap-anywhere">{title}</h4><p className="text-sm text-pretty text-muted-foreground">{detail}</p></div>
      {onChange && <Button type="button" variant="outline" className="h-10 shrink-0 rounded-xl px-3.5" onClick={onChange}>{label}</Button>}</div>
    {template && <><TemplateMiniPath small columns={template.definition.columns} /><p className="text-sm text-pretty text-muted-foreground">{whatText(template.definition)}</p></>}
    {children}
  </section>;
}

export const TemplateCardLoading = () => <div aria-busy="true" className={BOX}><span role="status" className="sr-only">Buscando su plantilla</span><div aria-hidden="true" className="flex flex-col gap-2"><Skeleton className="h-4.5 w-56" /><Skeleton className="h-3.5 w-40" /></div><Skeleton aria-hidden="true" className="h-7 w-full" /></div>;

/** Pressing one chooses it: there is nothing else to say here. */
export function TemplateChooser({ open, title, description, templates, current, client, none, onChoose, onClose }: {
  open: boolean; title: string; description: string; templates: Template[]; current: string | null; client: { id: string; name: string } | null;
  /** Leaves the client without one of its own. */ none?: { title: string; detail: string }; onChoose: (template: Template | null) => void; onClose: () => void;
}) {
  const row = (chosen: boolean) => cn("flex w-full flex-col gap-3 rounded-2xl p-3.5 text-left ring-1 ring-border outline-none ring-inset hover:bg-muted/50 focus-visible:pf-focus-outline", chosen && "bg-brand-selected ring-2 ring-brand-selected-edge hover:bg-brand-selected");
  return <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-lg">
      <DialogHeader><DialogTitle className="pr-10 leading-snug">{title}</DialogTitle><DialogDescription className="pr-10">{description}</DialogDescription></DialogHeader>
      <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-1 py-1">
        {none && <li><button type="button" aria-pressed={current === null} onClick={() => onChoose(null)} className={row(current === null)}><span><span className="flex items-center gap-2 text-[15px] font-semibold">{none.title}{current === null && <Check aria-hidden="true" className="size-4 text-primary-text" />}</span><span className="block text-sm text-muted-foreground">{none.detail}</span></span></button></li>}
        {templates.map(template => { const chosen = template.id === current, tag = client && isOf(template, client.id) ? `La de ${client.name}` : template.company_default ? "La de tu empresa" : null;
          return <li key={template.id}><button type="button" aria-pressed={chosen} aria-label={`${template.name}${tag ? `. ${tag}` : ""}`} onClick={() => onChoose(template)} className={row(chosen)}>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-semibold"><span className="wrap-anywhere">{template.name}</span>{chosen && <Check aria-hidden="true" className="size-4 text-primary-text" />}{tag && <span className="rounded-full bg-brand-selected px-2.5 py-0.5 text-xs text-brand-selected-foreground">{tag}</span>}</span>
            <TemplateMiniPath small columns={template.definition.columns} />
            <span className="text-sm text-pretty text-muted-foreground">{whatText(template.definition)}</span>
          </button></li>; })}
      </ul>
    </DialogContent>
  </Dialog>;
}
