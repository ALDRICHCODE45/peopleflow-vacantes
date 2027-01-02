"use client";
import { ANY, Choice, withChosen, type Option } from "../choice";
import type { RecruiterOption, RequesterOption } from "../metrics-filters";
import { personName, requesterLabel } from "../model";
import { NO_REQUESTER } from "../url-state";
import type { ProcessReport } from "./model";
import { EVERY_PROCESS, WITHOUT_TEMPLATE, type ProcessFilters as Filters } from "./query";
import { EVERY_PROCESS_NAME, processName } from "./words";

/** The process first, which is what the page is about; then whose, by whom and which vacancy. Where they do not fit they move sideways. */
export function ProcessFilters({ filters, template, choices, recruiters, requesters, main = true, kinds = false, onChange }: {
  filters: Filters; template?: string; choices?: { processes: ProcessReport["choices"]["processes"]; vacancies?: ProcessReport["choices"]["vacancies"] };
  /** The page is about one process; otherwise it is one filter more, and there is no choice of vacancy. */
  main?: boolean;
  /** Also all the clients, or all the areas of the company, without choosing one. */
  kinds?: boolean; recruiters: RecruiterOption[]; requesters: RequesterOption[]; onChange: (patch: Partial<Filters>) => void;
}) {
  const processes: Option[] = (choices?.processes ?? []).map(process => ({ value: process.template_id ?? WITHOUT_TEMPLATE, label: processName(process), ...(process.template_id ? {} : { hint: "Las que configuraste a mano" }) }));
  const requester = filters.requester_kind ? `${filters.requester_kind}:${filters.requester_id ?? "*"}` : filters.requester_id ?? ANY;
  const people: Option[] = [{ value: ANY, label: "Todo tu equipo" }, ...recruiters.map(person => ({ value: person.user_id, label: personName(person), ...(person.former_member ? { hint: "Ya no está en tu equipo" } : {}) }))];
  const clients: Option[] = [{ value: ANY, label: "Todos tus clientes y áreas" }, ...(kinds ? [{ value: "client:*", label: "Todos los clientes" }, { value: "internal_area:*", label: "Todas las áreas" }] : []), ...requesters.map(one => ({ value: `${one.kind}:${one.id ?? NO_REQUESTER}`, label: requesterLabel(one), hint: one.kind === "client" ? "Cliente" : "Área interna" }))];
  const vacancies: Option[] = [{ value: ANY, label: "Todas las vacantes" }, ...(choices?.vacancies ?? []).map(vacancy => ({ value: vacancy.id, label: vacancy.title.trim() || "Vacante sin título", hint: [vacancy.requester && requesterLabel(vacancy.requester), vacancy.open ? null : "Cerrada"].filter(Boolean).join(" · ") || undefined }))];
  return <div role="group" aria-label="Filtros" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] @2xl/main:mx-0 @2xl/main:flex-wrap @2xl/main:overflow-visible @2xl/main:px-0">
    {main ? template && <Choice label="Proceso" search="Buscar un proceso" strong value={template} options={withChosen([...processes, { value: EVERY_PROCESS, label: EVERY_PROCESS_NAME }], template, "Otro proceso")} onChange={value => onChange({ template: value, vacancy_id: undefined })} />
      : <Choice label="Proceso" search="Buscar un proceso" value={template ?? ANY} options={withChosen([{ value: ANY, label: EVERY_PROCESS_NAME }, ...processes], template ?? ANY, "Otro proceso")} onChange={value => onChange({ template: value === ANY ? undefined : value })} />}
    <Choice label="Cliente o área" search="Buscar un cliente o un área" value={requester} options={withChosen(clients, requester, requester.endsWith(":*") ? (requester.startsWith("client") ? "Todos los clientes" : "Todas las áreas") : requester === NO_REQUESTER ? "Sin solicitante" : "Un cliente o área")} onChange={value => {
      const [kind, id] = value.split(":") as ["client" | "internal_area", string | undefined];
      onChange({ vacancy_id: undefined, requester_kind: id ? kind : undefined, requester_id: id === "*" ? undefined : id });
    }} />
    <Choice label="Reclutador" search="Buscar a una persona" value={filters.recruiter_id ?? ANY} options={withChosen(people, filters.recruiter_id ?? ANY, "Una persona de tu equipo")} onChange={value => onChange({ vacancy_id: undefined, recruiter_id: value === ANY ? undefined : value })} />
    {main && <Choice label="Vacante" search="Buscar una vacante" value={filters.vacancy_id ?? ANY} options={withChosen(vacancies, filters.vacancy_id ?? ANY, "Una vacante")} onChange={value => onChange({ vacancy_id: value === ANY ? undefined : value })} />}
  </div>;
}
