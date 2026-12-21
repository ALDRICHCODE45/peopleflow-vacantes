"use client";

import { XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { CONTRACT_TYPE_OPTIONS, PROFESSIONAL_AREA_OPTIONS, WORK_SCHEDULE_OPTIONS } from "../drafts/ui/draft-labels";
import { selectedValues, type JobsFilterPatch, type JobsQuery } from "../url";
import { BRAND_FOCUS } from "./JobsFilterControls";

/** One applied value; `value` is null while (or when) its catalog name is unavailable. */
export type AppliedChip = { id: string; name: string; value: string | null; patch: JobsFilterPatch };

export const CONDITION_FIELDS = [
  { key: "work_schedule", label: "Jornada", all: "Todas", options: WORK_SCHEDULE_OPTIONS },
  { key: "contract_type", label: "Tipo de contrato", all: "Todos", options: CONTRACT_TYPE_OPTIONS },
  { key: "professional_area", label: "Área profesional", all: "Todas las áreas", options: PROFESSIONAL_AREA_OPTIONS },
] as const;

export function conditionChips(query: JobsQuery): AppliedChip[] {
  return CONDITION_FIELDS.flatMap(({ key, label, options }) => selectedValues(query[key]).map(value => ({
    id: `${key}-${value}`, name: label, value: (options as readonly { value: string; label: string }[]).find(option => option.value === value)?.label ?? null, patch: { [key]: "" },
  })));
}

/**
 * Applied values under the filter bar (Catalog filters rule 4): «Name: value»
 * on the selected tint with a «Quitar» button, then «Limpiar todo». Modality
 * and the search are visible in their own controls, so they never appear here.
 */
export function JobsAppliedChips({ chips, onRemove, onClearAll }: { chips: AppliedChip[]; onRemove: (patch: JobsFilterPatch) => void; onClearAll: () => void }) {
  if (!chips.length) return null;
  return <div role="group" aria-label="Filtros activos" className="flex min-w-0 items-center gap-2 max-lg:-mx-5 max-lg:overflow-x-auto max-lg:px-5 sm:max-lg:-mx-8 sm:max-lg:px-8 lg:flex-wrap">
    {chips.map(chip => {
      // Never substitute raw codes while the catalog is pending or unavailable.
      const value = chip.value ?? "Nombre no disponible";
      return <span key={chip.id} className="inline-flex min-h-10 max-w-full shrink-0 items-center rounded-xl bg-brand-selected pl-3 text-sm font-semibold text-brand-selected-foreground max-lg:min-h-11 max-lg:whitespace-nowrap">
        <span className="mr-1 font-medium opacity-85">{chip.name}:</span><span className="min-w-0 lg:break-words">{value}</span>
        <button type="button" aria-label={`Quitar filtro ${chip.name}: ${value}`} title="Quitar" onClick={() => onRemove(chip.patch)}
          className={cn("grid size-10 shrink-0 place-items-center rounded-xl transition-colors hover:bg-brand-selected-edge/40 max-lg:size-11", BRAND_FOCUS)}>
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      </span>;
    })}
    <button type="button" onClick={onClearAll} className={cn("inline-flex min-h-10 shrink-0 items-center rounded-xl px-2.5 text-sm font-semibold text-brand-accent hover:underline hover:underline-offset-4 max-lg:min-h-11", BRAND_FOCUS)}>Limpiar todo</button>
  </div>;
}
