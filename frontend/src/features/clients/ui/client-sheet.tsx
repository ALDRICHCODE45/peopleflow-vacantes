"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { cn } from "cn";
import { BellOff, CircleAlert, Ellipsis, MailWarning, PencilLine, Plus, UserMinus, X } from "lucide-react";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { givenName, initials } from "@/features/client-portal/model";
import { accentAvatar } from "@/lib/accent";
import { loadContactsAction, removeContactAction } from "../actions";
import { KIND, type Client, type Contact } from "../model";
import { reach } from "../reach";
import { ContactForm } from "./contact-form";

/** Where the keyboard goes when the sheet closes: the row may have lost the button that opened it. */
export const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-client="${CSS.escape(id)}"]`);
const NEW = "new";

/** One client and the persons there who look at the candidates. */
export function ClientSheet({ client, open, adding, onCount, onClose, onClosed, finalFocus }: {
  client: Client; open: boolean; adding: boolean; onCount: (id: string, active: number) => void;
  onClose: () => void; onClosed: () => void; finalFocus: ComponentProps<typeof SheetContent>["finalFocus"];
}) {
  // Nobody to wait for: the form is there at once.
  const [contacts, setContacts] = useState<Contact[] | null>(client.active_contacts === 0 ? [] : null);
  const [failed, setFailed] = useState(false);
  /** The person being written: `new`, the id of somebody, or nobody. */
  const [form, setForm] = useState<string | null>(adding ? NEW : null);
  const [dirty, setDirty] = useState(false);
  /** What the user asked for while there was something unsaved. */
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [leaving, setLeaving] = useState<Contact | null>(null);
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const load = useCallback(async () => {
    setFailed(false);
    const result = await reach(loadContactsAction(client.id));
    if (result.ok) { setContacts(result.data); onCount(client.id, result.data.length); } else setFailed(true);
  }, [client.id, onCount]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!back) return;
    root.current?.querySelector<HTMLElement>(`[data-return="${CSS.escape(back)}"]`)?.focus();
    setBack(null);
  }, [back]);

  const write = (who: string | null, to: string | null = null) => { setDirty(false); setForm(who); if (to) setBack(to); };
  const guard = (next: () => void) => { if (dirty) setLeave(() => next); else next(); };
  const told = (type: "success" | "info", text: string, description?: string) => notifyActionResult({ key: "client-contact", type, title: text, description });

  async function remove() {
    if (!leaving) return;
    setBusy(true);
    const result = await reach(removeContactAction(client.id, leaving.id));
    setBusy(false);
    if (!result.ok) return notifyActionResult({ key: "client-contact", type: "error", title: `No pudimos quitar a ${givenName(leaving.full_name)}`, description: "Vuelve a intentarlo. Mientras tanto sigue teniendo acceso.", reference: { ...result.reference, at: new Date().toISOString() } });
    const left = contacts?.filter(contact => contact.id !== leaving.id) ?? [];
    setLeaving(null);
    setContacts(left);
    onCount(client.id, left.length);
    setBack("add");
    told("success", `${givenName(leaving.full_name)} ya no tiene acceso`, "Lo que respondió se conserva.");
  }

  const body = () => {
    if (!contacts) return failed
      ? <SectionEmpty icon={CircleAlert} tone="info" title="No pudimos cargar a las personas" description="Revisa tu conexión y vuelve a intentarlo." primaryAction={{ label: "Reintentar", onClick: () => void load() }} />
      : <div aria-busy="true" className="flex flex-col gap-5 pt-1"><span role="status" className="sr-only">Cargando a las personas de {client.name}</span>{[0, 1].map(row => <div key={row} aria-hidden="true" className="flex items-center gap-3"><Skeleton className="size-10 rounded-full" /><div className="flex flex-col gap-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-48" /></div></div>)}</div>;
    return <>
      {contacts.length > 0 && <ul aria-label={`Personas de ${client.name}`} className="divide-y divide-border">{contacts.map(contact => <li key={contact.id} className="py-3.5 first:pt-0 last:pb-0">
        {form === contact.id
          ? <ContactForm client={client} contact={contact} withPhone roomy autoFocus onDirty={setDirty} onCancel={() => write(null, contact.id)}
              onSaved={saved => { setContacts(old => old?.map(item => item.id === saved.id ? { ...item, ...saved, email_bounced: item.email_bounced, reminders_off: item.reminders_off } : item) ?? null); write(null, contact.id); told("success", "Cambios guardados"); }}
              onGone={() => { write(null, "add"); void load(); told("info", `${givenName(contact.full_name)} ya no está en la lista`, "Alguien de tu equipo quitó a esta persona."); }} />
          : <Person contact={contact} onEdit={() => guard(() => write(contact.id))} onRemove={() => setLeaving(contact)} />}
      </li>)}</ul>}
      {form === NEW
        ? <section aria-label="Agregar persona" className={cn("flex flex-col gap-4", contacts.length > 0 && "border-t border-border pt-5")}>
            <div><h3 className="text-[15px] font-semibold">Agregar persona</h3><p className="mt-0.5 text-sm text-pretty text-muted-foreground">Le llegará un correo cada vez que le envíes candidatos.</p></div>
            <ContactForm client={client} withPhone roomy autoFocus onDirty={setDirty} onCancel={() => write(null, "add")}
              onSaved={saved => { const all = [...contacts, saved]; setContacts(all); onCount(client.id, all.length); write(null, "add"); told("success", `Agregaste a ${givenName(saved.full_name)}`, "Ya puedes elegir a esta persona al enviar candidatos."); }} /></section>
        : <div className={cn("flex flex-col gap-3", contacts.length > 0 && "border-t border-border pt-4")}>
            {contacts.length === 0 && <p className="text-sm text-pretty text-muted-foreground">Nadie recibe candidatos todavía. Agrega a quien los revisa en {client.name}.</p>}
            <Button type="button" variant={contacts.length === 0 ? "default" : "outline"} data-return="add" className="h-10 self-start" onClick={() => guard(() => write(NEW))}><Plus aria-hidden="true" data-icon="inline-start" />Agregar persona</Button></div>}
    </>;
  };

  return <Sheet open={open} onOpenChange={next => { if (!next) guard(onClose); }} onOpenChangeComplete={next => { if (!next) onClosed(); }}>
    <SheetContent side="right" showCloseButton={false} initialFocus={adding ? false : title} finalFocus={finalFocus}
      className="gap-0 bg-card max-sm:[--sheet-inset:0px] max-sm:data-[side=right]:rounded-none max-sm:data-[side=right]:border-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b px-6 py-3"><span className="text-xs text-muted-foreground">Quién revisa a los candidatos</span>
        <SheetClose render={<Button type="button" variant="ghost" size="icon" className="min-h-10 min-w-10" aria-label="Cerrar" />}><X aria-hidden="true" /></SheetClose></div>
      <SheetHeader className="flex-row items-center gap-3.5 pb-5">
        <Avatar aria-hidden="true" className="size-12 shrink-0"><AvatarFallback className={accentAvatar}>{initials(client.name)}</AvatarFallback></Avatar>
        <div className="min-w-0"><SheetTitle ref={title} tabIndex={-1} className="text-xl font-semibold tracking-tight break-words outline-none">{client.name}</SheetTitle><SheetDescription>{KIND[client.kind]}</SheetDescription></div>
      </SheetHeader>
      <div ref={root} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 pt-1 pb-6">{body()}</div>
      <ConfirmActionDialog open={leaving !== null} onOpenChange={next => { if (!next && !busy) { setBack(leaving?.id ?? null); setLeaving(null); } }} icon={UserMinus} tone="destructive" pending={busy}
        title={`¿Quitar a ${leaving ? givenName(leaving.full_name) : "esta persona"}?`} description="Deja de poder entrar en este momento, también con los enlaces que ya tiene. Lo que respondió se conserva." confirmLabel="Quitar" pendingLabel="Quitando…" onConfirm={() => void remove()} />
      <ConfirmActionDialog open={leave !== null} onOpenChange={next => { if (!next) setLeave(null); }} icon={PencilLine} tone="destructive"
        title="¿Descartar lo que escribiste?" description="Todavía no está guardado." cancelLabel="Seguir editando" confirmLabel="Descartar" onConfirm={() => { const next = leave; setLeave(null); setDirty(false); next?.(); }} />
    </SheetContent>
  </Sheet>;
}

function Person({ contact, onEdit, onRemove }: { contact: Contact; onEdit: () => void; onRemove: () => void }) {
  return <div className="flex items-start gap-3">
    <Avatar aria-hidden="true" size="lg"><AvatarFallback>{initials(contact.full_name)}</AvatarFallback></Avatar>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14.5px] font-semibold"><span className="min-w-0 break-words">{contact.full_name}</span>{!contact.can_decide && <Badge variant="outline">Solo ve y pregunta</Badge>}</div>
      <div className="mt-0.5 flex flex-wrap gap-x-2.5 text-[13px] text-muted-foreground"><span className="min-w-0 [overflow-wrap:anywhere]">{contact.email}</span>{contact.phone && <span className="whitespace-nowrap">{contact.phone}</span>}</div>
      {contact.email_bounced && <Note tone="text-status-danger" icon={MailWarning}>No le llegan los correos. Confirma su dirección: si está mal, quita a esta persona y agrégala con la correcta.</Note>}
      {contact.reminders_off && <Note tone="text-muted-foreground" icon={BellOff}>Pidió no recibir recordatorios. Los envíos nuevos sí le llegan.</Note>}
    </div>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" className="size-10" data-return={contact.id} aria-label={`Acciones de ${contact.full_name}`} />}><Ellipsis aria-hidden="true" /></DropdownMenuTrigger>
      <DropdownMenuContent align="end"><DropdownMenuGroup>
        <DropdownMenuItem className="min-h-10" onClick={onEdit}>Editar datos</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-10" variant="destructive" onClick={onRemove}>Quitar</DropdownMenuItem>
      </DropdownMenuGroup></DropdownMenuContent>
    </DropdownMenu>
  </div>;
}

const Note = ({ tone, icon: Icon, children }: { tone: string; icon: typeof BellOff; children: string }) =>
  <div className={cn("mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug text-pretty", tone)}><Icon aria-hidden="true" className="mt-px size-3.5 shrink-0" />{children}</div>;
