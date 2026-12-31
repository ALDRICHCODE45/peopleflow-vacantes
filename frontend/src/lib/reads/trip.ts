"use server";
import { withOneSession } from "@/lib/auth/action-session";
import { MOST_READS, type Landed, type Reading } from "./model";

/**
 * Many readings in one trip. They arrive as references to Server Actions, that anybody could already call one by one: each
 * one checks its own session, arguments and permissions, and this adds none.
 */
export async function readTogether(readings: readonly Reading[]): Promise<Landed[]> {
  if (!Array.isArray(readings) || readings.length > MOST_READS) throw new Error("too many readings");
  return withOneSession(() => Promise.all(readings.map(async ({ action, args }): Promise<Landed> => {
    try {
      return { ok: true, value: await action(...args) };
    } catch {
      // Whoever asked for it is told as when it failed alone; the others arrive.
      return { ok: false };
    }
  })));
}
