import { NextResponse } from "next/server";
import { cookieOptions, LINK_COOKIE, TOKEN_PATTERN } from "@/features/client-portal/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The link of the email. It only moves the token from the address to a cookie: a mail filter that opens the link
 * spends nothing. A malformed link must not clear the one that was already there.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Relative on purpose: behind the host's proxy `request.url` is not the public address.
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: "/portal", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" },
  });
  if (TOKEN_PATTERN.test(token)) response.cookies.set(LINK_COOKIE, token, cookieOptions);
  return response;
}
