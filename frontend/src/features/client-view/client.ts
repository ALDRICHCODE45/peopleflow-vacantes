import "server-only";
import { areIds, call, invalid, noContent } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";
import { vacancyTemplateSchema, type VacancyTemplate } from "@/features/process-templates/model";
import { clientViewSchema, type ClientView } from "./model";

export const getClientView = (token: string, vacancy: string): Promise<Result<ClientView>> =>
  call(token, `job-drafts/${vacancy}/client`, [vacancy], clientViewSchema);

export const setContactSees = (token: string, vacancy: string, contact: string, sees: boolean): Promise<Result<null>> =>
  areIds([vacancy, contact]) ? noContent(token, `job-drafts/${vacancy}/client/contacts/${contact}`, "PUT", { sees }) : Promise.resolve(invalid);

export const changeClientView = (token: string, vacancy: string, body: { version: number; progress: boolean; people: boolean; agreements: boolean; documents: boolean; times: boolean }): Promise<Result<VacancyTemplate>> =>
  call(token, `job-drafts/${vacancy}/client-view`, [vacancy], vacancyTemplateSchema, { method: "PUT", body, status: 200 });
