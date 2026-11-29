"use client";

import * as React from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EDUCATION_LEVELS, EDUCATION_LEVEL_LABELS, SENIORITIES, SENIORITY_LABELS, yearsOfExperienceSchema } from "@/features/candidate/model";
import type { useLanguageCatalog } from "@/features/languages/use-language-catalog";
import { selectedValues, type JobsFilterPatch, type JobsQuery } from "../url";
import { BRAND_FOCUS, ToggleChips } from "./JobsFilterControls";
import { CatalogFeedback, MultiFilter } from "./JobsGeoFilters";
import type { AppliedChip } from "./JobsAppliedChips";

type Languages = ReturnType<typeof useLanguageCatalog>;
export const CLEAR_PROFILE_FILTERS = { language: [], seniority: [], years_of_experience: "", education_level: "" } as const;
export type ProfileErrors = { years_of_experience?: string };
export function validateProfileFilters(query: JobsQuery): ProfileErrors {
  return query.years_of_experience && !yearsOfExperienceSchema.safeParse(query.years_of_experience).success
    ? { years_of_experience: "Escribe de 0 a 60 años, con hasta un decimal y sin signos ni ceros iniciales." } : {};
}
const seniorities = SENIORITIES.map(value => ({ value, label: SENIORITY_LABELS[value] }));
const education = [{ value: null, label: "Todos los niveles" }, ...EDUCATION_LEVELS.map(value => ({ value, label: EDUCATION_LEVEL_LABELS[value] }))];
const languageOptions = (languages: Languages) => (languages.data?.items ?? []).map(item => ({ id: item.code, name: item.name }));

/**
 * Candidate-owned capabilities, not requested vacancy minima. `live` (desktop
 * panel): years commit on Enter or blur after validation; draft (phone sheet):
 * every change edits the draft.
 */
export function JobsProfileFields({ idPrefix, query, onChange, languages, errors: draftErrors = {}, live = false }: { idPrefix: string; query: JobsQuery; onChange: (patch: JobsFilterPatch) => void; languages: Languages; errors?: ProfileErrors; live?: boolean }) {
  const yearsId = `${idPrefix}years_of_experience`;
  const urlYears = query.years_of_experience ?? "";
  const [local, setLocal] = React.useState({ url: urlYears, text: urlYears, error: undefined as string | undefined });
  const state = local.url === urlYears ? local : { url: urlYears, text: local.text !== local.url ? local.text : urlYears, error: undefined };
  if (state !== local) setLocal(state);
  const years = live ? state.text : urlYears;
  const yearsError = live ? state.error : draftErrors.years_of_experience;
  function commitYears() {
    const error = validateProfileFilters({ years_of_experience: state.text }).years_of_experience;
    setLocal({ ...state, error });
    if (!error && state.text !== urlYears) onChange({ years_of_experience: state.text });
  }
  return <div className="grid gap-6 sm:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-4">
      <MultiFilter id={`${idPrefix}language`} label="Idiomas" options={languageOptions(languages)} value={selectedValues(query.language)} onChange={language => onChange({ language })} helper="Vacantes que piden alguno de estos idiomas." />
      <CatalogFeedback resource={languages} label="idiomas" />
      <ToggleChips id={`${idPrefix}seniority`} label="Seniority" options={seniorities} value={selectedValues(query.seniority)} onChange={seniority => onChange({ seniority })} />
    </div>
    <div className="flex min-w-0 flex-col gap-4">
      <Field data-invalid={Boolean(yearsError)}>
        <FieldLabel htmlFor={yearsId}>Tus años de experiencia</FieldLabel>
        <Input id={yearsId} name="years_of_experience" inputMode="decimal" placeholder="Ej. 3" className="min-h-10 max-lg:min-h-11" value={years}
          onChange={event => live ? setLocal({ ...state, text: event.target.value }) : onChange({ years_of_experience: event.target.value })}
          onBlur={live ? commitYears : undefined}
          onKeyDown={live ? event => { if (event.key === "Enter") { event.preventDefault(); commitYears(); } } : undefined}
          aria-invalid={Boolean(yearsError)} aria-describedby={`${yearsId}-help${yearsError ? ` ${yearsId}-error` : ""}`} />
        <FieldDescription id={`${yearsId}-help`}>Vacantes cuyo mínimo de experiencia cumples o que no piden un mínimo.</FieldDescription>
        {yearsError && <FieldError id={`${yearsId}-error`}>{yearsError}</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}education_level`}>Tu nivel de estudios</FieldLabel>
        <Select name="education_level" items={education} value={query.education_level || null} onValueChange={value => onChange({ education_level: value ?? "" })}>
          <SelectTrigger id={`${idPrefix}education_level`} className={`min-h-10 w-full max-lg:min-h-11 ${BRAND_FOCUS}`} aria-describedby={`${idPrefix}education-help`}><SelectValue placeholder="Todos los niveles" /></SelectTrigger>
          <SelectContent className="min-w-max"><SelectGroup>{education.map(item => <SelectItem key={item.label} value={item.value} className="min-h-10">{item.label}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
        <FieldDescription id={`${idPrefix}education-help`}>Vacantes cuyo mínimo de estudios cumples o que no piden un mínimo.</FieldDescription>
      </Field>
    </div>
  </div>;
}

/** Applied «Tu perfil» chips: short names keep the value visible («Estudios: Licenciatura o Ingeniería»). */
export function profileChips(query: JobsQuery, languages: Languages): AppliedChip[] {
  const dimensions = [
    { key: "language", name: "Idiomas", options: languageOptions(languages), multiple: true },
    { key: "seniority", name: "Seniority", options: seniorities.map(item => ({ id: item.value, name: item.label })), multiple: true },
    { key: "years_of_experience", name: "Experiencia", options: query.years_of_experience ? [{ id: query.years_of_experience, name: `${query.years_of_experience} ${Number(query.years_of_experience) === 1 ? "año" : "años"}` }] : [], multiple: false },
    { key: "education_level", name: "Estudios", options: EDUCATION_LEVELS.map(id => ({ id, name: EDUCATION_LEVEL_LABELS[id] })), multiple: false },
  ] as const;
  return dimensions.flatMap(({ key, name, options, multiple }) => selectedValues(query[key]).map(value => ({
    id: `${key}-${value}`,
    name,
    value: (options as readonly { id: string; name: string }[]).find(item => item.id === value)?.name ?? null,
    patch: { [key]: multiple ? selectedValues(query[key]).filter(item => item !== value) : "" },
  })));
}
