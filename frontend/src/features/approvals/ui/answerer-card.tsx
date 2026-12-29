"use client";
import { useEffect, useState } from "react";
import { cn } from "cn";
import { UserStar } from "lucide-react";
import { notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { reach } from "@/features/clients/reach";
import { chooseAnswererAction, loadAnswererAction } from "../actions";
import type { Answerer } from "../model";

const OWNERS = "owners";

/** Who says yes or no in this vacancy. It belongs here and not to the template, that is of the company. */
export function AnswererCard({ vacancyId, readOnly }: { vacancyId: string; readOnly: boolean }) {
  const [data, setData] = useState<Answerer | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0), [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void reach(loadAnswererAction(vacancyId)).then(result => { if (!live) return; setFailed(!result.ok); if (result.ok) setData(result.data); });
    return () => { live = false; };
  }, [vacancyId, attempt]);

  async function choose(value: string) {
    if (!data || saving || value === (data.approver?.id ?? OWNERS)) return;
    setSaving(value);
    const result = await reach(chooseAnswererAction(vacancyId, data.version, value === OWNERS ? null : value)), notice = { key: "vacancy-answerer" };
    if (result.ok) {
      setData(result.data);
      notifyActionResult({ ...notice, type: "success", title: result.data.approver ? `${result.data.approver.full_name} da el visto bueno` : "Los dueños dan el visto bueno", description: "Lo que estaba esperando también le toca." });
    } else if (result.code === "process_settings_changed" || result.code === "not_found") {
      setAttempt(count => count + 1);
      notifyActionResult({ ...notice, type: "warning", title: "Alguien lo cambió antes", description: "Así está ahora. Si todavía hace falta, cámbialo otra vez." });
    } else notifyActionResult({ ...notice, type: "error", title: "No se guardó el cambio", description: result.code === "validation_error" ? "Esa persona ya no puede dar el visto bueno. Elige a otra." : "Sigue como estaba. Vuelve a intentar.", reference: result.reference });
    setSaving(null);
  }

  if (!data) return failed
    ? <Card className="flex-row flex-wrap items-center justify-between gap-3 px-5 py-4 max-sm:px-4"><p className="text-[15px]">No pudimos ver quién da el visto bueno.</p><Button type="button" variant="outline" className="h-10 max-sm:h-11" onClick={() => { setFailed(false); setAttempt(count => count + 1); }}>Reintentar</Button></Card>
    : <Card aria-busy="true" className="flex-row items-center gap-4 px-5 py-4 max-sm:px-4"><span role="status" className="sr-only">Cargando quién da el visto bueno</span><Skeleton aria-hidden="true" className="size-11 shrink-0 rounded-xl" /><div aria-hidden="true" className="flex flex-1 flex-col gap-2"><Skeleton className="h-4 w-44" /><Skeleton className="h-3.5 w-64 max-w-full" /></div></Card>;

  const { approver, can_answer: able, options, suggested } = data, gone = approver !== null && !able, value = saving ?? approver?.id ?? OWNERS;
  const label = (id: string) => id === OWNERS ? "Los dueños" : options.find(option => option.id === id)?.full_name ?? approver?.full_name ?? "Alguien que ya no está";
  return <Card className="gap-3.5 px-5 py-4 max-sm:px-4">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-selected text-primary-text"><UserStar className="size-5" /></span>
      <div className="min-w-0 flex-1 basis-56"><h4 id="answerer-label" className="text-[15px] leading-snug font-semibold">Quién da el visto bueno</h4>
        <p className={cn("mt-0.5 text-sm leading-snug text-pretty text-muted-foreground", gone && "text-status-danger")}>{gone ? `${approver.full_name} ya no puede contestar. Mientras eliges a alguien, contestan los dueños.` : "Solo ve a las personas que le mandas. No entra al equipo de la vacante."}</p></div>
      <Select value={value} onValueChange={next => { if (typeof next === "string") void choose(next); }} disabled={readOnly || saving !== null}>
        <SelectTrigger aria-labelledby="answerer-label" aria-busy={saving !== null} className="min-w-56 data-[size=default]:h-11 max-sm:w-full"><SelectValue>{(id: string) => label(id)}</SelectValue></SelectTrigger>
        <SelectContent align="end" alignItemWithTrigger={false}>
          <SelectItem value={OWNERS} className="min-h-10">Los dueños</SelectItem>
          {options.map(option => <SelectItem key={option.id} value={option.id} className="min-h-10">{option.full_name}{option.role === "owner" && <span className="text-muted-foreground">Dueño</span>}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    {suggested && !readOnly && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-3 text-sm text-muted-foreground">La última vez fue {suggested.full_name}.
      <Button type="button" variant="link" className="h-9 px-0 max-sm:h-11" disabled={saving !== null} onClick={() => void choose(suggested.id)}>Elegir otra vez</Button></div>}
  </Card>;
}
