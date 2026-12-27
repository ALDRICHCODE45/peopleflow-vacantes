/**
 * The PeopleFlow marketing site (the static Astro site in `marketing/`, odd/tasks/static-marketing-site.md): where
 * links whose intent is «home of PeopleFlow» go — «Volver al inicio», brand logos outside the app panels, «Impulsado
 * por PeopleFlow». The app itself has no landing: its root sends a visitor here and whoever has a session to their panel (src/app/route.ts).
 *
 * Configured with `NEXT_PUBLIC_MARKETING_SITE_URL`, a bare origin (staging: `https://staging.peopleflow.tech`). It
 * is inlined at build time, so it must be set in the build environment (Amplify). Outside production an unset or
 * invalid value falls back to the local Astro dev server (`marketing/`: `pnpm dev`); a production build without a
 * valid https origin falls back to the app root (which then opens the login), never a broken link or a foreign scheme.
 */
export const DEV_MARKETING_SITE_URL = "http://localhost:4321/";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function resolveMarketingSiteUrl(value: string | undefined, nodeEnv: string | undefined): string {
  const production = nodeEnv === "production";
  const fallback = production ? "/" : DEV_MARKETING_SITE_URL;
  const raw = value?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return fallback;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fallback;
  }
  const secure = url.protocol === "https:" || (url.protocol === "http:" && !production && LOOPBACK_HOSTS.has(url.hostname));
  if (!secure || url.username || url.password || url.pathname !== "/" || url.search || url.hash || raw.includes("?") || raw.includes("#"))
    return fallback;
  return `${url.origin}/`;
}

// Literal `process.env.NEXT_PUBLIC_…` access: Next inlines it in client bundles.
export const MARKETING_SITE_URL = resolveMarketingSiteUrl(process.env.NEXT_PUBLIC_MARKETING_SITE_URL, process.env.NODE_ENV);
