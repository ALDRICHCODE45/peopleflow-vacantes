"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import { adjustAutomation, archiveTemplate, assignTemplateUse, changeTemplate, changeVacancyTemplate, createTemplate, getAsTemplate, getProcess, getTemplates, getVacancyTemplate, previewProcess, saveProcess } from "./client";
import type { Definition, Template, TemplateList } from "./definition";
import type { Impact, ProcessBody, VacancyProcess } from "./vacancy-process/model";
import type { VacancyAutomation, VacancyTemplate } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadTemplatesAction(): Promise<Result<TemplateList>> { return signedIn(getTemplates); }
export async function createTemplateAction(id: string, name: string, definition: Definition): Promise<Result<Template>> { return signedIn(token => createTemplate(token, id, name, definition)); }
export async function changeTemplateAction(id: string, version: number, name: string, definition: Definition): Promise<Result<Template>> { return signedIn(token => changeTemplate(token, id, version, name, definition)); }
export async function archiveTemplateAction(id: string): Promise<Result<null>> { return signedIn(token => archiveTemplate(token, id)); }
export async function assignTemplateUseAction(clientId: string | null, templateId: string | null): Promise<Result<null>> { return signedIn(token => assignTemplateUse(token, clientId, templateId)); }
export async function loadVacancySettingsAction(vacancy: string): Promise<Result<VacancyTemplate>> { return signedIn(token => getVacancyTemplate(token, vacancy)); }
export async function changeVacancyTemplateAction(vacancy: string, template: string): Promise<Result<VacancyTemplate>> { return signedIn(token => changeVacancyTemplate(token, vacancy, template)); }
export async function loadAsTemplateAction(vacancy: string): Promise<Result<{ definition: Definition }>> { return signedIn(token => getAsTemplate(token, vacancy)); }
export async function adjustAutomationAction(vacancy: string, stageId: string, kind: VacancyAutomation["kind"], body: { version: number; enabled: boolean; mode?: "auto" | "propose" }): Promise<Result<VacancyTemplate>> { return signedIn(token => adjustAutomation(token, vacancy, stageId, kind, body)); }
export async function loadProcessAction(vacancy: string): Promise<Result<VacancyProcess>> { return signedIn(token => getProcess(token, vacancy)); }
export async function previewProcessAction(vacancy: string, body: ProcessBody): Promise<Result<Impact>> { return signedIn(token => previewProcess(token, vacancy, body)); }
export async function saveProcessAction(vacancy: string, body: ProcessBody): Promise<Result<VacancyProcess>> { return signedIn(token => saveProcess(token, vacancy, body)); }
