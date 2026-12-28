"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { cn } from "cn";
import { ActionStatus } from "@/components/feedback/action-status";
import { SheetActions } from "@/components/feedback/sheet-actions";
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

type Person = { client: { id: string; name: string }; contact?: Contact; onSaved: (contact: Contact) => void; onGone?: () => void };

/** One person of a client: new, or `contact` to correct them. */
function useContactForm({ client, contact, onSaved, onGone }: Person) {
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

  async function save() {
    if (busy) return;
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

  const text = (part: "name" | "email" | "phone", label: string, value: string, set: (value: string) => void, props: ComponentProps<typeof Input>, className?: string) =>
    <Field data-invalid={Boolean(wrong[part])}><FieldLabel htmlFor={`${id}-${part}`}>{label}</FieldLabel>
      <Input id={`${id}-${part}`} autoComplete="off" value={value} aria-invalid={Boolean(wrong[part])} onChange={event => { set(event.target.value); setWrong({}); }} {...props} className={cn("h-10", className)} />
      {wrong[part] && <FieldError>{wrong[part]}</FieldError>}</Field>;

  return {
    save, busy, wrong: wrong.all, nameField,
    dirty: name !== (contact?.full_name ?? "") || email !== "" || phone !== (contact?.phone ?? "") || decides !== (contact?.can_decide ?? true),
    label: busy ? "Guardando" : contact ? "Guardar" : "Agregar",
    onKeyDown: (event: KeyboardEvent) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); void save(); } },
    fields: (withPhone: boolean, className?: string) => <>
      {text("name", "Nombre", name, setName, { ref: nameField, maxLength: 120, enterKeyHint: "done" }, className)}
      {contact
        ? <Field><FieldLabel htmlFor={`${id}-email`}>Correo</FieldLabel><Input id={`${id}-email`} className="h-10 bg-transparent text-muted-foreground" value={contact.email} readOnly aria-describedby={`${id}-fixed`} /><FieldDescription id={`${id}-fixed`}>Para cambiarlo, quita a esta persona y agrégala con el nuevo</FieldDescription></Field>
        : text("email", "Correo", email, setEmail, { ref: emailField, type: "email", inputMode: "email", maxLength: 254, enterKeyHint: "done" }, className)}
      {withPhone && text("phone", "Teléfono (opcional)", phone, setPhone, { ref: phoneField, type: "tel", inputMode: "tel", maxLength: 30, enterKeyHint: "done" }, className)}
    </>,
    decides: <Field orientation="horizontal" className="items-center"><div className="flex min-w-0 flex-1 flex-col"><FieldLabel htmlFor={`${id}-decides`}>Puede responder</FieldLabel><FieldDescription>Si lo apagas, solo puede ver y preguntar</FieldDescription></div><Switch id={`${id}-decides`} checked={decides} onCheckedChange={setDecides} /></Field>,
  };
}

const groupLabel = (contact?: Contact) => contact ? `Editar a ${contact.full_name}` : "Nuevo contacto";

/** Inside another dialog: a box with its own buttons. Not a <form>, because there Enter must only add the person. */
export function ContactForm({ intro, autoFocus, error, onCancel, onDirty, ...person }: Person & {
  /** Says what the person is for, when there is nobody yet. */
  intro?: boolean; autoFocus?: boolean; error?: string; onCancel?: () => void;
  /** Whether there is somebody written and not saved. Must not change between renders. */
  onDirty?: (dirty: boolean) => void;
}) {
  const form = useContactForm(person);
  const { nameField, dirty } = form;
  useEffect(() => { onDirty?.(dirty); return () => onDirty?.(false); }, [dirty, onDirty]);
  useEffect(() => { if (autoFocus) nameField.current?.focus(); }, [autoFocus, nameField]);
  const problem = form.wrong ?? error;
  return <div role="group" aria-label={groupLabel(person.contact)} className="flex flex-col gap-4 rounded-2xl bg-muted p-4" onKeyDown={form.onKeyDown}>
    {intro && <p className="text-sm text-pretty">¿Quién revisa a los candidatos en {person.client.name}? Lo guardamos para la próxima vez.</p>}
    <div className="grid gap-4 sm:grid-cols-2">{form.fields(false, "bg-card")}</div>
    {form.decides}
    {problem && <FieldError>{problem}</FieldError>}
    <div className="flex justify-end gap-2">{onCancel && <Button type="button" variant="ghost" className="h-10" disabled={form.busy} onClick={onCancel}>Cancelar</Button>}
      <Button type="button" className="h-10" disabled={form.busy} aria-busy={form.busy} onClick={() => void form.save()}>{form.busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{form.label}</Button></div>
  </div>;
}

/** The whole body of a side panel, with its actions at the foot. */
export function ContactPanel({ title, description, onCancel, onDirty, ...person }: Person & {
  title: string; description: string; onCancel: () => void;
  /** Whether there is something written that closing would lose. */
  onDirty: (dirty: boolean) => void;
}) {
  const form = useContactForm(person);
  const { nameField, dirty } = form;
  useEffect(() => { nameField.current?.focus(); }, [nameField]);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  return <>
    <div role="group" aria-label={groupLabel(person.contact)} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 py-5" onKeyDown={form.onKeyDown}>
      <div><h3 className="text-[15px] font-semibold">{title}</h3><p className="mt-0.5 text-sm text-pretty text-muted-foreground">{description}</p></div>
      {form.fields(true)}
      {form.decides}
    </div>
    <SheetActions status={form.wrong && <ActionStatus id="client-contact-status" tone="error" text={form.wrong} />}>
      <Button type="button" variant="outline" className="h-10" disabled={form.busy} onClick={onCancel}>Cancelar</Button>
      <Button type="button" className="h-10" disabled={form.busy} aria-busy={form.busy} onClick={() => void form.save()}>{form.busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{form.label}</Button>
    </SheetActions>
  </>;
}
