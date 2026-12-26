"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import { bringBack, getInbox, getInboxCount, snooze } from "./client";
import type { Asked } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadInboxAction(asked: Asked) { return signedIn(token => getInbox(token, asked)); }
export async function countInboxAction() { return signedIn(getInboxCount); }
export async function snoozeAction(item: string, until: string) { return signedIn(token => snooze(token, item, until)); }
export async function bringBackAction(item: string) { return signedIn(token => bringBack(token, item)); }
