import { panelPathForRole } from "@/features/identity/panel-destination";
import { loadSession } from "@/features/identity/session";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";

// The answer depends on the session cookie: never prerendered, never shared.
export const dynamic = "force-dynamic";

/**
 * The app root has no page: it answers a server-side redirect, so nothing renders before the destination. A visitor goes
 * to the marketing site, which has the doors of companies and candidates; whoever has a session, to their panel
 * (odd/tasks/static-marketing-site.md L46-L48). Without a configured marketing site its address is this same root: a
 * visitor goes to the login instead of round in circles. A Route Handler, not a page: resolving the session may refresh
 * the access token, and only here (as in a Server Action) can the rotated session cookie be written to the response.
 */
export async function GET(): Promise<Response> {
  const { signedIn, role } = await loadSession();
  const visitor = !signedIn && MARKETING_SITE_URL !== "/";
  return new Response(null, {
    status: 307,
    headers: { location: visitor ? MARKETING_SITE_URL : panelPathForRole(role), "cache-control": "private, no-store" },
  });
}
