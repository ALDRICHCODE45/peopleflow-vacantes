import "server-only";
import { call, invalid, noContent } from "@/features/clients/call";
import type { Readable } from "@/lib/api/unknown-keys";
import type { Result } from "@/features/clients/model";
import { countSchema, inboxItemSchema, inboxSchema, MAX_SEARCH, TYPES, VIEWS, type Asked, type Inbox } from "./model";
const INBOX_READABLE: Readable = { list: "items" };

export const getInbox = async (token: string, { view, type, client, search, cursor }: Asked): Promise<Result<Inbox>> => {
  if (!VIEWS.includes(view) || (type && !TYPES.includes(type))) return invalid;
  const query = new URLSearchParams({ view, ...(type ? { type } : {}), ...(search.trim() ? { q: search.trim().slice(0, MAX_SEARCH) } : {}), ...(client ? { client_id: client } : {}), ...(cursor ? { cursor } : {}) });
  return call(token, `inbox?${query}`, client ? [client] : [], inboxSchema, undefined, INBOX_READABLE);
};

export const getInboxCount = (token: string): Promise<Result<{ todo: number }>> => call(token, "inbox/count", [], countSchema);

/** The id is part of the path as it is: its colons need no escaping and the API reads them raw. */
const path = (item: string) => inboxItemSchema.shape.id.safeParse(item).success ? `inbox/${item}/snooze` : null;

export async function snooze(token: string, item: string, until: string): Promise<Result<null>> {
  const to = path(item);
  return to && !Number.isNaN(Date.parse(until)) ? noContent(token, to, "PUT", { until }) : invalid;
}
export async function bringBack(token: string, item: string): Promise<Result<null>> {
  const to = path(item);
  return to ? noContent(token, to, "DELETE") : invalid;
}
