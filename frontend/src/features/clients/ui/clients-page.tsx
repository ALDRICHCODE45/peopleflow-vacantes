"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, CircleAlert, LogIn, Plus } from "lucide-react";
import { StateCard } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { loadClientsAction } from "../actions";
import { byName, type Client, type ClientKind, type Failure } from "../model";
import { reach } from "../reach";
import { AddClientDialog } from "./add-client-dialog";
import { ClientList, type Shown } from "./client-list";
import { ClientSheet, rowOf } from "./client-sheet";
import { FirstClient, Intro, Loading, Summary } from "./overview";
import { together } from "@/lib/reads/together";

const FAILURES: Readonly<Record<string, { title: string; description: string }>> = {
  unauthenticated: { title: "Tu sesión expiró", description: "Inicia sesión para ver a tus clientes." },
  forbidden: { title: "No tienes acceso a los clientes", description: "Solo quienes reclutan en la empresa pueden ver a sus contactos." },
};

/** `/empresa/clientes?cliente=<id>` opens that one. */
export const CLIENT_PARAM = "cliente";
/** Everyone the company recruits for, and the persons there who look at the candidates. */
export function ClientsPage() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [shown, setShown] = useState<Shown>("all");
  const [query, setQuery] = useState("");
  // The client stays while the sheet closes, so that its content does not vanish first.
  const [sheet, setSheet] = useState<{ client: Client; adding: boolean; open: boolean } | null>(null);
  const [creating, setCreating] = useState<{ kind: ClientKind; open: boolean }>({ kind: "client", open: false });
  const load = useCallback(async () => {
    setFailure(null);
    const result = await reach(together(loadClientsAction));
    if (!result.ok) { setFailure(result); return; }
    setClients([...result.data].sort(byName));
    // Somebody came from a report to see this one.
    const wanted = new URLSearchParams(window.location.search).get(CLIENT_PARAM), client = result.data.find(({ id }) => id === wanted);
    if (client) setSheet(old => old ?? { client, adding: false, open: true });
  }, []);
  useEffect(() => { void load(); }, [load]);
  const count = useCallback((id: string, active: number) => setClients(old => old?.map(client => client.id === id && client.active_contacts !== active ? { ...client, active_contacts: active } : client) ?? null), []);
  const create = (kind: ClientKind = "client") => setCreating({ kind, open: true });

  function created(client: Client) {
    setClients(old => [...(old ?? []), client].sort(byName));
    // Whatever was being looked for, the new one is in sight.
    setQuery("");
    setShown(old => old === client.kind ? old : "all");
    setCreating(old => ({ ...old, open: false }));
    setSheet({ client, adding: true, open: true });
  }

  function content() {
    if (failure) {
      const { title, description } = FAILURES[failure.code] ?? { title: "No pudimos cargar a tus clientes", description: "Revisa tu conexión y vuelve a intentarlo." };
      return <StateCard icon={failure.code === "unauthenticated" ? LogIn : failure.code === "forbidden" ? Building2 : CircleAlert} tone={failure.code === "forbidden" ? "forbidden" : "error"} title={title} description={description}
        primaryAction={failure.code === "unauthenticated" ? { label: "Iniciar sesión", href: "/empresa/login" } : { label: "Reintentar", onClick: () => { setClients(null); void load(); } }} />;
    }
    if (!clients) return <Loading />;
    if (clients.length === 0) return <FirstClient onAdd={() => create()} />;
    return <>
      <Summary clients={clients} />
      <ClientList clients={clients} shown={shown} onShown={setShown} query={query} onQuery={setQuery} onCreate={create}
        onOpen={(client, adding) => setSheet({ client, adding, open: true })} />
    </>;
  }

  return <>
    <Intro action={!failure && clients && clients.length > 0 && <Button type="button" className="h-10 w-full sm:w-auto" onClick={() => create()}><Plus aria-hidden="true" data-icon="inline-start" />Agregar cliente</Button>} />
    {content()}
    <AddClientDialog open={creating.open} kind={creating.kind} onOpenChange={open => setCreating(old => ({ ...old, open }))} onCreated={created}
      finalFocus={() => sheet?.open ? false : true} />
    {sheet && <ClientSheet key={sheet.client.id} client={sheet.client} open={sheet.open} adding={sheet.adding} onCount={count}
      onClose={() => setSheet(old => old && { ...old, open: false })} onClosed={() => setSheet(old => old?.open ? old : null)} finalFocus={() => rowOf(sheet.client.id)} />}
  </>;
}
