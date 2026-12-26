import "server-only";
import { areIds, call, invalid } from "./call";
import { clientPageSchema, contactBodySchema, contactEditSchema, contactListSchema, contactSchema, type Client, type Contact, type Result } from "./model";

const PAGE = 50;
/** A thousand clients; more than that needs a search in the server, not a longer list. */
const MAX_PAGES = 20;

export async function getClients(token: string): Promise<Result<Client[]>> {
  const items: Client[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result: Result<{ items: Client[]; next_cursor: string | null }> = await call(token, `clients?limit=${PAGE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, [], clientPageSchema);
    if (!result.ok) return result;
    items.push(...result.data.items);
    cursor = result.data.next_cursor;
    if (!cursor) break;
  }
  return { ok: true, data: items };
}

export const getContacts = async (token: string, client: string): Promise<Result<Contact[]>> => {
  const result = await call(token, `clients/${client}/contacts`, [client], contactListSchema);
  return result.ok ? { ok: true, data: result.data.items.filter(contact => contact.disabled_at === null) } : result;
};

export const createContact = async (token: string, client: string, body: unknown): Promise<Result<Contact>> => {
  const parsed = contactBodySchema.safeParse(body);
  return parsed.success ? call(token, `clients/${client}/contacts`, [client], contactSchema, { body: parsed.data, status: 201 }) : invalid;
};

export const editContact = async (token: string, client: string, contact: string, body: unknown): Promise<Result<Contact>> => {
  const parsed = contactEditSchema.safeParse(body);
  return parsed.success ? call(token, `clients/${client}/contacts/${contact}`, [client, contact], contactSchema, { method: "PUT", body: parsed.data, status: 200 }) : invalid;
};

/** A bodyless 204, which the JSON transport does not read. Repeating it is safe: the second one finds nobody. */
export async function removeContact(token: string, client: string, contact: string): Promise<Result<null>> {
  if (!token.trim()) return { ok: false, code: "unauthenticated", reference: {} };
  if (!areIds([client, contact])) return invalid;
  const { serverEnv } = await import("@/lib/env/server");
  let answer: Response;
  try {
    answer = await fetch(new URL(`/v2/me/company/clients/${client}/contacts/${contact}`, serverEnv.apiBaseUrl), {
      method: "DELETE", headers: { authorization: `Bearer ${token.trim()}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(serverEnv.apiTimeoutMs),
    });
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
  void answer.body?.cancel().catch(() => {});
  if (answer.status === 204 || answer.status === 404) return { ok: true, data: null };
  return { ok: false, code: answer.status === 401 ? "unauthenticated" : answer.status === 403 ? "forbidden" : answer.status >= 500 ? "uncertain" : "unrecognized", reference: { status: answer.status } };
}
