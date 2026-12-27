import { NextResponse } from "next/server";
import { TOKEN_PATTERN } from "@/features/client-portal/server";
import { cookieName, cookieOptions, linkId } from "@/features/interview-guest/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The link of the email. It moves the secret from the address to a cookie and answers nothing: a mail filter that opens
 * «Confirmo» on its own confirms nobody.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const good = TOKEN_PATTERN.test(token);
  const wish = new URL(request.url).searchParams.get("respuesta");
  const search = good ? new URLSearchParams({ enlace: linkId(token), ...(wish === "si" || wish === "no" ? { respuesta: wish } : {}) }) : new URLSearchParams({ enlace: "x" });
  // Relative on purpose: behind the host's proxy `request.url` is not the public address.
  const response = new NextResponse(null, { status: 303, headers: { Location: `/entrevista?${search}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
  if (good) response.cookies.set(cookieName(linkId(token)), token, cookieOptions);
  return response;
}
