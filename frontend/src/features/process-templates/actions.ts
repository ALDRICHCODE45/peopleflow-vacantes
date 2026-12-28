"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import { getVacancyTemplate } from "./client";
import type { VacancyTemplate } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadVacancySettingsAction(vacancy: string): Promise<Result<VacancyTemplate>> { return signedIn(token => getVacancyTemplate(token, vacancy)); }
