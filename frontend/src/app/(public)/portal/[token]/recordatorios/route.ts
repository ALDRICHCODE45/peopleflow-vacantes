import { NextResponse } from "next/server";
import { askToStopReminders, REMINDERS_PAGE } from "@/features/client-portal/relay";
import { cookieOptions, LINK_COOKIE, TOKEN_PATTERN } from "@/features/client-portal/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PRIVATE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
type Context = { params: Promise<{ token: string }> };

/** «Dejar de recibir recordatorios» in the footer of an email. Opening it changes nothing: the page asks first. */
export async function GET(_request: Request, { params }: Context) {
  const { token } = await params;
  const response = new NextResponse(null, { status: 303, headers: { ...PRIVATE, Location: REMINDERS_PAGE } });
  if (TOKEN_PATTERN.test(token)) response.cookies.set(LINK_COOKIE, token, cookieOptions);
  return response;
}

/** The «cancelar suscripción» button of a mail program (RFC 8058). It has no cookies or origin: the link is the proof. */
export async function POST(request: Request, { params }: Context) {
  const { token } = await params;
  const status = TOKEN_PATTERN.test(token) ? await askToStopReminders(token, request.headers) : 404;
  return new NextResponse(null, { status: status === 204 ? 200 : status, headers: PRIVATE });
}
