"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addClientAction } from "../actions";
import { KIND, type Client, type ClientKind } from "../model";
import { reach } from "../reach";

const HELP: Record<ClientKind, string> = { client: "Otra empresa que te pide gente.", internal_area: "Un área de tu propia empresa, como Operaciones." };
const UNCERTAIN = "No pudimos confirmar que se guardó. Revisa tu conexión y vuelve a intentar.";
const COMPANY = "Tu empresa no puede agregar clientes por ahora. Revisa su estado en Configuración.";
/** What went wrong with the name, or with everything else. */
const NAME: Readonly<Record<string, (kind: ClientKind) => string>> = {
  already_exists: kind => kind === "client" ? "Ya tienes un cliente con ese nombre" : "Ya tienes un área con ese nombre",
  invalid_name: () => "Escribe un nombre de hasta 160 caracteres",
};
const OTHER: Readonly<Record<string, string>> = {
  unauthenticated: "Tu sesión expiró. Inicia sesión en otra pestaña y vuelve a intentar.", forbidden: COMPANY, company_inactive: COMPANY, company_not_active: COMPANY,
  server_error: "No se guardó. Vuelve a intentar.",
};

export function AddClientDialog({ open, kind: initial, onOpenChange, onCreated, finalFocus }: {
  open: boolean; kind: ClientKind; onOpenChange: (open: boolean) => void; onCreated: (client: Client) => void; finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"];
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ClientKind>(initial);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<{ name?: string; all?: string }>({});
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setName(""); setKind(initial); setWrong({}); } }, [open, initial]);

  async function save() {
    if (!name.trim()) { setWrong({ name: "Escribe su nombre" }); return field.current?.focus(); }
    setBusy(true);
    setWrong({});
    const result = await reach(addClientAction(kind, name.trim()));
    setBusy(false);
    if (result.ok) return onCreated(result.data);
    const about = NAME[result.code]?.(kind);
    if (about) { setWrong({ name: about }); return field.current?.focus(); }
    setWrong({ all: OTHER[result.code] ?? UNCERTAIN });
  }

  return <Dialog open={open} onOpenChange={next => { if (!busy) onOpenChange(next); }}>
    <DialogContent initialFocus={field} finalFocus={finalFocus}>
      <DialogHeader><DialogTitle>Agregar cliente</DialogTitle><DialogDescription>Después eliges quién revisa a los candidatos.</DialogDescription></DialogHeader>
      <form id={`${id}-form`} noValidate className="flex flex-col gap-5" onSubmit={event => { event.preventDefault(); if (!busy) void save(); }}>
        <Field data-invalid={Boolean(wrong.name)}><FieldLabel htmlFor={`${id}-name`}>Nombre</FieldLabel>
          <Input id={`${id}-name`} ref={field} className="h-10" autoComplete="off" maxLength={160} value={name} aria-invalid={Boolean(wrong.name)} aria-describedby={wrong.name ? `${id}-wrong` : undefined} onChange={event => { setName(event.target.value); setWrong({}); }} />
          {wrong.name && <FieldError id={`${id}-wrong`}>{wrong.name}</FieldError>}</Field>
        <Field><FieldLabel id={`${id}-kind`}>¿Qué es?</FieldLabel>
          <ToggleGroup variant="segmented" className="w-full" value={[kind]} aria-labelledby={`${id}-kind`} aria-describedby={`${id}-help`} onValueChange={(values: string[]) => { if (values[0]) { setKind(values[0] as ClientKind); setWrong({}); } }}>
            {(["client", "internal_area"] as const).map(value => <ToggleGroupItem key={value} value={value} className="h-10! flex-1">{KIND[value]}</ToggleGroupItem>)}
          </ToggleGroup>
          <FieldDescription id={`${id}-help`}>{HELP[kind]}</FieldDescription></Field>
        {wrong.all && <FieldError>{wrong.all}</FieldError>}
      </form>
      <DialogFooter>
        <Button type="button" variant="ghost" className="h-10" disabled={busy} onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button type="submit" form={`${id}-form`} className="h-10" disabled={busy} aria-busy={busy}>{busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{busy ? "Guardando" : "Continuar"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
