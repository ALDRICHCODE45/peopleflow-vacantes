import "server-only";
import { z } from "zod";
import { call, noContent } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";
import { definitionSchema, templateListSchema, templateSchema, toWire, type Definition, type Template, type TemplateList } from "./definition";
import { impactSchema, processSchema, type Impact, type ProcessBody, type VacancyProcess } from "./vacancy-process/model";
import { vacancyTemplateSchema, type VacancyAutomation, type VacancyTemplate } from "./model";

export const getTemplates = (token: string): Promise<Result<TemplateList>> =>
  call(token, "process-templates", [], templateListSchema);

/** 201, or 200 when the same id is sent again: a second press never makes another one. */
export const createTemplate = (token: string, id: string, name: string, definition: Definition): Promise<Result<Template>> =>
  call(token, "process-templates", [id], templateSchema, { body: { id, name, definition: toWire(definition) }, status: [200, 201] });

export const changeTemplate = (token: string, id: string, version: number, name: string, definition: Definition): Promise<Result<Template>> =>
  call(token, `process-templates/${id}`, [id], templateSchema, { method: "PUT", body: { version, name, definition: toWire(definition) }, status: 200 });

export const archiveTemplate = (token: string, id: string): Promise<Result<null>> =>
  noContent(token, `process-templates/${id}/archive`, "POST");

export const assignTemplateUse = (token: string, clientId: string | null, templateId: string | null): Promise<Result<null>> =>
  noContent(token, "process-template-uses", "PUT", { client_id: clientId, template_id: templateId });

export const getVacancyTemplate = (token: string, vacancy: string): Promise<Result<VacancyTemplate>> =>
  call(token, `job-drafts/${vacancy}/process-template`, [vacancy], vacancyTemplateSchema);

/** Only while it is a draft. The answer is what the vacancy has from now on. */
export const changeVacancyTemplate = (token: string, vacancy: string, template: string): Promise<Result<VacancyTemplate>> =>
  call(token, `job-drafts/${vacancy}/process-template`, [vacancy, template], vacancyTemplateSchema, { method: "PUT", body: { template_id: template }, status: 200 });

export const getAsTemplate = (token: string, vacancy: string): Promise<Result<{ definition: Definition }>> =>
  call(token, `job-drafts/${vacancy}/as-template`, [vacancy], z.object({ definition: definitionSchema }));

/** Only in that vacancy. The answer is what it has from now on. */
export const adjustAutomation = (token: string, vacancy: string, stageId: string, kind: VacancyAutomation["kind"], body: { version: number; enabled: boolean; mode?: "auto" | "propose" }): Promise<Result<VacancyTemplate>> =>
  call(token, `job-drafts/${vacancy}/automations/${stageId}/${kind}`, [vacancy, stageId], vacancyTemplateSchema, { method: "PUT", body, status: 200 });

/** The whole process of a vacancy (vacancy-process-v1). */
export const getProcess = (token: string, vacancy: string): Promise<Result<VacancyProcess>> =>
  call(token, `job-drafts/${vacancy}/process`, [vacancy], processSchema);
/** Whom it would touch. It writes nothing. */
export const previewProcess = (token: string, vacancy: string, body: ProcessBody): Promise<Result<Impact>> =>
  call(token, `job-drafts/${vacancy}/process/preview`, [vacancy], impactSchema, { body, status: 200 });
export const saveProcess = (token: string, vacancy: string, body: ProcessBody): Promise<Result<VacancyProcess>> =>
  call(token, `job-drafts/${vacancy}/process`, [vacancy], processSchema, { method: "PUT", body, status: 200 });
