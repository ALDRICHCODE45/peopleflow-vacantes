import { cn } from "cn";
import { Check, Clock, MapPin, Phone, Video, X } from "lucide-react";
import type { Interview } from "../model";
import { standing, type Tone } from "../state";

export const TONE: Readonly<Record<Tone, string>> = { ok: "text-status-success", missing: "text-status-review", no: "text-status-danger", ask: "text-primary-text", done: "text-muted-foreground" };
const ICON = { ok: Check, missing: Clock, no: X, ask: null, done: Check } as const;

/** What an interview says at a glance: always a word beside the colour. */
export function Standing({ interview, now, className }: { interview: Interview; now: Date; className?: string }) {
  const { tone, label } = standing(interview, now), Icon = ICON[tone];
  return <span className={cn("inline-flex min-w-0 items-center gap-1 font-semibold", TONE[tone], className)}>{Icon && <Icon aria-hidden="true" className="size-3 shrink-0" strokeWidth={2.6} />}<span className="truncate">{label}</span></span>;
}

export const LEGEND: readonly (readonly [Tone, string])[] = [["ok", "Confirmada"], ["missing", "Falta alguien"], ["no", "No puede"], ["ask", "¿Cómo fue?"]];
export function Legend() {
  return <ul aria-label="Colores" className="mx-1 mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted-foreground">{LEGEND.map(([tone, label]) => <li key={tone} className="flex items-center gap-1.5"><span aria-hidden="true" className={cn("size-2.5 rounded-full bg-current", TONE[tone])} />{label}</li>)}</ul>;
}

export const WAY: Readonly<Record<string, { label: string; icon: typeof Video; missing: string }>> = {
  video: { label: "Videollamada", icon: Video, missing: "Falta el enlace" }, in_person: { label: "En persona", icon: MapPin, missing: "Falta la dirección" }, phone: { label: "Por teléfono", icon: Phone, missing: "Falta el número" },
};
export const wayOf = (mode: string) => WAY[mode] ?? { label: "Entrevista", icon: Video, missing: "" };
