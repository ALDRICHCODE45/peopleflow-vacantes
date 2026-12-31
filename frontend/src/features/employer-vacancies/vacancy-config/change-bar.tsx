"use client";

import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { plural } from "../plural";

/** What a section has written and not saved, with its two ways out. Beside its title; on a phone, fixed under the thumb. */
export function ChangeBar({ count, saving, busy = saving, save = "Guardar", saveRef, describedBy, onDiscard, onSave }: { count: number; saving: boolean; busy?: boolean; save?: string; saveRef?: Ref<HTMLButtonElement>; describedBy?: string; onDiscard: () => void; onSave: () => void }) {
  if (count === 0 && !saving) return null;
  return <div role="region" aria-label="Cambios sin guardar" data-pf-config-bar="" className="flex items-center gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:border-t max-md:bg-card max-md:px-4 max-md:pt-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
    <p className="mr-1 text-sm text-muted-foreground max-md:mr-auto"><b className="font-semibold text-foreground">{plural(count, "cambio", "cambios")}</b> sin guardar</p>
    <Button type="button" variant="ghost" className="h-10 max-md:h-12" disabled={busy} onClick={onDiscard}>Descartar</Button>
    <Button ref={saveRef} type="button" className="h-10 max-md:h-12 max-md:px-5" disabled={busy} aria-busy={saving} aria-describedby={describedBy} onClick={onSave}>{saving && <Spinner aria-hidden="true" data-icon="inline-start" />}{saving ? "Guardando…" : save}</Button>
  </div>;
}
