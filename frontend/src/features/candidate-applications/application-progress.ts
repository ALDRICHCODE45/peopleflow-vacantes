import { z } from "zod";

/**
 * What a candidate had filled in when the page went away (the session expired,
 * a reload, the way through sign-in). Tab-scoped session storage, one vacancy at
 * a time, bound to the account that wrote it. Submitting and signing out remove it.
 */
export const APPLICATION_PROGRESS_KEY = "peopleflow.apply.progress";

const progressSchema = z.object({
  userId: z.string(), jobId: z.string(), revision: z.string(),
  step: z.enum(["Datos", "CV", "Preguntas", "Resumen"]),
  cvId: z.string(), answers: z.record(z.string(), z.string()),
});
export type ApplicationProgress = z.infer<typeof progressSchema>;

export function saveApplicationProgress(progress: ApplicationProgress): void {
  try { window.sessionStorage.setItem(APPLICATION_PROGRESS_KEY, JSON.stringify(progress)); } catch { /* Storage disabled or full: the form still works. */ }
}

export function clearApplicationProgress(): void {
  try { if (window.sessionStorage.getItem(APPLICATION_PROGRESS_KEY) !== null) window.sessionStorage.removeItem(APPLICATION_PROGRESS_KEY); } catch { /* Storage disabled: nothing was kept. */ }
}

/** This account's progress on this vacancy. Another account's, or an unreadable one, is removed. */
export function readApplicationProgress(userId: string, jobId: string): ApplicationProgress | null {
  try {
    const stored = window.sessionStorage.getItem(APPLICATION_PROGRESS_KEY);
    if (stored === null) return null;
    const progress = progressSchema.parse(JSON.parse(stored));
    if (progress.userId === userId) return progress.jobId === jobId ? progress : null;
  } catch { /* Unreadable: removed below. */ }
  clearApplicationProgress();
  return null;
}
