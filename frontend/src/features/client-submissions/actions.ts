"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import { createContact, getContacts, getMessages, getOverview, getPreview, postMessage, sendBatch, undoAdvance, withdraw } from "./client";
import type { ContactBody, Result, SendBody } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadOverviewAction(vacancy: string) { return signedIn(token => getOverview(token, vacancy)); }
export async function loadPreviewAction(vacancy: string, participations: string[]) { return signedIn(token => getPreview(token, vacancy, participations)); }
export async function loadContactsAction(client: string) { return signedIn(token => getContacts(token, client)); }
export async function createContactAction(client: string, body: ContactBody) { return signedIn(token => createContact(token, client, body)); }
/** Safe to repeat with the same `batch_id` and content: the second one returns what the first one did. */
export async function sendBatchAction(vacancy: string, body: SendBody) { return signedIn(token => sendBatch(token, vacancy, body)); }
export async function withdrawAction(vacancy: string, submission: string) { return signedIn(token => withdraw(token, vacancy, submission)); }
export async function undoAdvanceAction(vacancy: string, submission: string) { return signedIn(token => undoAdvance(token, vacancy, submission)); }
export async function loadMessagesAction(vacancy: string, submission: string) { return signedIn(token => getMessages(token, vacancy, submission)); }
export async function sendMessageAction(vacancy: string, submission: string, body: string) { return signedIn(token => postMessage(token, vacancy, submission, body)); }
