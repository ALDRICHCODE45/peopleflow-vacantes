import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { BodyTooLarge, readBoundedBody } from "@/features/candidate-cvs/bounded-body";
import { newSessionSchema } from "./model";
import { cookieOptions, LINK_COOKIE, portalRequest, SESSION_COOKIE, TOKEN_PATTERN } from "./server";
import { isSameOriginRequest } from "@/lib/http/same-origin";

/**
 * What the browser of a contact may ask, relayed to the API with their session (client-approval-v1 §6.1). The browser
 * never learns the address of the API nor either token.
 */
const MAX_BODY_BYTES = 16 * 1024;
const MAX_FORM_BYTES = 2 * 1024;
export const REMINDERS_PAGE = "/portal/recordatorios";
const FILE_TIMEOUT_MS = 60_000;
const PRIVATE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Everything the browser may ask for. Any other path or method does not exist. */
const ALLOWED: Readonly<Record<string, RegExp>> = {
  GET: new RegExp(`^(interviews|batches/${ID}/submissions|submissions/${ID}(/cv)?)$`),
  PUT: new RegExp(`^(batches/${ID}/closing|submissions/${ID}/answer)$`),
  POST: new RegExp(`^(submissions/${ID}/messages|interviews/${ID}/(confirm|decline))$`),
};

const refuse = (status: number, code: string) => NextResponse.json({ code }, { status, headers: PRIVATE });
const go = (location: string) => new NextResponse(null, { status: 303, headers: { ...PRIVATE, Location: location } });

export async function relay(request: Request, path: string): Promise<Response> {
  if (request.method === "POST" && path === "enter") return enter(request);
  if (request.method === "POST" && path === "leave") return leave(request);
  if (request.method === "POST" && path === "renew") return renew(request);
  if (request.method === "POST" && path === "reminders") return stopReminders(request);
  if (!ALLOWED[request.method]?.test(path)) return refuse(404, "not_found");
  if (!isSameOriginRequest(request)) return refuse(403, "forbidden");
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!session || !TOKEN_PATTERN.test(session)) return refuse(401, "unauthenticated");
  let body: string | undefined;
  if (request.method !== "GET") {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return refuse(415, "invalid_request");
    try {
      body = new TextDecoder().decode(request.body ? await readBoundedBody(request.body, MAX_BODY_BYTES) : new Uint8Array());
    } catch (error) {
      return error instanceof BodyTooLarge ? refuse(413, "payload_too_large") : refuse(400, "invalid_request");
    }
  }
  const target = await portalRequest(`/${path}`, { session }, request.headers);
  if (body !== undefined) target.headers.set("content-type", "application/json");
  const isFile = path.endsWith("/cv");
  let answer: Response;
  try {
    answer = await fetch(target.url, { method: request.method, headers: target.headers, body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(isFile ? FILE_TIMEOUT_MS : target.timeoutMs) });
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
  if (!isFile) return new NextResponse(await answer.text(), { status: answer.status, headers: { ...PRIVATE, "Content-Type": "application/json" } });
  const kept = new Headers(PRIVATE);
  for (const name of ["content-type", "content-disposition", "content-length"]) {
    const value = answer.headers.get(name);
    if (value) kept.set(name, value);
  }
  kept.set("X-Content-Type-Options", "nosniff");
  // The file was made by somebody else: opened on its own it cannot run anything here.
  kept.set("Content-Security-Policy", "default-src 'none'; sandbox");
  return new NextResponse(answer.body, { status: 200, headers: kept });
}

/** «Ver a los candidatos»: a plain form, so it works before (or without) the page's scripts. */
async function enter(request: Request) {
  if (!isSameOriginRequest(request)) return refuse(403, "forbidden");
  const link = (await cookies()).get(LINK_COOKIE)?.value;
  if (!link || !TOKEN_PATTERN.test(link)) return go("/portal");
  const target = await portalRequest("/entry", { link }, request.headers);
  try {
    const answer = await fetch(target.url, { method: "POST", headers: target.headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(target.timeoutMs) });
    // Used, expired, unknown or too many attempts: the entry page reads the link again and says which.
    if ([404, 409, 429].includes(answer.status)) return go("/portal");
    if (answer.status !== 201) return go("/portal?error=1");
    const session = newSessionSchema.parse(await answer.json());
    const response = go(`/portal/envios/${session.batch_id}`);
    response.cookies.set(SESSION_COOKIE, session.session_token, { ...cookieOptions, expires: new Date(session.expires_at) });
    response.cookies.set(LINK_COOKIE, "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch {
    return go("/portal?error=1");
  }
}

/**
 * «Mandarme un enlace nuevo»: for the link this device holds or for a typed address. The page says the same whether or
 * not there was anybody to send it to.
 */
async function renew(request: Request) {
  if (!isSameOriginRequest(request)) return refuse(403, "forbidden");
  let email = "";
  try {
    if (request.body) email = new URLSearchParams(new TextDecoder().decode(await readBoundedBody(request.body, MAX_FORM_BYTES))).get("email")?.trim() ?? "";
  } catch { return go("/portal?error=correo"); }
  const link = (await cookies()).get(LINK_COOKIE)?.value;
  const known = !email && link && TOKEN_PATTERN.test(link) ? link : undefined;
  if (!known && !email) return go("/portal?error=correo");
  const target = await portalRequest("/renew", { link: known }, request.headers);
  if (!known) target.headers.set("content-type", "application/json");
  try {
    const answer = await fetch(target.url, { method: "POST", headers: target.headers, body: known ? undefined : JSON.stringify({ email }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(target.timeoutMs) });
    return go(answer.ok ? `/portal?enviado=${known ? "enlace" : "correo"}` : answer.status === 429 ? "/portal?error=espera" : answer.status === 400 ? "/portal?error=correo" : "/portal?error=enlace");
  } catch {
    return go("/portal?error=enlace");
  }
}

/** From the page of the email's footer. */
async function stopReminders(request: Request) {
  if (!isSameOriginRequest(request)) return refuse(403, "forbidden");
  const link = (await cookies()).get(LINK_COOKIE)?.value;
  if (!link || !TOKEN_PATTERN.test(link)) return go(REMINDERS_PAGE);
  const status = await askToStopReminders(link, request.headers);
  return go(status === 204 ? `${REMINDERS_PAGE}?listo=1` : status === 404 ? `${REMINDERS_PAGE}?error=enlace` : `${REMINDERS_PAGE}?error=1`);
}

/** The status of the API, or 504. Also what a mail program calls on its own (RFC 8058), with the link in the address. */
export async function askToStopReminders(link: string, incoming: Headers): Promise<number> {
  const target = await portalRequest("/reminders/stop", { link }, incoming);
  return fetch(target.url, { method: "POST", headers: target.headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(target.timeoutMs) }).then(answer => answer.status, () => 504);
}

/** Leaving always forgets the link and the session on this device, even when the API does not answer. */
async function leave(request: Request) {
  if (!isSameOriginRequest(request)) return refuse(403, "forbidden");
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (session && TOKEN_PATTERN.test(session)) {
    const target = await portalRequest("/logout", { session }, request.headers);
    await fetch(target.url, { method: "POST", headers: target.headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(target.timeoutMs) }).catch(() => null);
  }
  const response = go("/portal?salir=1");
  for (const name of [SESSION_COOKIE, LINK_COOKIE]) response.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  return response;
}
