"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceList } from "@/components/ui/choice-list";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_COMMENT, MAX_MESSAGE, REASONS } from "../model";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useWide } from "./hooks";
import { BigButton } from "./parts";

/** From the bottom on a phone, where the thumb is and a drag closes it; in the middle on a computer. */
export function PortalSheet({ open, onClose, title, description, children, footer, tall, bare }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; tall?: boolean;
  /** The content brings its own scroll and margins. */
  bare?: boolean;
}) {
  const wide = useWide();
  const keyboard = useKeyboardInset(open && !wide);
  const heading = useRef<HTMLHeadingElement>(null);
  const change = (next: boolean) => { if (!next) onClose(); };
  const body = bare ? children : <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-4", tall && "bg-muted p-4")}>{children}</div>;
  const foot = footer && <div className="flex-none border-t border-border px-5 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>;
  const close = <X aria-hidden="true" className="size-5" />;
  const titleClass = "text-[19px] leading-snug font-semibold tracking-[-0.01em] outline-none";

  if (wide) return <Dialog open={open} onOpenChange={change}>
    <DialogContent showCloseButton={false} initialFocus={heading} className={cn("pf-portal flex max-h-[min(92dvh,47.5rem)] flex-col gap-0 overflow-hidden p-0 text-base sm:max-w-[35rem]", tall && "h-[92dvh] max-h-none sm:max-w-[47.5rem]")}>
      <div className="flex flex-none items-start gap-2 pt-4 pr-2 pb-3 pl-5">
        <div className="min-w-0 flex-1 pt-1.5"><DialogTitle ref={heading} tabIndex={-1} className={titleClass}>{title}</DialogTitle>
          {description && <DialogDescription className="mt-0.5 text-[15px] text-pretty">{description}</DialogDescription>}</div>
        <Button variant="ghost" aria-label="Cerrar" className="size-11 rounded-xl" onClick={onClose}>{close}</Button>
      </div>
      {body}{foot}
    </DialogContent>
  </Dialog>;

  return <Drawer open={open} onOpenChange={change} showSwipeHandle>
    <DrawerContent initialFocus={heading} style={keyboard ? { paddingBottom: keyboard } : undefined}
      className={cn("pf-portal rounded-b-none border-x-0 border-b-0 text-base [--drawer-content-max-height:92dvh]! [--drawer-inset:0px]!", tall && "[--drawer-content-height:92dvh]!")}>
      <div className="flex flex-none items-start gap-2 pr-2 pb-2 pl-5">
        <div className="min-w-0 flex-1 pt-1.5 text-left"><DrawerTitle ref={heading} tabIndex={-1} className={titleClass}>{title}</DrawerTitle>
          {description && <DrawerDescription className="mt-0.5 text-[15px] text-pretty">{description}</DrawerDescription>}</div>
        <DrawerClose render={<Button variant="ghost" aria-label="Cerrar" className="size-11 rounded-xl" />}>{close}</DrawerClose>
      </div>
      {body}{foot}
    </DrawerContent>
  </Drawer>;
}

export function InlineError({ id, children }: { id?: string; children: ReactNode }) {
  return <p id={id} role="alert" className="flex items-start gap-2 text-[15px] leading-snug text-status-danger"><AlertCircle aria-hidden="true" className="mt-px size-[18px] flex-none" /><span>{children}</span></p>;
}

/** Ready-made sentences: on a phone, a tap is worth a line of typing. */
export function Suggestions({ options, onPick }: { options: string[]; onPick: (text: string) => void }) {
  return <div className="-mx-5 mt-2.5 flex [scrollbar-width:none] gap-2 overflow-x-auto px-5 py-0.5">
    {options.map(text => <Button key={text} type="button" variant="outline" onClick={() => onPick(text)} className="h-10 flex-none rounded-full bg-card px-3.5 text-sm motion-safe:active:scale-[.96]">{text}</Button>)}
  </div>;
}

const TEXT = "aria-invalid:focus-visible:outline-none min-h-24 max-h-52 resize-none rounded-2xl bg-input/55 px-4 py-3.5 text-base leading-snug md:text-base";
const join = (value: string, more: string) => value.trim() ? `${value.trim()} ${more}` : more;

export type Rejection = { reason: string | null; comment: string };

