"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { BellOff, Building2, CircleAlert, Ellipsis, LogIn, MailWarning, Plus, SearchX, UserMinus } from "lucide-react";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { StateCard } from "@/components/feedback/state-card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { givenName, initials } from "@/features/client-portal/model";
import { loadClientsAction, loadContactsAction, removeContactAction } from "../actions";
import type { Client, Contact, Failure } from "../model";
import { ContactForm } from "./contact-form";
import { reach } from "../reach";

/** From this many on, looking for one by eye is slower than typing it. */
const SEARCHABLE = 8;
const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/gu, "").toLowerCase().trim();
const people = (count: number) => count === 0 ? "Nadie todavía" : count === 1 ? "1 persona" : `${count} personas`;

const FAILURES: Readonly<Record<string, { title: string; description: string }>> = {
  unauthenticated: { title: "Tu sesión expiró", description: "Inicia sesión para ver a tus clientes." },
  forbidden: { title: "No tienes acceso a los clientes", description: "Solo quienes reclutan en la empresa pueden ver a sus contactos." },
};

/** Everyone the company recruits for, and the persons there who look at the candidates. */
export function ClientsPage() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [query, setQuery] = useState("");
  const load = useCallback(async () => {
    setFailure(null);
    const result = await reach(loadClientsAction());
    if (result.ok) setClients(result.data); else setFailure(result);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const count = useCallback((id: string, active: number) => setClients(old => old?.map(client => client.id === id && client.active_contacts !== active ? { ...client, active_contacts: active } : client) ?? null), []);

  if (failure) {
    const { title, description } = FAILURES[failure.code] ?? { title: "No pudimos cargar a tus clientes", description: "Revisa tu conexión y vuelve a intentarlo." };
    return <StateCard icon={failure.code === "unauthenticated" ? LogIn : CircleAlert} tone={failure.code === "forbidden" ? "forbidden" : "error"} title={title} description={description}
      primaryAction={failure.code === "unauthenticated" ? { label: "Iniciar sesión", href: "/empresa/login" } : { label: "Reintentar", onClick: () => { setClients(null); void load(); } }} />;
  }
  if (!clients) return <Loading />;
  if (clients.length === 0) return <StateCard icon={Building2} tone="empty" title="Todavía no hay clientes" description="Un cliente aparece aquí cuando creas una vacante y dices quién la pidió." primaryAction={{ label: "Crear una vacante", href: "/empresa/vacantes/borradores/nuevo" }} />;

  const found = clients.filter(client => normalize(client.name).includes(normalize(query)));
  const groups = ([["client", "Clientes"], ["internal_area", "Áreas internas"]] as const).map(([kind, title]) => ({ title, items: found.filter(client => client.kind === kind) })).filter(group => group.items.length > 0);
  const both = new Set(clients.map(client => client.kind)).size > 1;
  return <div className="flex flex-col gap-5">
    {clients.length >= SEARCHABLE && <Field className="lg:w-72"><FieldLabel htmlFor="clients-search">Buscar cliente</FieldLabel>
      <Input id="clients-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por nombre…" className="h-10" />
      <span role="status" className="sr-only">{query.trim() ? `${found.length} de ${clients.length}` : ""}</span></Field>}
    {found.length === 0 && <StateCard icon={SearchX} tone="empty" title="Sin resultados" description={`Ningún cliente se llama como “${query.trim()}”.`} primaryAction={{ label: "Limpiar búsqueda", onClick: () => setQuery("") }} />}
    {groups.map(group => <section key={group.title} aria-label={group.title} className="flex flex-col gap-2">
      {both && <h2 className="text-sm font-semibold text-muted-foreground">{group.title}</h2>}
      <Accordion multiple defaultValue={clients.length === 1 ? [clients[0].id] : []} className="bg-card">
        {group.items.map(client => <AccordionItem key={client.id} value={client.id} className="data-open:bg-transparent">
          <AccordionTrigger className="min-h-16 items-center gap-3 px-4 py-3 hover:no-underline hover:bg-muted/50 focus-visible:pf-focus-outline-inset sm:px-5">
            <Avatar aria-hidden="true" size="lg"><AvatarFallback>{initials(client.name)}</AvatarFallback></Avatar>
            <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold break-words">{client.name}</span>
              <span className="block text-[13px] font-normal text-muted-foreground tabular-nums">{people(client.active_contacts)}</span></span>
          </AccordionTrigger>
          <AccordionContent className="sm:px-1"><Contacts client={client} onCount={count} /></AccordionContent>
        </AccordionItem>)}
      </Accordion>
    </section>)}
  </div>;
}

function Loading() {
  return <div aria-busy="true"><span role="status" className="sr-only">Cargando clientes</span>
    <ul aria-hidden="true" className="divide-y divide-border rounded-2xl border bg-card">{[0, 1, 2].map(row => <li key={row} className="flex min-h-16 items-center gap-3 px-4 py-3 sm:px-5"><Skeleton className="size-10 rounded-full" /><span className="flex flex-col gap-2"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-20" /></span></li>)}</ul></div>;
}

/** Where the keyboard goes once a form or a dialog has closed. */
type Return = { to: string } | null;

function Contacts({ client, onCount }: { client: Client; onCount: (id: string, active: number) => void }) {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<Contact | null>(null);
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState<Return>(null);
  const root = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    setFailed(false);
    const result = await reach(loadContactsAction(client.id));
    if (result.ok) { setContacts(result.data); onCount(client.id, result.data.length); } else setFailed(true);
  }, [client.id, onCount]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!back) return;
    root.current?.querySelector<HTMLElement>(`[data-return="${CSS.escape(back.to)}"]`)?.focus();
    setBack(null);
  }, [back]);
  const target = useMemo(() => ({ id: client.id, name: client.name }), [client.id, client.name]);

  if (failed && !contacts) return <StateCard icon={CircleAlert} tone="error" title="No pudimos cargar a las personas" description="Revisa tu conexión y vuelve a intentarlo." primaryAction={{ label: "Reintentar", onClick: () => void load() }} />;
  if (!contacts) return <div aria-busy="true" className="py-2"><span role="status" className="sr-only">Cargando a las personas de {client.name}</span><Skeleton aria-hidden="true" className="h-14 rounded-xl" /></div>;

  async function remove() {
    if (!leaving) return;
    setBusy(true);
    const result = await reach(removeContactAction(client.id, leaving.id));
    setBusy(false);
    if (!result.ok) return notifyActionResult({ key: "client-contact", type: "error", title: `No pudimos quitar a ${givenName(leaving.full_name)}`, description: "Vuelve a intentarlo. Mientras tanto sigue teniendo acceso.", reference: { ...result.reference, at: new Date().toISOString() } });
    setLeaving(null);
    setContacts(old => old?.filter(contact => contact.id !== leaving.id) ?? null);
    setBack({ to: "add" });
    notifyActionResult({ key: "client-contact", type: "success", title: `${givenName(leaving.full_name)} ya no tiene acceso`, description: "Lo que respondió se conserva." });
    void load();
  }
  const nobody = contacts.length === 0;
  return <div ref={root} className="flex flex-col gap-3">
    {contacts.length > 0 && <ul aria-label={`Personas de ${client.name}`} className="divide-y divide-border border-y">{contacts.map(contact => <li key={contact.id} className="py-3">
      {editing === contact.id
        ? <ContactForm client={target} contact={contact} withPhone autoFocus onCancel={() => { setEditing(null); setBack({ to: contact.id }); }}
            onSaved={saved => { setEditing(null); setContacts(old => old?.map(item => item.id === saved.id ? { ...item, ...saved } : item) ?? null); setBack({ to: contact.id }); notifyActionResult({ key: "client-contact", type: "success", title: "Cambios guardados" }); }}
            onGone={() => { setEditing(null); setBack({ to: "add" }); void load(); notifyActionResult({ key: "client-contact", type: "info", title: `${givenName(contact.full_name)} ya no está en la lista`, description: "Alguien de tu equipo quitó a esta persona." }); }} />
        : <Person contact={contact} onEdit={() => { setAdding(false); setEditing(contact.id); }} onRemove={() => setLeaving(contact)} />}
    </li>)}</ul>}
    {adding || nobody
      ? <ContactForm key={contacts.length} client={target} intro={nobody} withPhone autoFocus={adding} onCancel={nobody ? undefined : () => { setAdding(false); setBack({ to: "add" }); }}
          onSaved={saved => { setAdding(false); setContacts(old => [...(old ?? []), saved]); onCount(client.id, contacts.length + 1); setBack({ to: "add" }); notifyActionResult({ key: "client-contact", type: "success", title: `Agregaste a ${givenName(saved.full_name)}`, description: "Ya puedes elegir a esta persona al enviar candidatos." }); }} />
      : <Button type="button" variant="outline" data-return="add" className="min-h-10 self-start" onClick={() => { setEditing(null); setAdding(true); }}><Plus aria-hidden="true" data-icon="inline-start" />Agregar persona</Button>}
    <ConfirmActionDialog open={leaving !== null} onOpenChange={open => { if (!open && !busy) { setBack(leaving ? { to: leaving.id } : null); setLeaving(null); } }} icon={UserMinus} tone="destructive" pending={busy}
      title={`¿Quitar a ${leaving ? givenName(leaving.full_name) : "esta persona"}?`} description="Deja de poder entrar en este momento, también con los enlaces que ya tiene. Lo que respondió se conserva." confirmLabel="Quitar" pendingLabel="Quitando…" onConfirm={() => void remove()} />
  </div>;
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
