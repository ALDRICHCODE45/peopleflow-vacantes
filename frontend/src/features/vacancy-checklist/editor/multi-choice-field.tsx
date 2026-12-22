"use client";
import { useId } from "react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { MultiSelect } from "@/components/ui/multi-select";
import type { Choice } from "./controls";
/** Values the catalog no longer offers stay listed below the field, so they can be removed. */
export function MultiChoiceField({ label, options, value, onChange, error, disabled }: { label: string; options: Choice[]; value: string[]; onChange: (value: string[]) => void; error?: string; disabled?: boolean }) {
  const id = useId();
  return <Field data-invalid={!!error} data-disabled={disabled}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <MultiSelect chips id={id} label={label} placeholder="Elige opciones" options={options} value={value} onChange={onChange} disabled={disabled} invalid={!!error} describedBy={error ? `${id}-error` : undefined} />
    {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
  </Field>;
}
