"use client";

import * as React from "react";
import { MapPinIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxTrigger } from "@/components/ui/combobox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useGeoCatalog, useGeoResource } from "../../geo/use-geo-catalog";
import { municipalitiesSchema, type Catalog, type GeoReference } from "../../geo/model";
import { selectedValues, type JobsFilterPatch, type JobsQuery } from "../url";
import { ignoreEscapeClear } from "@/features/geo/escape-clear";
import { BRAND_FOCUS } from "./JobsFilterControls";
import type { AppliedChip } from "./JobsAppliedChips";

type Resource = { status: string; data?: Catalog; retry: () => void };

/** Each mounted state subscribes to the shared cache, avoiding variable hook counts.
 * Municipality-only shared links load their parent catalog for labels, not selection. */
function MunicipalityCatalog({ state, onData }: { state: string; onData: (state: string, data: Catalog) => void }) {
  const resource = useGeoResource(`countries/mx/states/${state}/municipalities`, municipalitiesSchema);
  React.useEffect(() => { if (resource.data) onData(state, resource.data); }, [state, resource.data, onData]);
  return null;
}
function MunicipalityFeedback({ state, name }: { state: string; name: string }) {
  const resource = useGeoResource(`countries/mx/states/${state}/municipalities`, municipalitiesSchema);
  return <CatalogFeedback resource={resource} label={`municipios de ${name}`} />;
}
export function CatalogFeedback({ resource, label }: { resource: Pick<Resource, "status" | "retry">; label: string }) {
  if (resource.status === "error") return <><FieldError>No pudimos cargar {label}.</FieldError><Button type="button" variant="outline" className="min-h-10" onClick={resource.retry}>Reintentar {label}</Button></>;
  if (resource.status === "idle" || resource.status === "loading") return <div role="status" aria-label={`Cargando ${label}`}><Skeleton aria-hidden="true" className="h-10 w-full" /></div>;
  return null;
}
export function useJobsGeo(query: JobsQuery, draft: JobsQuery) {
  const { states, countries } = useGeoCatalog(null);
  const [municipalities, setMunicipalities] = React.useState<Record<string, Catalog>>({});
  const onData = React.useCallback((state: string, data: Catalog) => setMunicipalities(old => old[state] === data ? old : { ...old, [state]: data }), []);
  const needed = [...new Set([...selectedValues(query.state), ...selectedValues(draft.state), ...selectedValues(query.municipality).map(code => code.slice(0, 2))])];
  const loaders = needed.map(state => <MunicipalityCatalog key={state} state={state} onData={onData} />);
  return { states, countries, municipalities, loaders };
}
export type JobsGeo = ReturnType<typeof useJobsGeo>;
export function statePatch(query: JobsQuery, states: readonly string[]): JobsFilterPatch {
  const removed = selectedValues(query.state).filter(code => !states.includes(code));
  return { state: states, municipality: selectedValues(query.municipality).filter(code => !removed.includes(code.slice(0, 2))) };
}

/** Official popup Combobox composition: one compact trigger per dimension.
 * Selection indicators and keyboard multiselect are owned by ComboboxItem. */
export function MultiFilter({ id, label, options, value, onChange, disabled = false, helper }: { id: string; label: string; options: GeoReference[]; value: readonly string[]; onChange: (values: string[]) => void; disabled?: boolean; helper?: string }) {
  const selected = options.filter(item => value.includes(item.id));
  return <Field data-disabled={disabled}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Combobox multiple items={options} value={selected} onValueChange={ignoreEscapeClear((items: GeoReference[]) => onChange(items.map(item => item.id)))} itemToStringLabel={item => item.name} itemToStringValue={item => item.id} isItemEqualToValue={(a, b) => a.id === b.id} disabled={disabled}>
      <ComboboxTrigger id={id} aria-label={label} aria-describedby={helper ? `${id}-help` : undefined} render={<Button type="button" variant="outline" className={cn("min-h-10 w-full justify-between max-lg:min-h-11", selected.length && "border-brand-selected-edge bg-brand-wash", BRAND_FOCUS)} />}>
        <span className="min-w-0 truncate">{selected.length ? selected.map(item => item.name).join(", ") : "Todas las opciones"}</span>
      </ComboboxTrigger>
      <ComboboxContent><ComboboxInput aria-label={`Buscar ${label.toLowerCase()}`} showTrigger={false} /><ComboboxEmpty>Sin coincidencias.</ComboboxEmpty><ComboboxList>{(item: GeoReference) => <ComboboxItem key={item.id} value={item}>{item.name}</ComboboxItem>}</ComboboxList></ComboboxContent>
    </Combobox>
    {helper && <FieldDescription id={`${id}-help`}>{helper}</FieldDescription>}
  </Field>;
}

