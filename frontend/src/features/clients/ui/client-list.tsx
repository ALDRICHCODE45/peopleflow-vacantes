"use client";

import type { ReactNode } from "react";
import { cn } from "cn";
import { Building2, ChevronRight, Plus, Search, SearchX } from "lucide-react";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { initials } from "@/features/client-portal/model";
import { accentAvatar, accentTab, accentTabCount } from "@/lib/accent";
import { KIND, plain, type Client, type ClientKind } from "../model";

export type Shown = "all" | ClientKind;
const number = new Intl.NumberFormat("es-MX");
const TABS: readonly (readonly [Shown, ReactNode])[] = [["all", "Todos"], ["client", "Clientes"], ["internal_area", <span key="area">Áreas<span className="max-sm:sr-only"> internas</span></span>]];
const COLUMNS = "md:grid-cols-[minmax(0,1.4fr)_9rem_minmax(0,1fr)_11rem]";
const people = (count: number) => count === 0 ? "Nadie recibe candidatos todavía" : count === 1 ? "1 persona revisa" : `${count} personas revisan`;

export function ClientList({ clients, shown, onShown, query, onQuery, onOpen, onCreate }: {
  clients: Client[]; shown: Shown; onShown: (shown: Shown) => void; query: string; onQuery: (query: string) => void;
  onOpen: (client: Client, adding: boolean) => void; onCreate: (kind: ClientKind) => void;
}) {
  const kept = clients.filter(client => shown === "all" || client.kind === shown);
  const found = kept.filter(client => plain(client.name).includes(plain(query)));
  return <Card role="region" aria-label="Lista de clientes y áreas" className="min-w-0 gap-0 py-0">
    <div className="border-b border-border px-5 py-4">
      <Tabs value={shown} onValueChange={next => onShown(next as Shown)} className="w-full min-w-0 px-1 pb-2 sm:w-fit">
        <TabsList variant="line" aria-label="Tipo de cliente" className="h-auto! w-full sm:w-fit">
          {TABS.map(([value, label]) => <TabsTrigger key={value} value={value} className={cn("min-h-10 gap-1.5", accentTab)}>
            {label}<Badge variant="secondary" className={cn("tabular-nums", accentTabCount)}>{number.format(value === "all" ? clients.length : clients.filter(client => client.kind === value).length)}</Badge></TabsTrigger>)}
        </TabsList>
      </Tabs>
    </div>
    <div className="p-5">
      <Field className="w-full lg:max-w-sm"><FieldLabel htmlFor="clients-search" className="sr-only">Buscar cliente o área</FieldLabel>
        <InputGroup className="min-h-10"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput id="clients-search" type="search" autoComplete="off" value={query} onChange={event => onQuery(event.target.value)} placeholder="Buscar por nombre…" /></InputGroup></Field>
      <span role="status" className="sr-only">{query.trim() ? `${found.length} de ${kept.length}` : ""}</span>
    </div>
    {found.length > 0 ? <>
      <div aria-hidden="true" className={cn("hidden gap-4 border-t border-border bg-muted/50 px-5 py-2.5 text-[13px] font-medium text-muted-foreground md:grid", COLUMNS)}><span>Nombre</span><span>Tipo</span><span>Quién revisa</span></div>
      <ul className="divide-y divide-border border-t border-border">{found.map(client => <Row key={client.id} client={client} onOpen={onOpen} />)}</ul>
    </> : <div className="border-t border-border px-5">{query.trim()
      ? <SectionEmpty icon={SearchX} tone="empty" title="Sin resultados" description={`Nadie se llama como «${query.trim()}» aquí.`} primaryAction={{ label: "Limpiar búsqueda", onClick: () => onQuery("") }} />
      : shown === "internal_area"
        ? <SectionEmpty icon={Building2} tone="empty" title="No hay áreas internas" description="Agrega una si alguien de tu propia empresa te pide gente." primaryAction={{ label: "Agregar área interna", onClick: () => onCreate("internal_area") }} />
        : <SectionEmpty icon={Building2} tone="empty" title="No hay clientes" description="Por ahora solo tienes áreas de tu propia empresa." primaryAction={{ label: "Agregar cliente", onClick: () => onCreate("client") }} />}</div>}
  </Card>;
}

/** The name is the button and covers the whole row; «Agregar persona» stays above it. */
function Row({ client, onOpen }: { client: Client; onOpen: (client: Client, adding: boolean) => void }) {
  const nobody = client.active_contacts === 0;
  return <li className={cn("group/row relative grid min-h-18 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-5 py-3.5 transition-colors hover:bg-muted/40", COLUMNS)}>
    <div className="flex min-w-0 items-center gap-3">
      <Avatar aria-hidden="true" size="lg"><AvatarFallback className={accentAvatar}>{initials(client.name)}</AvatarFallback></Avatar>
      <div className="min-w-0">
        <button type="button" data-client={client.id} data-travel={`client:${client.id}`} onClick={() => onOpen(client, false)} className="block max-w-full cursor-pointer text-left text-[15px] font-semibold break-words outline-none after:absolute after:inset-0 focus-visible:after:pf-focus-outline-inset">{client.name}</button>
        <p className="mt-0.5 text-[13px] text-muted-foreground md:hidden">{KIND[client.kind]} · <span className={cn(nobody && "text-status-review")}>{people(client.active_contacts)}</span></p>
      </div>
    </div>
    <span className="hidden text-sm text-muted-foreground md:block">{KIND[client.kind]}</span>
    <span className={cn("hidden text-sm tabular-nums md:block", nobody && "text-status-review")}>{people(client.active_contacts)}</span>
    {nobody
      ? <Button type="button" variant="outline" aria-label={`Agregar persona a ${client.name}`} className="relative z-10 col-span-2 h-10 md:col-span-1 md:justify-self-end" onClick={() => onOpen(client, true)}><Plus aria-hidden="true" data-icon="inline-start" />Agregar persona</Button>
      : <ChevronRight aria-hidden="true" className="size-4 justify-self-end text-muted-foreground transition-transform group-hover/row:translate-x-0.5 motion-reduce:transform-none" />}
  </li>;
}
