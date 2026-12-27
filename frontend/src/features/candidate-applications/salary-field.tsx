"use client";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { previewSalaryParts } from "@/features/jobs/create/form/preview-salary";
import { BASIS_SHORT, EXPECTED_SALARY_PERIODS, SALARY_BASES, SALARY_CURRENCIES, type SalaryDraft, type SalaryErrors } from "@/lib/expected-salary";
import type { ApplicationJob } from "./vacancy-context";

const PERIOD_OPTIONS = { monthly: "Al mes", annual: "Al año" } as const;

function Choice<T extends string>({ id, label, value, options, name, onChange, error }: { id: string; label: string; value: T | ""; options: readonly T[]; name: (option: T) => string; onChange: (value: T) => void; error?: string }) {
  return <Field data-invalid={!!error} className="min-w-0">
    <FieldTitle id={`${id}-label`}>{label}</FieldTitle>
    <ToggleGroup id={id} variant="segmented" aria-labelledby={`${id}-label`} aria-describedby={error ? `${id}-error` : undefined} className="grid h-11! w-full grid-cols-2 sm:h-10!" value={value ? [value] : []} onValueChange={values => { if (values[0]) onChange(values[0] as T); }}>
      {options.map(option => <ToggleGroupItem key={option} value={option} className="min-w-0">{name(option)}</ToggleGroupItem>)}
    </ToggleGroup>
    {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
  </Field>;
}

/** «¿Cuánto esperas ganar?»: always optional, and always says who receives it before it is sent. */
export function SalaryField({ job, value, errors, onChange }: { job: ApplicationJob; value: SalaryDraft; errors: SalaryErrors; onChange: (value: SalaryDraft) => void }) {
  const offer = job.compensation ? previewSalaryParts({ source: "vacancy", compensation: job.compensation }) : null;
  const filled = value.amount.trim() !== "";
  return <FieldSet data-pf-salary="" className="min-w-0 gap-4 border-t border-border/70 pt-6">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <FieldLegend variant="label" className="mb-0 font-heading text-[15px] leading-[22px] font-semibold">¿Cuánto esperas ganar?</FieldLegend>
      <Badge variant="neutral">Opcional</Badge>
    </div>
    <FieldDescription>{job.company.name} la recibirá con tu postulación. Si prefieres no decirla, deja el campo vacío.</FieldDescription>
    {offer && <p className="text-sm">La vacante ofrece <span className="font-medium tabular-nums">{offer.amount} {offer.currency}</span>{offer.cadence ? ` · ${offer.cadence}` : ""}</p>}
    <div className="grid gap-4 sm:grid-cols-2">
      <Field data-invalid={!!errors.amount} className="min-w-0">
        <FieldLabel htmlFor="salary-amount">Cantidad</FieldLabel>
        <div className="relative">
          <Input id="salary-amount" className="h-11 pr-11 tabular-nums sm:h-10" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="32,000" value={value.amount} aria-invalid={!!errors.amount} aria-describedby={errors.amount ? "salary-amount-error" : undefined} onChange={event => onChange({ ...value, amount: event.target.value })} />
          {filled && <Button type="button" variant="ghost" size="icon" aria-label="Quitar la cantidad" className="absolute top-0 right-0 size-11 text-muted-foreground sm:size-10" onClick={event => { event.currentTarget.parentElement?.querySelector("input")?.focus(); onChange({ ...value, amount: "" }); }}><X aria-hidden="true" /></Button>}
        </div>
        {errors.amount && <FieldError id="salary-amount-error">{errors.amount}</FieldError>}
      </Field>
      <Choice id="salary-currency" label="Moneda" value={value.currency} options={SALARY_CURRENCIES} name={option => option} onChange={currency => onChange({ ...value, currency })} />
      <Choice id="salary-period" label="Periodo" value={value.period} options={EXPECTED_SALARY_PERIODS} name={option => PERIOD_OPTIONS[option]} onChange={period => onChange({ ...value, period })} />
      <Choice id="salary-basis" label="¿Neto o bruto?" value={value.basis} options={SALARY_BASES} name={option => BASIS_SHORT[option]} onChange={basis => onChange({ ...value, basis })} error={errors.basis} />
    </div>
    <FieldDescription>Neto es lo que recibes; bruto, antes de impuestos.</FieldDescription>
  </FieldSet>;
}
