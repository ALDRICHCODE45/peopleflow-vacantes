import { NextResponse, type NextRequest } from "next/server";
import { isValidJobId } from "./features/jobs/jobId";
import { buildJobsUrl, isCanonicalJobsQuery, parseJobsQuery } from "./features/jobs/url";

/** Employer auth screens that may carry an invitation link in `callbackUrl` (S6f) until the person signs in. */
const INVITATION_CARRIERS = new Set(["/empresa/login", "/empresa/registro", "/empresa/verificar", "/empresa/recuperar"]);

/**
 * Next's own header for a response no cache may keep. The board's not-found page is prerendered (the `(candidato)` group
 * layout reads no request data, odd/tasks/public-board-chrome.md S7), so without it Next would send `s-maxage=31536000` and
 * the CDN would keep that 404 until the next deploy.
 */
const NOT_SHARED = "private, no-cache, no-store, max-age=0, must-revalidate";

/** Decide URL-only outcomes before loading boundaries can commit a 200 shell. */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/empresa/invitacion" || pathname.startsWith("/empresa/invitacion/") || pathname === "/notificaciones/baja" || INVITATION_CARRIERS.has(pathname)) {
    // The invitation token lives in this URL until the page accepts it (and in the auth screens' `callbackUrl` on the
    // way there, S6f), and the email unsubscribe token (`/notificaciones/baja?token=`, notifications-v2 Q4) for as long
    // as the landing is open: no Referer may carry either to another request, and no cache may keep the page
    // (stakeholder-metrics-v1 §1.3).
    const response = NextResponse.next();
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  if (pathname === "/vacante-no-encontrada") {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", NOT_SHARED);
    return response;
  }
  if (pathname === "/vacantes") {
    if (!isCanonicalJobsQuery(search)) {
      // The Location carries the request's scheme and host, so the CDN must not share it (S7).
      const response = NextResponse.redirect(new URL(buildJobsUrl(parseJobsQuery(search)), request.nextUrl), 307);
      response.headers.set("Cache-Control", NOT_SHARED);
      return response;
    }
  } else {
    const match = /^\/vacantes\/([^/]+)(?:\/postular)?$/.exec(pathname);
    if (match && !isValidJobId(match[1])) {
      // Render outside the vacancy loading ancestry: the destination calls
      // notFound before a loading boundary can flush a successful shell.
      const response = NextResponse.rewrite(new URL("/vacante-no-encontrada", request.nextUrl), { status: 404 });
      response.headers.set("Cache-Control", NOT_SHARED);
      return response;
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/vacantes", "/vacantes/:jobId", "/vacantes/:jobId/postular", "/vacante-no-encontrada", "/empresa/invitacion", "/empresa/invitacion/:token", "/notificaciones/baja", "/empresa/login", "/empresa/registro", "/empresa/verificar", "/empresa/recuperar"],
};
