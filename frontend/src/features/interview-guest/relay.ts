import "server-only";
import { NextResponse } from "next/server";
import { BodyTooLarge, readBoundedBody } from "@/features/candidate-cvs/bounded-body";
import { isSameOriginRequest } from "@/lib/http/same-origin";
import { interviewRequest, readToken } from "./server";

/** What the browser of a guest may ask, relayed with the secret it never sees: `{link id}/{one of these}`. */
const ALLOWED: Readonly<Record<string, readonly string[]>> = { GET: ["now", "calendar"], POST: ["confirm", "decline"] };
const MAX_BODY_BYTES = 8 * 1024;
const PRIVATE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
const refuse = (status: number, code: string) => NextResponse.json({ code }, { status, headers: PRIVATE });

export async function relay(request: Request, path: string[]): Promise<Response> {
  const [id = "", what = ""] = path;
  if (path.length !== 2 || !ALLOWED[request.method]?.includes(what)) return refuse(404, "not_found");
  if (!isSameOriginRequest(request)) return refuse(403, "forbidden");
  const token = await readToken(id);
  if (!token) return refuse(404, "not_found");
  let body: string | undefined;
  if (request.method === "POST") {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return refuse(415, "invalid_request");
    try {
      body = new TextDecoder().decode(request.body ? await readBoundedBody(request.body, MAX_BODY_BYTES) : new Uint8Array());
    } catch (error) {
      return error instanceof BodyTooLarge ? refuse(413, "payload_too_large") : refuse(400, "invalid_request");
    }
  }
  const target = await interviewRequest(what === "now" ? "/" : `/${what}`, token, request.headers);
  if (body !== undefined) target.headers.set("content-type", "application/json");
  let answer: Response;
  try {
    answer = await fetch(target.url, { method: request.method, headers: target.headers, body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(target.timeoutMs) });
  } catch {
    return refuse(504, "unavailable");
  }
  if (!answer.ok) {
    const known = (await answer.json().catch(() => null)) as { code?: unknown } | null;
    const response = refuse(answer.status, typeof known?.code === "string" ? known.code : "unavailable");
    const wait = answer.headers.get("retry-after");
    if (wait) response.headers.set("Retry-After", wait);
    return response;
  }
  const file: Record<string, string> = what === "calendar" ? { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="entrevista.ics"', "X-Content-Type-Options": "nosniff" } : { "Content-Type": "application/json" };
  return new NextResponse(await answer.text(), { status: 200, headers: { ...PRIVATE, ...file } });
}
