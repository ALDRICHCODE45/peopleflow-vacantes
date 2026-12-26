"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { createContactAction, editContactAction } from "../actions";
import type { Contact } from "../model";
import { reach } from "../reach";

const ERRORS = {
  contact_email_duplicate: "Ese correo ya está en la lista", email: "Escribe un correo válido", full_name: "Escribe su nombre", phone: "Escribe un teléfono de hasta 30 caracteres",
} as const;
type Wrong = { name?: string; email?: string; phone?: string; all?: string };

/**
 * One person of a client: new, or `contact` to correct them. Not a <form>: it also lives inside the dialog of the send,
 * where Enter must only add the person.
 */
export function ContactForm({ client, contact, intro, withPhone, roomy, autoFocus, error, onDirty, onCancel, onSaved, onGone }: {
  client: { id: string; name: string }; contact?: Contact;
  /** Says what the person is for, when there is nobody yet. */
  intro?: boolean; withPhone?: boolean;
  /** On a surface of its own: no box around it, one field per line. */
  roomy?: boolean; autoFocus?: boolean; error?: string;
  /** Whether there is something written that closing would lose. */
  onDirty?: (dirty: boolean) => void;
  onCancel?: () => void; onSaved: (contact: Contact) => void;
  /** Somebody else removed them meanwhile. */
  onGone?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(contact?.full_name ?? "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState(contact?.phone ?? "");
  const [decides, setDecides] = useState(contact?.can_decide ?? true);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<Wrong>({});
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const phoneField = useRef<HTMLInputElement>(null);
  const dirty = name !== (contact?.full_name ?? "") || email !== "" || phone !== (contact?.phone ?? "") || decides !== (contact?.can_decide ?? true);
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  useEffect(() => { if (autoFocus) nameField.current?.focus(); }, [autoFocus]);

  async function save() {
    const next: Wrong = { name: name.trim() ? undefined : ERRORS.full_name, email: contact || /^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : ERRORS.email };
    setWrong(next);
    if (next.name) return nameField.current?.focus();
    if (next.email) return emailField.current?.focus();
    setBusy(true);
    const body = { full_name: name.trim(), phone: phone.trim() || null, can_decide: decides };
    const result = await reach(contact ? editContactAction(client.id, contact.id, body) : createContactAction(client.id, { ...body, email: email.trim() }));
    setBusy(false);
    if (result.ok) return onSaved(result.data);
    const field = result.fields?.[0]?.field;
    if (contact && onGone && (result.code === "not_found" || result.code === "contact_disabled")) return onGone();
    if (result.code === "contact_email_duplicate" || field === "email") { setWrong({ email: result.code === "contact_email_duplicate" ? ERRORS.contact_email_duplicate : ERRORS.email }); return emailField.current?.focus(); }
    if (field === "full_name") { setWrong({ name: ERRORS.full_name }); return nameField.current?.focus(); }
    if (field === "phone") { setWrong({ phone: ERRORS.phone }); return phoneField.current?.focus(); }
    setWrong({ all: result.code === "uncertain" ? "No pudimos confirmar que se guardó. Revisa tu conexión y vuelve a intentar." : "No se guardó. Vuelve a intentar." });
  }

  const text = (part: "name" | "email" | "phone", label: string, value: string, set: (value: string) => void, props: ComponentProps<typeof Input>) =>
    <Field data-invalid={Boolean(wrong[part])}><FieldLabel htmlFor={`${id}-${part}`}>{label}</FieldLabel>
      <Input id={`${id}-${part}`} className={cn("h-10", !roomy && "bg-card")} autoComplete="off" value={value} aria-invalid={Boolean(wrong[part])} onChange={event => { set(event.target.value); setWrong({}); }} {...props} />
      {wrong[part] && <FieldError>{wrong[part]}</FieldError>}</Field>;

  return <div role="group" aria-label={contact ? `Editar a ${contact.full_name}` : "Nuevo contacto"} className={cn("flex flex-col gap-4", !roomy && "rounded-2xl bg-muted p-4")}
    onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); if (!busy) void save(); } }}>
    {intro && <p className="text-sm text-pretty">¿Quién revisa a los candidatos en {client.name}? Lo guardamos para la próxima vez.</p>}
    <div className={cn("grid gap-4", !roomy && "sm:grid-cols-2")}>
      {text("name", "Nombre", name, setName, { ref: nameField, maxLength: 120 })}
      {contact
        ? <Field><FieldLabel htmlFor={`${id}-email`}>Correo</FieldLabel><Input id={`${id}-email`} className="h-10 bg-transparent text-muted-foreground" value={contact.email} readOnly aria-describedby={`${id}-fixed`} /><FieldDescription id={`${id}-fixed`}>Para cambiarlo, quita a esta persona y agrégala con el nuevo</FieldDescription></Field>
        : text("email", "Correo", email, setEmail, { ref: emailField, type: "email", inputMode: "email", maxLength: 254 })}
      {withPhone && text("phone", "Teléfono (opcional)", phone, setPhone, { ref: phoneField, type: "tel", inputMode: "tel", maxLength: 30 })}
    </div>
    <Field orientation="horizontal" className="items-center"><div className="flex min-w-0 flex-1 flex-col"><FieldLabel htmlFor={`${id}-decides`}>Puede responder</FieldLabel><FieldDescription>Si lo apagas, solo puede ver y preguntar</FieldDescription></div><Switch id={`${id}-decides`} checked={decides} onCheckedChange={setDecides} /></Field>
    {(wrong.all ?? (error && !name && !email ? error : undefined)) && <FieldError>{wrong.all ?? error}</FieldError>}
    <div className="flex justify-end gap-2">{onCancel && <Button type="button" variant="ghost" className="h-10" disabled={busy} onClick={onCancel}>Cancelar</Button>}
      <Button type="button" className="h-10" disabled={busy} aria-busy={busy} onClick={() => void save()}>{busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{busy ? "Guardando" : contact ? "Guardar" : "Agregar"}</Button></div>
  </div>;
}