export function RejectSheet({ open, onClose, name, recruiter, draft, onDraft, onSend }: {
  open: boolean; onClose: () => void; name: string; recruiter: string; draft: Rejection; onDraft: (next: Rejection) => void; onSend: () => void;
}) {
  const [missing, setMissing] = useState(false);
  const comment = useId();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) setMissing(false); }, [open]);
  const send = () => {
    if (draft.reason) return onSend();
    setMissing(true);
    list.current?.querySelector<HTMLElement>("[role=radio]")?.focus();
  };
  return <PortalSheet open={open} onClose={onClose} title={`¿Por qué no avanza ${name}?`} description={`Le ayuda a ${recruiter} a buscar mejor. ${name} no lo ve.`}
    footer={<BigButton className="w-full" onClick={send}>Enviar respuesta</BigButton>}>
    <div ref={list}>
      <ChoiceList legend="Motivo" hideLegend options={REASONS.map(reason => ({ ...reason }))} value={draft.reason} error={missing && !draft.reason ? "Elige un motivo para continuar" : undefined}
        onValueChange={reason => { setMissing(false); onDraft({ ...draft, reason }); }} className="[&_[role=radio]_span]:text-base" />
    </div>
    <label htmlFor={comment} className="mt-4.5 mb-2 block text-[15px] font-semibold">Cuéntale más <span className="font-normal text-muted-foreground">Opcional</span></label>
    <Textarea id={comment} className={TEXT} maxLength={MAX_COMMENT} value={draft.comment} onChange={event => onDraft({ ...draft, comment: event.target.value })} placeholder="Por ejemplo: busco a alguien con más experiencia en esto" />
  </PortalSheet>;
}

export function AskSheet({ open, onClose, recruiter, about, draft, onDraft, busy, error, onSend }: {
  open: boolean; onClose: () => void; recruiter: string; about: string; draft: string; onDraft: (next: string) => void; busy: boolean; error: string | null; onSend: () => void;
}) {
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  useEffect(() => { if (open) setMissing(false); }, [open]);
  const send = () => {
    if (draft.trim()) return onSend();
    setMissing(true);
    field.current?.focus();
  };
  const shown = missing && !draft.trim() ? "Escribe tu pregunta para enviarla" : error;
  return <PortalSheet open={open} onClose={onClose} title={`Pregúntale a ${recruiter}`} description={`Sobre ${about}. Puedes decidir después.`}
    footer={<BigButton className="w-full" aria-busy={busy} disabled={busy} onClick={send}>{busy && <Spinner aria-hidden="true" />}{busy ? "Enviando" : "Enviar pregunta"}</BigButton>}>
    <Textarea ref={field} aria-label="Tu pregunta" aria-invalid={shown ? true : undefined} aria-describedby={shown ? errorId : undefined} maxLength={MAX_MESSAGE} className={cn(TEXT, "min-h-28")} value={draft} onChange={event => onDraft(event.target.value)} placeholder="Escribe tu pregunta" />
    {shown && <div className="mt-2"><InlineError id={errorId}>{shown}</InlineError></div>}
    <Suggestions options={["¿Cuánto espera ganar?", "¿Puede viajar?", "¿Por qué quiere cambiar?"]} onPick={text => { onDraft(join(draft, text)); field.current?.focus(); }} />
  </PortalSheet>;
}

export function AccessSheet({ open, onClose, name, agency, others }: { open: boolean; onClose: () => void; name: string; agency: string; others: number }) {
  return <PortalSheet open={open} onClose={onClose} title={name} description={`Entraste con el enlace que te mandó ${agency}.`}
    footer={<form action="/portal/api/leave" method="post"><BigButton type="submit" variant="outline" className="w-full">Salir de este dispositivo</BigButton></form>}>
    <p className="text-pretty">Solo tú puedes usarlo. Si compartes este dispositivo, sal cuando termines: tus respuestas quedan guardadas.</p>
    {others > 0 && <p className="mt-3"><Link href="/portal/envios" prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-primary-text underline-offset-4 hover:underline">Ver todos tus grupos ({others + 1})</Link></p>}
    <p className="mt-3"><a href="/aviso-de-privacidad" target="_blank" rel="noreferrer" className="font-semibold text-primary-text underline-offset-4 hover:underline">Cómo cuidamos los datos de los candidatos</a></p>
  </PortalSheet>;
}
