"use client";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { previewSalaryParts } from "@/features/jobs/create/form/preview-salary";
import { BASIS_SHORT, EXPECTED_SALARY_PERIODS, SALARY_BASES, SALARY_CURRENCIES, type SalaryDraft, type SalaryErrors } from "@/lib/expected-salary";
import { cn } from "@/lib/utils";
import type { ApplicationJob } from "./vacancy-context";

const PERIOD_OPTIONS = { monthly: "Al mes", annual: "Al año" } as const;

function Choice<T extends string>({ id, label, value, options, name, onChange, error, hint, className }: { id: string; label: string; value: T | ""; options: readonly T[]; name: (option: T) => string; onChange: (value: T) => void; error?: string; hint?: string; className?: string }) {
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return <Field data-invalid={!!error} className={cn("min-w-0 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150", className)}>
    <FieldTitle id={`${id}-label`}>{label}</FieldTitle>
    <ToggleGroup id={id} variant="segmented" aria-labelledby={`${id}-label`} aria-describedby={described || undefined} className="grid h-11! w-full grid-cols-2 sm:h-10!" value={value ? [value] : []} onValueChange={values => { if (values[0]) onChange(values[0] as T); }}>
      {options.map(option => <ToggleGroupItem key={option} value={option} className="min-w-0 px-1">{name(option)}</ToggleGroupItem>)}
    </ToggleGroup>
    {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
    {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
  </Field>;
}

/** «¿Cuánto esperas ganar?»: always optional, and always says who sees it before it is sent. The rest of the questions only exist once there is an amount. */
export function SalaryField({ job, value, errors, fromProfile, onChange }: { job: ApplicationJob; value: SalaryDraft; errors: SalaryErrors; fromProfile: boolean; onChange: (value: SalaryDraft) => void }) {
  const offer = job.compensation ? previewSalaryParts({ source: "vacancy", compensation: job.compensation }) : null;
  const filled = value.amount.trim() !== "";
  return <FieldSet data-pf-salary="" className="min-w-0 gap-4 border-t border-border/70 pt-6">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <FieldLegend variant="label" className="mb-0 font-heading text-[15px] leading-[22px] font-semibold">¿Cuánto esperas ganar?</FieldLegend>
      <Badge variant="neutral">Opcional</Badge>
    </div>
    <FieldDescription>{job.company.name} lo verá en tu postulación. Si prefieres no decirlo, deja el campo vacío.</FieldDescription>
    {offer && <p className="text-sm">La vacante ofrece <span className="font-medium tabular-nums">{offer.amount} {offer.currency}</span>{offer.cadence ? ` · ${offer.cadence}` : ""}</p>}
    <div className="grid gap-4 min-[360px]:grid-cols-2">
      <Field data-invalid={!!errors.amount} className="col-span-full min-w-0">
        <FieldLabel htmlFor="salary-amount">Cantidad</FieldLabel>
        <div className="relative">
          <Input id="salary-amount" className="h-11 pr-11 tabular-nums sm:h-10" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="Ejemplo: 32,000" value={value.amount} aria-invalid={!!errors.amount} aria-describedby={[fromProfile && "salary-amount-hint", errors.amount && "salary-amount-error"].filter(Boolean).join(" ") || undefined} onChange={event => onChange({ ...value, amount: event.target.value })} />
          {filled && <Button type="button" variant="ghost" size="icon" aria-label="Quitar la cantidad" className="absolute top-0 right-0 size-11 text-muted-foreground sm:size-10" onClick={event => { event.currentTarget.parentElement?.querySelector("input")?.focus(); onChange({ ...value, amount: "" }); }}><X aria-hidden="true" /></Button>}
        </div>
        {fromProfile && <FieldDescription id="salary-amount-hint">Viene de tu perfil. Si lo cambias aquí, tu perfil queda igual.</FieldDescription>}
        {errors.amount && <FieldError id="salary-amount-error">{errors.amount}</FieldError>}
      </Field>
      {filled && <>
        <Choice id="salary-currency" label="Moneda" value={value.currency} options={SALARY_CURRENCIES} name={option => option} onChange={currency => onChange({ ...value, currency })} />
        <Choice id="salary-period" label="Periodo" value={value.period} options={EXPECTED_SALARY_PERIODS} name={option => PERIOD_OPTIONS[option]} onChange={period => onChange({ ...value, period })} />
        <Choice id="salary-basis" label="¿Neto o bruto?" value={value.basis} options={SALARY_BASES} name={option => BASIS_SHORT[option]} onChange={basis => onChange({ ...value, basis })} hint="Neto es lo que recibes; bruto, antes de impuestos." error={errors.basis} className="col-span-full" />
      </>}
    </div>
  </FieldSet>;
}