/** «Ubicación» group: Estado and Municipio on the left, «Postulo desde» on the right. */
export function JobsGeoFields({ idPrefix, query, onChange, geo }: { idPrefix: string; query: JobsQuery; onChange: (patch: JobsFilterPatch) => void; geo: JobsGeo }) {
  const states = selectedValues(query.state);
  const municipalities = states.flatMap(state => geo.municipalities[state]?.items ?? []);
  const countries = geo.countries.data?.items ?? [];
  return <div className="grid gap-6 sm:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-4">
      <MultiFilter id={`${idPrefix}state`} label="Estado" options={geo.states.data?.items ?? []} value={states} onChange={next => onChange(statePatch(query, next))} />
      <CatalogFeedback resource={geo.states} label="estados" />
      <MultiFilter id={`${idPrefix}municipality`} label="Municipio" options={municipalities} value={selectedValues(query.municipality)} onChange={municipality => onChange({ municipality })} disabled={!states.length} helper={!states.length ? "Elige uno o más estados primero." : "Puedes elegir municipios de los estados seleccionados."} />
      {states.map(state => <MunicipalityFeedback key={state} state={state} name={geo.states.data?.items.find(item => item.id === state)?.name ?? "los estados seleccionados"} />)}
    </div>
    <div className="flex min-w-0 flex-col gap-4">
      <Field><FieldLabel htmlFor={`${idPrefix}country`}>Postulo desde</FieldLabel>
        <Combobox items={countries} value={countries.find(item => item.id === query.applicant_country) ?? null} onValueChange={ignoreEscapeClear((item: GeoReference | null) => onChange({ applicant_country: item?.id ?? "" }))} itemToStringLabel={(item: GeoReference) => item.name} itemToStringValue={(item: GeoReference) => item.id} isItemEqualToValue={(a, b) => a.id === b.id}>
          <ComboboxInput id={`${idPrefix}country`} className="min-h-10 max-lg:min-h-11" placeholder="Cualquier país" showClear aria-describedby={`${idPrefix}country-help`} />
          <ComboboxContent><ComboboxEmpty>Sin coincidencias.</ComboboxEmpty><ComboboxList>{(item: GeoReference) => <ComboboxItem key={item.id} value={item}>{item.name}</ComboboxItem>}</ComboboxList></ComboboxContent>
        </Combobox>
        <FieldDescription id={`${idPrefix}country-help`}>Muestra vacantes presenciales, híbridas y remotas que aceptan postulantes de este país.</FieldDescription>
        <CatalogFeedback resource={geo.countries} label="países" />
      </Field>
    </div>
  </div>;
}

type Place = GeoReference & { kind: "state" | "municipality" };

/**
 * The brand header's location: one combobox over the states and the
 * municipalities of the chosen states (municipality catalogs load per state;
 * there is no nationwide municipality search). It writes the same `state` and
 * `municipality` as the «Ubicación» group and applies live.
 */
export function JobsLocationField({ query, geo, onChange }: { query: JobsQuery; geo: JobsGeo; onChange: (patch: JobsFilterPatch) => void }) {
  const stateItems = geo.states.data?.items ?? [];
  const states = selectedValues(query.state);
  const chosenMunicipalities = selectedValues(query.municipality);
  const places: Place[] = [
    ...stateItems.map(item => ({ ...item, kind: "state" as const })),
    ...states.flatMap(state => (geo.municipalities[state]?.items ?? []).map(item => ({ id: item.id, name: `${item.name}, ${stateItems.find(entry => entry.id === state)?.name ?? ""}`.replace(/, $/u, ""), kind: "municipality" as const }))),
  ];
  const selected = places.filter(place => place.kind === "state" ? states.includes(place.id) : chosenMunicipalities.includes(place.id));
  const municipalityNames = selected.filter(place => place.kind === "municipality").map(place => place.name.split(",")[0]);
  const summary = municipalityNames.length ? municipalityNames.join(", ") : selected.map(place => place.name).join(", ");
  return <Combobox multiple items={places} value={selected} itemToStringLabel={item => item.name} itemToStringValue={item => `${item.kind}:${item.id}`} isItemEqualToValue={(a, b) => a.kind === b.kind && a.id === b.id}
    onValueChange={ignoreEscapeClear((items: Place[]) => {
      const nextStates = items.filter(item => item.kind === "state").map(item => item.id);
      const patch = statePatch(query, nextStates);
      const municipality = items.filter(item => item.kind === "municipality" && nextStates.includes(item.id.slice(0, 2))).map(item => item.id);
      onChange({ ...patch, municipality });
    })}>
    <ComboboxTrigger aria-label="Estado o municipio" render={<button type="button" className={cn("flex min-h-12 w-full min-w-0 items-center gap-2.5 rounded-2xl px-4 text-left text-base transition-colors hover:bg-muted md:text-sm lg:text-base", BRAND_FOCUS)} />}>
      <MapPinIcon aria-hidden="true" className="size-[18px] shrink-0 text-brand-accent" />
      <span className={cn("min-w-0 flex-1 truncate", !summary && "text-muted-foreground")}>{summary || "Estado o municipio"}</span>
    </ComboboxTrigger>
    <ComboboxContent className="min-w-80"><ComboboxInput aria-label="Buscar estado o municipio" showTrigger={false} /><ComboboxEmpty>Sin coincidencias.</ComboboxEmpty><ComboboxList>{(item: Place) => <ComboboxItem key={`${item.kind}:${item.id}`} value={item}>{item.name}</ComboboxItem>}</ComboboxList></ComboboxContent>
  </Combobox>;
}

/** Applied «Ubicación» chips (state and municipality share the group's name) and «Postulo desde». */
export function geoChips(query: JobsQuery, geo: JobsGeo): AppliedChip[] {
  const municipalities = Object.values(geo.municipalities).flatMap(data => data.items);
  const name = (options: readonly GeoReference[], id: string) => options.find(option => option.id === id)?.name ?? null;
  return [
    ...selectedValues(query.state).map(code => ({ id: `state-${code}`, name: "Ubicación", value: name(geo.states.data?.items ?? [], code), patch: statePatch(query, selectedValues(query.state).filter(value => value !== code)) })),
    ...selectedValues(query.municipality).map(code => ({ id: `municipality-${code}`, name: "Ubicación", value: name(municipalities, code), patch: { municipality: selectedValues(query.municipality).filter(value => value !== code) } })),
    ...selectedValues(query.applicant_country).map(code => ({ id: `country-${code}`, name: "Postulo desde", value: name(geo.countries.data?.items ?? [], code), patch: { applicant_country: "" } })),
  ];
}
