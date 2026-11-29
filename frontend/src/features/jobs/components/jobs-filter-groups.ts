import { SALARY_AMOUNT_KEYS, SALARY_UNIT_KEYS, MULTI_KEYS, selectedValues, type JobsFilterPatch, type JobsQuery, type JobsQueryKey } from "../url";

/**
 * The four filter groups of the catalog bar (desktop popovers, phone sheet tabs):
 * the same fieldsets the filters always had. Modality is not a group: it is the
 * segmented control at the start of the bar.
 */
export type FilterGroupId = "location" | "conditions" | "salary" | "profile";
export type FilterGroup = { id: FilterGroupId; label: string; description: string; keys: readonly JobsQueryKey[] };

export const FILTER_GROUPS: readonly FilterGroup[] = [
  { id: "location", label: "Ubicación", description: "Estado, municipio y país desde el que postulas.", keys: ["state", "municipality", "applicant_country"] },
  { id: "conditions", label: "Condiciones", description: "Jornada, tipo de contrato y área profesional.", keys: ["work_schedule", "contract_type", "professional_area"] },
  { id: "salary", label: "Salario", description: "Puedes indicar uno o ambos montos. Los límites están incluidos.", keys: [...SALARY_AMOUNT_KEYS, ...SALARY_UNIT_KEYS] },
  { id: "profile", label: "Tu perfil", description: "Muestra vacantes que encajan con lo que sabes hacer.", keys: ["language", "seniority", "years_of_experience", "education_level"] },
];

export function filterGroup(id: FilterGroupId): FilterGroup {
  return FILTER_GROUPS.find(group => group.id === id)!;
}

/** Active values in a group; the salary range counts once, its units never. */
export function groupCount(group: FilterGroup, query: JobsQuery): number {
  if (group.id === "salary") return Number(Boolean(query.salary_min || query.salary_max));
  return group.keys.reduce((total, key) => total + selectedValues(query[key]).filter(Boolean).length, 0);
}

/** Every value in the four groups (the phone «Filtros (n)» trigger and the sheet). */
export function groupsCount(query: JobsQuery): number {
  return FILTER_GROUPS.reduce((total, group) => total + groupCount(group, query), 0);
}

/** «Ubicación, 1 activo» / «Tu perfil, 3 activos» / «Salario». */
export function groupButtonLabel(group: FilterGroup, count: number): string {
  return count ? `${group.label}, ${count} ${count === 1 ? "activo" : "activos"}` : group.label;
}

function clearKeys(keys: readonly JobsQueryKey[]): JobsFilterPatch {
  return Object.fromEntries(keys.map(key => [key, (MULTI_KEYS as readonly string[]).includes(key) ? [] : ""]));
}

export function groupClearPatch(group: FilterGroup): JobsFilterPatch {
  return clearKeys(group.keys);
}

/** The four groups emptied (the phone sheet's «Limpiar»): modality, search and sort stay. */
export const CLEAR_GROUPS: JobsFilterPatch = clearKeys(FILTER_GROUPS.flatMap(group => group.keys));

/** «Limpiar todo»: every filter, modality included; never the search, the sort or the page size. */
export const CLEAR_ALL_FILTERS: JobsFilterPatch = { ...CLEAR_GROUPS, work_mode: [] };

/** Which group owns a field (to show the sheet tab of an invalid value). */
export function groupOfKey(key: string): FilterGroupId | undefined {
  return FILTER_GROUPS.find(group => (group.keys as readonly string[]).includes(key))?.id;
}
