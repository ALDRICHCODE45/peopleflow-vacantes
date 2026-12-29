"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import type { VacancyTemplate } from "@/features/process-templates/model";
import { changeClientView, getClientView, setContactSees } from "./client";
import type { ClientView } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadClientViewAction(vacancy: string): Promise<Result<ClientView>> { return signedIn(token => getClientView(token, vacancy)); }
export async function setContactSeesAction(vacancy: string, contact: string, sees: boolean): Promise<Result<null>> { return signedIn(token => setContactSees(token, vacancy, contact, sees)); }
export async function changeClientViewAction(vacancy: string, body: { version: number; progress: boolean; people: boolean; agreements: boolean; documents: boolean; times: boolean }): Promise<Result<VacancyTemplate>> { return signedIn(token => changeClientView(token, vacancy, body)); }
