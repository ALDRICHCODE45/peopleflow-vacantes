import { interviewSchema, type Interview, type Part } from "./model";

/** What the page asks to this app's own routes; the secret travels in a cookie it cannot read. */
export type Decline = { sequence: number; days: string[]; part: Part | null; note: string | null; leaves_process: boolean };
export type Outcome = { ok: true; data: Interview } | { ok: false; code: string };

const TIMEOUT_MS = 15_000;

async function call(link: string, what: "now" | "confirm" | "decline", body?: object): Promise<Outcome> {
  try {
    const response = await fetch(`/entrevista/api/${link}/${what}`, {
      method: body ? "POST" : "GET", cache: "no-store", credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
    });
    const value: unknown = await response.json();
    if (!response.ok) return { ok: false, code: (value as { code?: string } | null)?.code ?? "unavailable" };
    return { ok: true, data: interviewSchema.parse(value) };
  } catch (error) {
    // `fetch` rejects with a TypeError when nothing reached the server; everything else had an answer, or was cut.
    return { ok: false, code: error instanceof TypeError || (error as Error)?.name === "TimeoutError" ? "network" : "unavailable" };
  }
}

export const refresh = (link: string) => call(link, "now");
export const confirm = (link: string, sequence: number) => call(link, "confirm", { sequence });
export const decline = (link: string, answer: Decline) => call(link, "decline", answer);
export const calendarPath = (link: string) => `/entrevista/api/${link}/calendar`;
