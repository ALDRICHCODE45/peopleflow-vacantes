"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { cn } from "cn";
import { BellOff, CircleAlert, Ellipsis, MailWarning, PencilLine, Plus, UserMinus, UserRoundPlus, X } from "lucide-react";
import { Arriving } from "@/components/motion/travel";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { SheetActions } from "@/components/feedback/sheet-actions";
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
import { ContactPanel } from "./contact-form";
import { ClientTemplate } from "@/features/process-templates/pick/client-template";
import { together } from "@/lib/reads/together";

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
    const result = await reach(together(loadContactsAction, client.id));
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
  const told = (type: "success" | "info", person: string, text: string, description?: string) => notifyActionResult({ key: "client-contact", type, title: text, description, person });

  async function remove() {
    if (!leaving) return;
    setBusy(true);
    const result = await reach(removeContactAction(client.id, leaving.id));
    setBusy(false);
    if (!result.ok) return notifyActionResult({ key: "client-contact", type: "error", person: leaving.full_name, title: `No pudimos quitar a ${givenName(leaving.full_name)}`, description: "Vuelve a intentarlo. Mientras tanto sigue teniendo acceso.", reference: { ...result.reference, at: new Date().toISOString() } });
    const left = contacts?.filter(contact => contact.id !== leaving.id) ?? [];
    setLeaving(null);
    setContacts(left);
    onCount(client.id, left.length);
    setBack("add");
    told("success", leaving.full_name, `${givenName(leaving.full_name)} ya no tiene acceso`, "Lo que respondió se conserva.");
  }

  const written = contacts?.find(contact => contact.id === form);
  const saved = (person: Contact) => {
    if (written) {
      setContacts(old => old?.map(item => item.id === person.id ? { ...item, ...person, email_bounced: item.email_bounced, reminders_off: item.reminders_off } : item) ?? null);
      write(null, person.id);
      return told("success", person.full_name, "Cambios guardados");
    }
    const all = [...(contacts ?? []), person];
    setContacts(all);
    onCount(client.id, all.length);
    write(null, "add");
    told("success", person.full_name, `Agregaste a ${givenName(person.full_name)}`, "Ya puedes elegir a esta persona al enviar candidatos.");
  };

  return <Sheet open={open} onOpenChange={next => { if (!next) guard(onClose); }} onOpenChangeComplete={next => { if (!next) onClosed(); }}>
    <SheetContent side="right" showCloseButton={false} initialFocus={adding ? false : title} finalFocus={finalFocus}
      className="gap-0 bg-card max-sm:[--sheet-inset:0px] max-sm:data-[side=right]:rounded-none max-sm:data-[side=right]:border-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]">
      <div ref={root} className="flex min-h-0 flex-1 flex-col">
        <SheetHeader className="flex-row items-center gap-3.5 border-b py-4 pr-4">
          <Avatar aria-hidden="true" size="lg" className="shrink-0"><AvatarFallback className={accentAvatar}>{initials(client.name)}</AvatarFallback></Avatar>
          <div className="min-w-0 flex-1"><SheetTitle ref={title} tabIndex={-1} className="text-lg leading-snug font-semibold tracking-tight break-words outline-none"><Arriving id={`client:${client.id}`}>{client.name}</Arriving></SheetTitle><SheetDescription>{KIND[client.kind]}</SheetDescription></div>
          <SheetClose render={<Button type="button" variant="ghost" size="icon" className="min-h-10 min-w-10 self-start" aria-label="Cerrar" />}><X aria-hidden="true" /></SheetClose>
        </SheetHeader>
        {form !== null && (written || form === NEW)
          ? <ContactPanel key={form} client={client} contact={written} title={written ? "Editar datos" : "Agregar persona"} description="Le llega un correo cada vez que envías candidatos."
              onDirty={setDirty} onCancel={() => guard(() => write(null, written?.id ?? "add"))} onSaved={saved}
              onGone={() => { write(null, "add"); void load(); told("info", written?.full_name ?? "", `${givenName(written?.full_name ?? "")} ya no está en la lista`, "Alguien de tu equipo quitó a esta persona."); }} />
          : <>
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-6 py-5">
                {!contacts ? failed
                  ? <SectionEmpty className="my-auto" icon={CircleAlert} tone="info" title="No pudimos cargar a las personas" description="Revisa tu conexión y vuelve a intentarlo." primaryAction={{ label: "Reintentar", onClick: () => void load() }} />
                  : <div aria-busy="true" className="flex flex-col gap-7"><span role="status" className="sr-only">Cargando a las personas de {client.name}</span>{[0, 1].map(row => <div key={row} aria-hidden="true" className="flex items-center gap-3"><Skeleton className="size-10 rounded-full" /><div className="flex flex-col gap-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-48" /></div></div>)}</div>
                  : contacts.length === 0
                    ? <SectionEmpty className="my-auto" icon={UserRoundPlus} tone="info" title="¿Quién revisa a los candidatos?" description="Agrega a la persona que decide. Le llega un correo con los candidatos y responde desde ahí, sin crear una cuenta." />
                    : <ul aria-label={`Personas de ${client.name}`} className="divide-y divide-border">{contacts.map(contact => <li key={contact.id} className="py-4 first:pt-0 last:pb-0"><Person contact={contact} onEdit={() => write(contact.id)} onRemove={() => setLeaving(contact)} /></li>)}</ul>}
                <section aria-labelledby="client-template" className="mt-7 flex flex-col gap-3 border-t border-border pt-6"><h3 id="client-template" className="text-[15px] font-semibold">Cómo trabajan con {client.kind === "client" ? "este cliente" : "esta área"}</h3><ClientTemplate client={client} /></section>
              </div>
              {contacts && <SheetActions><Button type="button" data-return="add" className="h-10" onClick={() => write(NEW)}><Plus aria-hidden="true" data-icon="inline-start" />Agregar persona</Button></SheetActions>}
            </>}
      </div>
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
