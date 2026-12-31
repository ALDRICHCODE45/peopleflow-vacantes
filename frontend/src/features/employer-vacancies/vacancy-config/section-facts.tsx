"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { loadAnswererAction } from "@/features/approvals/actions";
import { loadDraftDeliveryAction } from "@/features/jobs/drafts/pipeline/delivery-actions";
import type { Delivery } from "@/features/jobs/drafts/pipeline/delivery-model";
import { loadAsTemplateAction } from "@/features/process-templates/actions";
import { ruleOf } from "@/features/process-templates/automations";
import type { Definition } from "@/features/process-templates/definition";
import { loadTeamAction } from "@/features/vacancy-team/actions";
import { useNews } from "@/lib/news";
import type { VacancyConfigSectionSlug } from "./sections";
import { together } from "@/lib/reads/together";

export type SectionFacts = Partial<Record<VacancyConfigSectionSlug, string>>;

const SectionFactsContext = createContext<SectionFacts>({}), RefreshContext = createContext<() => void>(() => {});
export function useSectionFacts(): SectionFacts { return useContext(SectionFactsContext); }
/** To be called by a section when it saved something that its card says. */
export function useRefreshFacts(): () => void { return useContext(RefreshContext); }
/** The same, for whatever keeps a version of what it has: when it is another one, something was saved. */
export function useFactsOf(version: string | number | undefined): void {
  const refresh = useRefreshFacts(), told = useRef(version);
  useEffect(() => { if (told.current === version) return; const first = told.current === undefined; told.current = version; if (!first) refresh(); }, [version, refresh]);
}
export function SectionFactsProvider({ value, refresh, children }: { value: SectionFacts; refresh: () => void; children: ReactNode }) {
  return <RefreshContext.Provider value={refresh}><SectionFactsContext.Provider value={value}>{children}</SectionFactsContext.Provider></RefreshContext.Provider>;
}

function firstName(name: string): string { return name.split(" ")[0]; }

function formatShortDate(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(".", "");
}

const lost = () => null;
const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What each section has today, in a line. What could not be read says nothing: its card keeps the text that is always true. */
export function useSectionFactsLoader(vacancyId: string, enabled: boolean, section: string | null): { facts: SectionFacts; refresh: () => void } {
  const [facts, setFacts] = useState<SectionFacts>({}), [attempt, setAttempt] = useState(0), refresh = useCallback(() => setAttempt(count => count + 1), []);
  useNews(refresh);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void Promise.all([together(loadAsTemplateAction, vacancyId).catch(lost), together(loadDraftDeliveryAction, vacancyId).catch(lost), together(loadTeamAction, vacancyId).catch(lost), together(loadAnswererAction, vacancyId).catch(lost)]).then(([template, delivery, team, answerer]) => {
      if (live) setFacts({ ...factsOfProcess(template?.ok ? template.data.definition : null), entrega: delivery?.ok ? factOfDelivery(delivery.delivery) : undefined,
        personas: team?.ok ? factOfTeam(team.data, template?.ok && template.data.definition.columns.some(column => column.approval) && answerer?.ok ? answerer.data.approver?.full_name : undefined) : undefined });
    });
    return () => { live = false; };
    // Also on changing section: what was saved in the one before may have changed its line.
  }, [vacancyId, enabled, attempt, section]);
  return { facts, refresh };
}

export function factsOfProcess(definition: Definition | null): SectionFacts {
  if (!definition) return {};
  const alone = definition.columns.filter(column => ruleOf(definition, column)?.mode === "auto").length, criteria = definition.checklist.length;
  return { proceso: `${counted(definition.columns.length, "columna", "columnas")}${alone > 0 ? `, ${counted(alone, "avanza sola", "avanzan solas")}` : ""}`,
    evaluacion: `${criteria > 0 ? counted(criteria, "requisito", "requisitos") : "Sin requisitos"}, ${definition.columns.some(column => column.psychometric) ? "con" : "sin"} prueba` };
}
export function factOfDelivery({ targetQuantity, commitmentDate }: Pick<Delivery, "targetQuantity" | "commitmentDate">): string {
  if (!commitmentDate) return "Todavía sin fecha";
  return targetQuantity === null ? `Para el ${formatShortDate(commitmentDate)}` : `${counted(targetQuantity, "candidato", "candidatos")} para el ${formatShortDate(commitmentDate)}`;
}
export function factOfTeam(team: { mode: string; members: readonly { function: string; user: { name: string } }[] }, approver?: string): string | undefined {
  const who = team.members.find(member => member.function === "responsible"), carried = team.mode === "shared" ? "La llevan entre todos" : who ? `${firstName(who.user.name)} la lleva` : null;
  return [carried, approver && `${firstName(approver)} decide`].filter(Boolean).join(", ") || undefined;
}
