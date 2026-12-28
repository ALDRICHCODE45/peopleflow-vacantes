"use client";

import { useState } from "react";
import { Plus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceList } from "@/components/ui/choice-list";
import { Skeleton } from "@/components/ui/skeleton";
import { StateCard } from "@/components/feedback/state-card";
import type { Contact } from "@/features/clients/model";
import { ContactForm } from "@/features/clients/ui/contact-form";

/** Who receives the candidates. The first time there is nobody, so the form to add them is already open. */
export function ContactsField({ client, contacts, failed, chosen, error, onChoose, onAdded, onRetry, onWriting }: {
  client: { id: string; name: string }; contacts: Contact[] | null; failed: boolean; chosen: string[]; error?: string; onChoose: (ids: string[]) => void; onAdded: (contact: Contact) => void; onRetry: () => void; /** Whether somebody is written and not saved yet. */ onWriting: (writing: boolean) => void;
}) {
  const [adding, setAdding] = useState(false);
  if (failed) return <StateCard icon={UsersRound} tone="error" title="No pudimos cargar los contactos" description="No se perdió nada de lo que escribiste." primaryAction={{ label: "Reintentar", onClick: onRetry }} />;
  if (!contacts) return <div aria-busy="true"><span role="status" className="sr-only">Cargando contactos</span><Skeleton aria-hidden="true" className="h-14 rounded-2xl" /></div>;
  const open = adding || contacts.length === 0;
  return <div className="flex flex-col gap-2.5">
    {contacts.length > 0 && <ChoiceList multiple selectAll={false} legend="Contactos" hideLegend value={chosen} onValueChange={onChoose} error={error}
      options={contacts.map(contact => ({ value: contact.id, title: contact.full_name, description: contact.can_decide ? contact.email : `${contact.email} · Solo puede ver y preguntar` }))} />}
    {open
      ? <ContactForm onDirty={onWriting} client={client} intro={contacts.length === 0} error={contacts.length === 0 ? error : undefined} onCancel={contacts.length === 0 ? undefined : () => setAdding(false)} onSaved={contact => { setAdding(false); onAdded(contact); }} />
      : <Button type="button" variant="ghost" className="min-h-10 self-start text-primary-text" onClick={() => setAdding(true)}><Plus aria-hidden="true" data-icon="inline-start" />Agregar a alguien de {client.name}</Button>}
  </div>;
}
