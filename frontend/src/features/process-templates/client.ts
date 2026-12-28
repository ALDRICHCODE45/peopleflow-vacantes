import "server-only";
import { call, noContent } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";
import { templateListSchema, templateSchema, type Template, type TemplateList } from "./definition";
import { vacancyTemplateSchema, type VacancyTemplate } from "./model";

export const getTemplates = (token: string): Promise<Result<TemplateList>> =>
  call(token, "process-templates", [], templateListSchema);

/** 201, or 200 when the same id is sent again: a second press never makes another one. */
export const createTemplate = (token: string, id: string, name: string, definition: object): Promise<Result<Template>> =>
  call(token, "process-templates", [id], templateSchema, { body: { id, name, definition }, status: [200, 201] });

export const changeTemplate = (token: string, id: string, version: number, name: string, definition: object): Promise<Result<Template>> =>
  call(token, `process-templates/${id}`, [id], templateSchema, { method: "PUT", body: { version, name, definition }, status: 200 });

export const archiveTemplate = (token: string, id: string): Promise<Result<null>> =>
  noContent(token, `process-templates/${id}/archive`, "POST");

export const assignTemplateUse = (token: string, clientId: string | null, templateId: string | null): Promise<Result<null>> =>
  noContent(token, "process-template-uses", "PUT", { client_id: clientId, template_id: templateId });

export const getVacancyTemplate = (token: string, vacancy: string): Promise<Result<VacancyTemplate>> =>
  call(token, `job-drafts/${vacancy}/process-template`, [vacancy], vacancyTemplateSchema);
