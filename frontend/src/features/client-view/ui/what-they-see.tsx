"use client";

import { BarChart3, Clock, FileText, Handshake, ShieldCheck, Users } from "lucide-react";
import { cn } from "cn";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { Portal } from "@/features/process-templates/model";

type PortalKey = keyof Portal;

const ROWS: { key: PortalKey; icon: typeof BarChart3; title: string; detail: string }[] = [
  { key: "progress", icon: BarChart3, title: "Cómo va", detail: "Cuántas personas hay en cada momento, sin decir quiénes" },
  { key: "people", icon: Users, title: "Personas sin sus datos", detail: "Puesto, años de experiencia y habilidades. Nunca su nombre, empresa ni contacto" },
  { key: "agreements", icon: Handshake, title: "Lo que acordaron", detail: "Lo que ya confirmó y lo que falta" },
  { key: "documents", icon: FileText, title: "Documentos", detail: "Solo los que marques como compartidos" },
  { key: "times", icon: Clock, title: "Cuánto ha tardado", detail: "Los días que llevó cada parte, también los que esperaste su respuesta" },
];

/** The five things that a client may see of a vacancy. `soon` are those that are not built yet: they are shown, and nobody changes them here. */
export function WhatTheySee({ value, readOnly, onChange, flat = false, soon = ["agreements", "documents"] }: {
  /** Already inside a card: only its lines. */ flat?: boolean;
  value: Portal;
  readOnly: boolean;
  onChange: (next: Portal) => void;
  soon?: PortalKey[];
}) {
  function toggle(key: PortalKey) {
    let next = { ...value, [key]: !value[key] };
    if (key === "people" && !value.people) next = { ...next, progress: true };
    if (key === "progress" && value.progress) next = { ...next, people: false };
    for (const s of soon) next[s] = value[s];
    onChange(next);
  }

  return <>
    <Card className={cn("@container gap-0 py-0", flat && "rounded-none bg-transparent shadow-none ring-0")}>
      <ul className={cn("divide-y divide-border", flat && "rounded-none! border-y border-border")}>
        {ROWS.map(({ key, icon: Icon, title, detail }) => {
          const isSoon = soon.includes(key), on = value[key] && !isSoon;
          return <li key={key} className={cn("flex items-center gap-x-4", flat ? "py-3.5" : "px-5 py-4 max-sm:px-4")}>
            <span aria-hidden="true" className={cn("grid size-11 shrink-0 place-items-center rounded-xl @max-[23rem]:hidden", on ? "bg-brand-selected text-primary-text" : "bg-muted text-muted-foreground")}>
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("text-[15px] leading-snug font-semibold text-pretty break-words", !on && "text-muted-foreground")}>{title}</p>
              <p className="mt-0.5 text-sm leading-snug text-pretty break-words text-muted-foreground">{detail}</p>
            </div>
            {isSoon
              ? <span className="shrink-0 text-sm text-muted-foreground">Muy pronto</span>
              : <Switch checked={on} disabled={readOnly} aria-label={title} onCheckedChange={() => toggle(key)} />}
          </li>;
        })}
      </ul>
    </Card>
    <p className="flex items-start gap-2 text-sm text-pretty text-muted-foreground">
      <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      Los nombres y el CV solo aparecen cuando le presentas a alguien. Eso no se puede cambiar.
    </p>
  </>;
}
