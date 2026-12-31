import { Flag, ListChecks, Users, Workflow } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const VACANCY_CONFIG_SECTIONS = [
  { slug: "proceso", title: "Proceso", fallback: "Columnas y automatizaciones", description: "Lo que cambies aquí es solo de esta vacante." },
  { slug: "entrega", title: "Entrega y plazas", fallback: "Cuántos y para cuándo", description: "A qué te comprometiste y para cuándo." },
  { slug: "evaluacion", title: "Evaluación", fallback: "Checklist y prueba", description: "Con qué mides a tus candidatos." },
  { slug: "personas", title: "Personas", fallback: "Equipo y cliente", description: "Quién la trabaja, quién decide y quién la mira." },
] as const;

export type VacancyConfigSectionSlug = (typeof VACANCY_CONFIG_SECTIONS)[number]["slug"];

export const SECTION_ICONS: Record<VacancyConfigSectionSlug, LucideIcon> = { proceso: Workflow, entrega: Flag, evaluacion: ListChecks, personas: Users };
