"use client";

import { useId, type ReactNode } from "react";
import { cn } from "cn";
import { Building2, Plus, UserRoundPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { accentAvatar, accentIconTile } from "@/lib/accent";
import type { Client } from "../model";

const number = new Intl.NumberFormat("es-MX");
const GRID = "grid gap-0 divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0";

/** The same opening as «Base de talento», and what the page is for. */
export function Intro({ action }: { action: ReactNode }) {
  return <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div className="flex min-w-0 flex-col gap-2">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="size-1.5 rounded-xs bg-primary" aria-hidden="true" />Para quién reclutas</p>
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">Clientes y áreas</h1>
      <p className="max-w-3xl text-sm text-pretty text-muted-foreground">Aquí guardas a quienes revisan a tus candidatos. Les llega un correo y responden sin crear una cuenta.</p>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </header>;
}

/** On a phone, three short lines: the list is what people come for. */
export function Summary({ clients }: { clients: Client[] }) {
  const id = useId();
  const waiting = clients.filter(client => client.active_contacts === 0).length;
  const metrics = [
    { key: "all", label: "Clientes y áreas", value: clients.length, helper: "para los que reclutas", Icon: Building2 },
    { key: "people", label: "Personas que revisan", value: clients.reduce((sum, client) => sum + client.active_contacts, 0), helper: "reciben a tus candidatos", Icon: Users },
    { key: "waiting", label: "Falta agregar a alguien", value: waiting, helper: waiting === 0 ? "todos pueden recibir" : waiting === 1 ? "no puede recibir candidatos" : "no pueden recibir candidatos", Icon: UserRoundPlus },
  ];
  return <Card role="region" aria-label="Resumen de tus clientes"><CardContent><ItemGroup role="presentation" className={GRID}>
    {metrics.map(({ key, label, value, helper, Icon }) => {
      const attention = key === "waiting" && value > 0;
      return <Item key={key} role="group" aria-labelledby={`${id}-${key}`} className="max-lg:flex-nowrap max-lg:px-0 max-lg:py-2.5">
        <ItemMedia variant="icon" className={cn("size-9 rounded-xl lg:size-11", attention ? "bg-status-review/10 text-status-review" : accentIconTile)} aria-hidden="true"><Icon /></ItemMedia>
        <ItemContent className="min-w-0 max-lg:flex-row max-lg:items-center max-lg:justify-between max-lg:gap-3"><ItemDescription id={`${id}-${key}`}>{label}</ItemDescription>
          <ItemTitle><strong className={cn("text-xl font-semibold tabular-nums lg:text-3xl", attention && "text-status-review")}>{number.format(value)}</strong><span className="hidden text-xs font-normal text-muted-foreground lg:inline">{helper}</span></ItemTitle></ItemContent>
      </Item>;
    })}
  </ItemGroup></CardContent></Card>;
}

const STEPS = [
  ["Agrega a tu cliente", "O al área de tu empresa que pide gente."],
  ["Di quién revisa", "Su nombre y su correo, nada más."],
  ["Envía candidatos", "Desde el tablero de una vacante. Responden con un toque."],
] as const;

export function FirstClient({ onAdd }: { onAdd: () => void }) {
  return <Card><CardContent><Empty className="gap-6 p-0 py-8">
    <EmptyHeader className="max-w-md"><EmptyMedia variant="icon"><Building2 aria-hidden="true" /></EmptyMedia>
      <EmptyTitle role="heading" aria-level={2} className="text-lg font-semibold">Todavía no hay clientes</EmptyTitle>
      <EmptyDescription>Así recibe tu cliente a los candidatos:</EmptyDescription></EmptyHeader>
    <EmptyContent className="max-w-3xl gap-6">
      <ol className="grid w-full gap-4 text-left sm:grid-cols-3">{STEPS.map(([title, detail], index) => <li key={title} className="flex gap-3">
        <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums", accentAvatar)}>{index + 1}</span>
        <span className="min-w-0"><span className="block text-sm font-semibold text-foreground">{title}</span><span className="block text-[13px] text-pretty text-muted-foreground">{detail}</span></span></li>)}</ol>
      <Button type="button" className="h-10" onClick={onAdd}><Plus aria-hidden="true" data-icon="inline-start" />Agregar cliente</Button>
    </EmptyContent>
  </Empty></CardContent></Card>;
}

/** The final shape, so that nothing jumps when the list arrives. */
export function Loading() {
  return <div aria-busy="true" className="flex flex-col gap-5 md:gap-6"><span role="status" className="sr-only">Cargando clientes</span>
    <Card aria-hidden="true"><CardContent><div className={GRID}>{[0, 1, 2].map(item => <div key={item} className="flex items-center gap-3.5 py-2.5 lg:px-4 lg:py-3.5"><Skeleton className="size-9 rounded-xl lg:size-11" /><div className="flex flex-1 justify-between gap-2 lg:flex-col"><Skeleton className="h-4 w-32" /><Skeleton className="h-5 w-8 lg:h-7 lg:w-12" /></div></div>)}</div></CardContent></Card>
    <Card aria-hidden="true" className="gap-0 py-0"><div className="border-b px-5 py-5"><Skeleton className="h-8 w-64 max-w-full" /></div><div className="p-5"><Skeleton className="h-10 w-full rounded-lg lg:max-w-sm" /></div>
      {[0, 1, 2].map(row => <div key={row} className="flex min-h-18 items-center gap-3 border-t px-5 py-3.5"><Skeleton className="size-10 rounded-full" /><span className="flex flex-col gap-2"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-24" /></span></div>)}</Card>
  </div>;
}
