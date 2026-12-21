import { validateAuthEnv, type AuthEnvSource } from "@/lib/auth/env";

/**
 * Transport guard shared by the BFF route handlers that accept a browser request carrying the session cookie.
 *
 * The `Origin` header is compared with the configured public origin (`NEXTAUTH_URL`, normalized by `validateAuthEnv`),
 * never with `request.url`: behind AWS Amplify the handler sees `https://localhost:3000`. Authority is never derived from
 * `Host` / `x-forwarded-host` either. Rules, unchanged from the per-route copies this replaces:
 * - `sec-fetch-site: cross-site` is rejected;
 * - a missing `Origin` is accepted; a present one must equal the public origin exactly;
 * - an invalid or missing auth environment fails closed whenever an `Origin` has to be checked.
 */
export function isSameOriginRequest(request: Request, env: AuthEnvSource = process.env): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  let publicOrigin: string;
  try {
    publicOrigin = validateAuthEnv(env).siteUrl;
  } catch {
    return false;
  }
  return origin === publicOrigin;
}
