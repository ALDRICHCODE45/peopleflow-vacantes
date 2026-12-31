/** What one trip carries at most: a screen asks for ten or so. */
export const MOST_READS = 20;
export interface Reading { action: (...args: never[]) => Promise<unknown>; args: never[] }
export type Landed = { ok: true; value: unknown } | { ok: false };
