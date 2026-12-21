import { panelPathForRole } from "@/features/identity/panel-destination";
import { loadSessionRoleAction } from "@/features/identity/session-role";

// The answer depends on the session cookie: never prerendered, never shared.
export const dynamic = "force-dynamic";

/**
 * The app root has no page: the marketing landing lives on the marketing site (odd/tasks/static-marketing-site.md
 * L46). `/` answers a server-side redirect, so nothing renders before the destination: the employer login without a
 * session, the person's panel with one (L47). A Route Handler, not a page: resolving the session may refresh the
 * access token, and only here (as in a Server Action) can the rotated session cookie be written to the response.
 */
export async function GET(): Promise<Response> {
  const role = await loadSessionRoleAction();
  return new Response(null, {
    status: 307,
    headers: { location: panelPathForRole(role), "cache-control": "private, no-store" },
  });
}
