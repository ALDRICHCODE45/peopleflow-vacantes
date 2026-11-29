"use client";

import * as React from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COMPENSATION_MONEY_PATTERN } from "../drafts/compensation";
import { BASIS_OPTIONS, CURRENCY_OPTIONS, PAY_PERIOD_OPTIONS } from "../drafts/ui/draft-labels";
import { DEFAULT_SALARY_UNITS, SALARY_AMOUNT_KEYS, SALARY_UNIT_KEYS, type JobsFilterPatch, type JobsQuery } from "../url";
import { BRAND_FOCUS } from "./JobsFilterControls";

export const CLEAR_SALARY_FILTER = { salary_min: "", salary_max: "", salary_currency: "", salary_period: "", salary_basis: "" } as const;
export type SalaryErrors = Partial<Record<(typeof SALARY_AMOUNT_KEYS)[number], string>>;
type SalaryKey = keyof typeof CLEAR_SALARY_FILTER;

export function validateSalaryFilter(query: JobsQuery): SalaryErrors {
  const errors: SalaryErrors = {};
  for (const key of SALARY_AMOUNT_KEYS) {
    if (query[key] && !COMPENSATION_MONEY_PATTERN.test(query[key])) {
      errors[key] = "Escribe un monto sin comas ni signos, con hasta dos decimales.";
    }
  }
  if (!Object.keys(errors).length && query.salary_min && query.salary_max && Number(query.salary_min) > Number(query.salary_max)) {
    errors.salary_max = "El salario hasta debe ser mayor o igual al salario desde.";
  }
  return errors;
}

export function hasSalaryFilter(query: JobsQuery): boolean {
  return Boolean(query.salary_min || query.salary_max);
}

// The trigger shows the currency code; the list still names each currency in full.
const CURRENCY_CODES = CURRENCY_OPTIONS.map(option => ({ value: option.value, label: option.value, name: option.label }));

const UNIT_FIELDS = [
  { key: "salary_currency", label: "Moneda", options: CURRENCY_CODES },
  { key: "salary_period", label: "Periodo de pago", options: PAY_PERIOD_OPTIONS },
  { key: "salary_basis", label: "Base salarial", options: BASIS_OPTIONS },
] as const;

function adoptUrl(previous: Record<SalaryKey, string>, edited: Record<SalaryKey, string>, next: Record<SalaryKey, string>): Record<SalaryKey, string> {
  return Object.fromEntries((Object.keys(next) as SalaryKey[]).map(key => [key, edited[key] !== previous[key] ? edited[key] : next[key]])) as Record<SalaryKey, string>;
}

const salaryOf = (query: JobsQuery) => Object.fromEntries((Object.keys(CLEAR_SALARY_FILTER) as SalaryKey[]).map(key => [key, query[key] ?? ""])) as Record<SalaryKey, string>;

/**
 * Salary group. `live` (desktop panel): amounts are local text that commits on
 * Enter or blur, after validation; a unit change commits at once when the URL
 * already holds an amount, otherwise it waits for the next amount. Draft (phone
 * sheet): every change edits the draft; the sheet validates on «Ver vacantes».
 */
