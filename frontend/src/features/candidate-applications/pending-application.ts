/**
 * S5: which vacancy a visitor left from the apply gate («Crear perfil y
 * continuar» / «Ya tengo perfil · Ingresar»), so that coming back as a
 * candidate to a vacancy that closed meanwhile says so («Esta vacante cerró
 * mientras creabas tu perfil.»). Tab-scoped session storage, only an id (no
 * personal data), read once by the first candidate arrival on that vacancy.
 */
export const PENDING_APPLICATION_KEY = "peopleflow.apply.pendingVacancy";

export function rememberPendingApplication(jobId: string): void {
  try { window.sessionStorage.setItem(PENDING_APPLICATION_KEY, jobId); } catch { /* Storage disabled: the usual closed card. */ }
}

/** True when the person left the gate of this vacancy; forgets it either way once read. */
export function takePendingApplication(jobId: string): boolean {
  try {
    const pending = window.sessionStorage.getItem(PENDING_APPLICATION_KEY);
    if (pending === null) return false;
    window.sessionStorage.removeItem(PENDING_APPLICATION_KEY);
    return pending.toLowerCase() === jobId.toLowerCase();
  } catch {
    return false;
  }
}
