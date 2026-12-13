import { PROFESSIONAL_AREA_OPTIONS } from "@/features/jobs/drafts/ui/draft-labels";
import type { PROFESSIONAL_AREAS } from "@/features/jobs/drafts/scalars";
import type { PublicJobItem } from "@/features/jobs/types";
import { areaSource, type ICONS, type SiteBlockV2 } from "../model";

export type ProfessionalArea = (typeof PROFESSIONAL_AREAS)[number];
export type SiteArea = { key: ProfessionalArea; label: string; count: number };

/** Catalog icon shown for an area unless the «Áreas de trabajo» block overrides it. */
export const DEFAULT_AREA_ICONS = {
  technology_systems: "code", engineering: "wrench", product: "package", design_creative: "palette",
  sales_business_development: "trending-up", marketing_communications: "megaphone", administration_finance: "banknote",
  human_resources: "users", operations_production: "factory", logistics_transport: "truck",
  customer_service_support: "headphones", healthcare: "stethoscope", education_training: "graduation-cap",
  legal: "scale", construction_maintenance: "hard-hat", tourism_hospitality_gastronomy: "utensils",
} as const satisfies Record<ProfessionalArea, (typeof ICONS)[number]>;

const collator = new Intl.Collator("es-MX");
/** «Áreas de trabajo» cards come from the published vacancies' `professional_area`
 * (no new data): one per area with at least one vacancy, most vacancies first. */
export function deriveSiteAreas(jobs: readonly PublicJobItem[]): SiteArea[] {
  const counts = new Map<ProfessionalArea, number>();
  for (const job of jobs) if (job.professional_area) counts.set(job.professional_area, (counts.get(job.professional_area) ?? 0) + 1);
  return PROFESSIONAL_AREA_OPTIONS.flatMap(option => {
    const count = counts.get(option.value as ProfessionalArea);
    return count ? [{ key: option.value as ProfessionalArea, label: option.label, count }] : [];
  }).sort((a, b) => b.count - a.count || collator.compare(a.label, b.label));
}

type AreasContent = Extract<SiteBlockV2, { type: "areas" }>["content"];
type AreaItem = NonNullable<AreasContent["items"]>[number];
type AreaIcon = (typeof ICONS)[number];
/** One «Áreas de trabajo» card: the icon is always set (the photo's fallback). */
export type SiteAreaCard = SiteArea & { description: string | null; icon: AreaIcon; photo: AreaItem["photo"] };

const label = (key: ProfessionalArea) => PROFESSIONAL_AREA_OPTIONS.find(option => option.value === key)?.label ?? key;
function jobCounts(jobs: readonly PublicJobItem[]) {
  const counts = new Map<ProfessionalArea, number>();
  for (const job of jobs) if (job.professional_area) counts.set(job.professional_area, (counts.get(job.professional_area) ?? 0) + 1);
  return counts;
}
/** The cards a block shows. Manual: the person's areas in their order, with today's vacancy
 * count (0 included). Vacancies: the published vacancies' areas restyled by the overrides. */
export function siteAreaCards(content: AreasContent, jobs: readonly PublicJobItem[]): SiteAreaCard[] {
  if (areaSource(content) === "manual") {
    const counts = jobCounts(jobs);
    return (content.items ?? []).map(item => ({ key: item.key, label: label(item.key), count: counts.get(item.key) ?? 0, description: item.description, icon: item.icon ?? DEFAULT_AREA_ICONS[item.key], photo: item.photo }));
  }
  const overrides = new Map(content.overrides.map(override => [override.key, override]));
  return deriveSiteAreas(jobs).map(area => {
    const override = overrides.get(area.key);
    return { ...area, description: null, icon: override?.icon ?? DEFAULT_AREA_ICONS[area.key], photo: override?.photo ?? null };
  });
}
/** «Ingresarlas manualmente»: nothing is lost. The areas shown today (same order), then the other
 * customized ones, keep their icon or photo; overrides are emptied (refused in manual mode). */
export function toManualAreas(content: AreasContent, jobs: readonly PublicJobItem[]): AreasContent {
  const overrides = new Map(content.overrides.map(override => [override.key, override]));
  const keys = [...new Set([...deriveSiteAreas(jobs).map(area => area.key), ...content.overrides.map(override => override.key)])];
  const items = keys.map((key): AreaItem => {
    const override = overrides.get(key);
    return override ? { key, description: null, icon: override.icon, photo: override.photo } : { key, description: null, icon: DEFAULT_AREA_ICONS[key], photo: null };
  });
  return { ...content, source: "manual", overrides: [], items };
}
/** «Tomar de las vacantes publicadas»: items are refused in this mode, so they are dropped from the
 * document; each area keeps its icon or photo as an override for when it has vacancies. */
export function toVacancyAreas(content: AreasContent): AreasContent {
  const { items, ...rest } = content;
  return { ...rest, source: "vacancies", overrides: (items ?? []).map(({ key, icon, photo }) => ({ key, icon, photo })) };
}
/** The next area «Agregar área» adds: the first catalog area not in the list, with its catalog icon. */
export function addAreaItem(items: readonly AreaItem[]): AreaItem {
  const key = (PROFESSIONAL_AREA_OPTIONS.find(option => !items.some(item => item.key === option.value)) ?? PROFESSIONAL_AREA_OPTIONS[0]).value as ProfessionalArea;
  return { key, description: null, icon: DEFAULT_AREA_ICONS[key], photo: null };
}
/** The section list row: where the areas come from and what that gives today. */
export function areaSummary(content: AreasContent, jobs: readonly PublicJobItem[]): string {
  if (areaSource(content) === "manual") {
    const count = content.items?.length ?? 0;
    return `Manual · ${count === 0 ? "sin áreas" : count === 1 ? "1 área" : `${count} áreas`}`;
  }
  return siteAreaCards(content, jobs).length === 0 ? "De tus vacantes · vacía" : "De tus vacantes";
}
