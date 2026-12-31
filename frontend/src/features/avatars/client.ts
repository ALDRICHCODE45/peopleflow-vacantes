import "server-only";
import { areIds, call, noContent } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";
import { readBoundedBody } from "@/features/candidate-cvs/bounded-body";
import { facesSchema, mineSchema, type Choice, type Faces, type Mine } from "./model";

/** The most a picture of 256 × 256 may weigh (contract A5). */
const MAX_PICTURE = 400_000;

export const getFaces = (token: string): Promise<Result<Faces>> => call(token, "avatars", [], facesSchema);
export const putAvatar = (token: string, choice: Choice): Promise<Result<Mine>> => call(token, "avatar", [], mineSchema, { method: "PUT", body: choice, status: 200 });
export const deleteAvatar = (token: string): Promise<Result<null>> => noContent(token, "avatar", "DELETE");

/** The picture somebody made, with its version; null when there is none for this person. */
export async function getPicture(token: string, userId: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; version: string } | null> {
  if (!token.trim() || !areIds([userId])) return null;
  const { serverEnv } = await import("@/lib/env/server"), signal = AbortSignal.timeout(serverEnv.apiTimeoutMs);
  const answer = await fetch(new URL(`/v2/me/company/avatars/${userId}/picture`, serverEnv.apiBaseUrl), { headers: { authorization: `Bearer ${token.trim()}` }, cache: "no-store", redirect: "error", signal });
  if (answer.status !== 200 || answer.headers.get("content-type") !== "image/png") { void answer.body?.cancel().catch(() => {}); return null; }
  return { bytes: await readBoundedBody(answer.body, MAX_PICTURE, signal), version: (answer.headers.get("etag") ?? "").replaceAll('"', "") };
}
