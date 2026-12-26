"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import { createRequesterAction } from "@/features/jobs/drafts/requesters/actions";
import { createContact, editContact, getClients, getContacts, removeContact } from "./client";
import type { Client, ClientKind, ContactBody, ContactEdit, Result } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadClientsAction() { return signedIn(getClients); }
export async function loadContactsAction(client: string) { return signedIn(token => getContacts(token, client)); }
export async function createContactAction(client: string, body: ContactBody) { return signedIn(token => createContact(token, client, body)); }
export async function editContactAction(client: string, contact: string, body: ContactEdit) { return signedIn(token => editContact(token, client, contact, body)); }
export async function removeContactAction(client: string, contact: string) { return signedIn(token => removeContact(token, client, contact)); }

/** The same catalog the vacancy form writes to. */
export async function addClientAction(kind: ClientKind, name: string): Promise<Result<Client>> {
  try {
    const result = await createRequesterAction({ kind, name });
    if (result.ok) return { ok: true, data: { id: result.requester.id, kind: result.requester.kind, name: result.requester.name, active_contacts: 0 } };
    return { ok: false, code: result.reason, reference: result.reference };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}
