"use client";

import { useId, useRef, useState } from "react";
import { Plus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceList } from "@/components/ui/choice-list";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { StateCard } from "@/components/feedback/state-card";
import { createContactAction } from "../actions";
import type { Contact } from "../model";

/** Who receives the candidates. The first time there is nobody, so the form to add them is already open. */
export function ContactsField({ client, contacts, failed, chosen, error, onChoose, onAdded, onRetry }: {
  client: { id: string; name: string }; contacts: Contact[] | null; failed: boolean; chosen: string[]; error?: string; onChoose: (ids: string[]) => void; onAdded: (contact: Contact) => void; onRetry: () => void;
}) {
  const [adding, setAdding] = useState(false);
  if (failed) return <StateCard icon={UsersRound} tone="error" title="No pudimos cargar los contactos" description="No se perdió nada de lo que escribiste." primaryAction={{ label: "Reintentar", onClick: onRetry }} />;
  if (!contacts) return <div aria-busy="true"><span role="status" className="sr-only">Cargando contactos</span><Skeleton aria-hidden="true" className="h-14 rounded-2xl" /></div>;
  const open = adding || contacts.length === 0;
  return <div className="flex flex-col gap-2.5">
    {contacts.length > 0 && <ChoiceList multiple selectAll={false} legend="Contactos" hideLegend value={chosen} onValueChange={onChoose} error={error}
      options={contacts.map(contact => ({ value: contact.id, title: contact.full_name, description: contact.can_decide ? contact.email : `${contact.email} · Solo puede ver y preguntar` }))} />}
    {open
      ? <NewContact client={client} first={contacts.length === 0} error={contacts.length === 0 ? error : undefined} onCancel={() => setAdding(false)} onAdded={contact => { setAdding(false); onAdded(contact); }} />
      : <Button type="button" variant="ghost" className="min-h-10 self-start text-primary-text" onClick={() => setAdding(true)}><Plus aria-hidden="true" data-icon="inline-start" />Agregar a alguien de {client.name}</Button>}
  </div>;
}

const ERRORS: Readonly<Record<string, string>> = {
  contact_email_duplicate: "Ese correo ya está en la lista", email: "Escribe un correo válido", full_name: "Escribe su nombre",
};

function NewContact({ client, first, error, onCancel, onAdded }: { client: { id: string; name: string }; first: boolean; error?: string; onCancel: () => void; onAdded: (contact: Contact) => void }) {
  const id = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [decides, setDecides] = useState(true);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<{ name?: string; email?: string; all?: string }>({});
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);

  async function save() {
    const next = { name: name.trim() ? undefined : ERRORS.full_name, email: /^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : ERRORS.email };
    setWrong(next);
    if (next.name) return nameField.current?.focus();
    if (next.email) return emailField.current?.focus();
    setBusy(true);
    const result = await createContactAction(client.id, { full_name: name.trim(), email: email.trim(), can_decide: decides });
    setBusy(false);
    if (result.ok) return onAdded(result.data);
    const field = result.fields?.[0]?.field;
    if (result.code === "contact_email_duplicate" || field === "email") { setWrong({ email: ERRORS[result.code] ?? ERRORS.email }); return emailField.current?.focus(); }
    if (field === "full_name") { setWrong({ name: ERRORS.full_name }); return nameField.current?.focus(); }
    setWrong({ all: "No se guardó. Vuelve a intentar." });
  }

  // Not a <form>: it lives inside the dialog of the send, and Enter here must only add the person.
  return <div role="group" aria-label="Nuevo contacto" className="flex flex-col gap-4 rounded-2xl bg-muted p-4" onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); if (!busy) void save(); } }}>
    {first && <p className="text-sm text-pretty">¿Quién revisa a los candidatos en {client.name}? Lo guardamos para la próxima vez.</p>}
    <div className="grid gap-4 sm:grid-cols-2">
      <Field data-invalid={Boolean(wrong.name)}><FieldLabel htmlFor={`${id}-name`}>Nombre</FieldLabel><Input ref={nameField} id={`${id}-name`} className="h-10 bg-card" autoComplete="off" maxLength={120} value={name} aria-invalid={Boolean(wrong.name)} onChange={event => { setName(event.target.value); setWrong({}); }} />{wrong.name && <FieldError>{wrong.name}</FieldError>}</Field>
      <Field data-invalid={Boolean(wrong.email)}><FieldLabel htmlFor={`${id}-email`}>Correo</FieldLabel><Input ref={emailField} id={`${id}-email`} type="email" inputMode="email" autoComplete="off" className="h-10 bg-card" maxLength={254} value={email} aria-invalid={Boolean(wrong.email)} onChange={event => { setEmail(event.target.value); setWrong({}); }} />{wrong.email && <FieldError>{wrong.email}</FieldError>}</Field>
    </div>
    <Field orientation="horizontal" className="items-center"><div className="flex min-w-0 flex-1 flex-col"><FieldLabel htmlFor={`${id}-decides`}>Puede responder</FieldLabel><FieldDescription>Si lo apagas, solo puede ver y preguntar</FieldDescription></div><Switch id={`${id}-decides`} checked={decides} onCheckedChange={setDecides} /></Field>
    {(wrong.all ?? (error && !name && !email ? error : undefined)) && <FieldError>{wrong.all ?? error}</FieldError>}
    <div className="flex justify-end gap-2">{!first && <Button type="button" variant="ghost" className="h-10" disabled={busy} onClick={onCancel}>Cancelar</Button>}
      <Button type="button" className="h-10" disabled={busy} aria-busy={busy} onClick={() => void save()}>{busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{busy ? "Guardando" : "Agregar"}</Button></div>
  </div>;
}