export function JobsSalaryFields({ idPrefix, query, onChange, errors: draftErrors = {}, live = false }: {
  idPrefix: string;
  query: JobsQuery;
  onChange: (patch: JobsFilterPatch) => void;
  errors?: SalaryErrors;
  live?: boolean;
}) {
  const urlSalary = salaryOf(query);
  const urlKey = JSON.stringify(urlSalary);
  const [local, setLocal] = React.useState({ key: urlKey, values: urlSalary, errors: {} as SalaryErrors });
  // A new URL (a live commit, a chip removal, browser Back) replaces the local
  // text, except a field still being edited (its text differs from the old URL).
  const state = local.key === urlKey ? local : { key: urlKey, values: adoptUrl(JSON.parse(local.key), local.values, urlSalary), errors: {} };
  if (state !== local) setLocal(state);
  const values = live ? state.values : urlSalary;
  const errors = live ? state.errors : draftErrors;

  function commit(next: Record<SalaryKey, string>) {
    const found = validateSalaryFilter(next);
    setLocal({ key: urlKey, values: next, errors: found });
    if (Object.keys(found).length) return;
    const amountsChanged = SALARY_AMOUNT_KEYS.some(key => next[key] !== urlSalary[key]);
    const unitsChanged = (next.salary_min || next.salary_max) && SALARY_UNIT_KEYS.some(key => (next[key] || DEFAULT_SALARY_UNITS[key]) !== (urlSalary[key] || DEFAULT_SALARY_UNITS[key]));
    if (amountsChanged || unitsChanged) onChange(next);
  }
  function edit(key: SalaryKey, value: string) {
    if (!live) return onChange({ [key]: value });
    const next = { ...state.values, [key]: value };
    if ((SALARY_UNIT_KEYS as readonly string[]).includes(key) && hasSalaryFilter(query)) return commit(next);
    setLocal({ ...state, values: next });
  }

  return <div className="flex flex-col gap-4">
    <div className="grid gap-4 sm:grid-cols-2">
      {SALARY_AMOUNT_KEYS.map((key, index) => {
        const id = `${idPrefix}${key}`;
        return <Field key={key} data-invalid={Boolean(errors[key])}>
          <FieldLabel htmlFor={id}>{index === 0 ? "Salario desde" : "Salario hasta"}</FieldLabel>
          <InputGroup className="min-h-10 max-lg:min-h-11">
            <InputGroupInput id={id} name={key} inputMode="decimal" placeholder={index === 0 ? undefined : "Sin límite"} value={values[key]}
              onChange={event => edit(key, event.target.value)}
              onBlur={live ? () => commit(state.values) : undefined}
              onKeyDown={live ? event => { if (event.key === "Enter") { event.preventDefault(); commit(state.values); } } : undefined}
              aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `${id}-error` : undefined} className="min-h-10 max-lg:min-h-11" />
            <InputGroupAddon aria-hidden="true">$</InputGroupAddon>
          </InputGroup>
          {errors[key] && <FieldError id={`${id}-error`}>{errors[key]}</FieldError>}
        </Field>;
      })}
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      {UNIT_FIELDS.map(({ key, label, options }) => <Field key={key}>
        <FieldLabel htmlFor={`${idPrefix}${key}`}>{label}</FieldLabel>
        <Select name={key} items={options} value={values[key] || DEFAULT_SALARY_UNITS[key]} onValueChange={value => edit(key, value ?? DEFAULT_SALARY_UNITS[key])}>
          <SelectTrigger id={`${idPrefix}${key}`} className={`min-h-10 w-full max-lg:min-h-11 ${BRAND_FOCUS}`}><SelectValue /></SelectTrigger>
          <SelectContent className="min-w-max"><SelectGroup>{options.map(option => <SelectItem key={option.value} value={option.value} className="min-h-10">{"name" in option ? option.name : option.label}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
      </Field>)}
    </div>
    {live && <FieldDescription className="flex items-center gap-2 text-xs"><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand-accent" />Se aplica con Enter o al salir del campo</FieldDescription>}
  </div>;
}

/** «Desde $20,000 MXN mensual bruto», the value of the applied «Salario» chip. */
export function salaryChipValue(query: JobsQuery): string | null {
  if (!hasSalaryFilter(query)) return null;
  const money = (value: string) => `$${Number(value).toLocaleString("es-MX", { maximumFractionDigits: 2 })}`;
  const { salary_min: min, salary_max: max } = query;
  const range = min && max ? `${money(min)}–${money(max)}` : min ? `Desde ${money(min)}` : `Hasta ${money(max!)}`;
  const period = PAY_PERIOD_OPTIONS.find(option => option.value === (query.salary_period || DEFAULT_SALARY_UNITS.salary_period))!.label.toLowerCase();
  const basis = BASIS_OPTIONS.find(option => option.value === (query.salary_basis || DEFAULT_SALARY_UNITS.salary_basis))!.label.toLowerCase();
  return `${range} ${query.salary_currency || DEFAULT_SALARY_UNITS.salary_currency} ${period} ${basis}`;
}
