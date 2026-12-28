import "server-only";
import { call } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";
import { vacancyTemplateSchema, type VacancyTemplate } from "./model";

export const getVacancyTemplate = (token: string, vacancy: string): Promise<Result<VacancyTemplate>> =>
  call(token, `job-drafts/${vacancy}/process-template`, [vacancy], vacancyTemplateSchema);
