"use client";

import { createContext, useContext } from "react";
import { VacancyOrigin, type OriginParts } from "@/features/process-templates/pick/save-as-template";
import type { Requester } from "@/features/process-templates/pick/vacancy-template";

export type VacancyOriginData = { vacancy: string; title: string; client: Requester };
export const VacancyOriginContext = createContext<VacancyOriginData | null>(null);

/** Which template the process started from, and the way to make one of it: `place` puts each in the title of the section. */
export function ProcessOrigin({ place }: { place: OriginParts }) {
  const ctx = useContext(VacancyOriginContext);
  return ctx ? <VacancyOrigin vacancy={ctx.vacancy} title={ctx.title} client={ctx.client} place={place} /> : place(null, null);
}
