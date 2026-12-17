"use server";

import { getActionAccessToken } from "@/lib/auth/action-session";
import { getVacancyPermissions, type VacancyPermissionsResult } from "./vacancy-permissions-client";

/** The recruiter's session token stays on the server; the browser only learns which of the asked ids it may manage. */
export async function loadVacancyPermissionsAction(ids: string[]): Promise<VacancyPermissionsResult> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return { ok: false };
    return await getVacancyPermissions({ token, ids });
  } catch {
    return { ok: false };
  }
}
