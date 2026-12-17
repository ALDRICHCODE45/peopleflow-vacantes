import { MARKETING_SITE_URL } from "./marketing-site";

/**
 * Talento PeopleFlow (the separate talento app): where «Deja tu CV» / «Subir mi CV» (the CV upload without an account) and
 * «Acceso a la base de talento» (the recruiters' panel) go, as on the marketing site (marketing/src/lib/env.ts
 * `talentUploadUrl`, `talentPanelUrl`). The public board mirrors the site's header and footer (odd/tasks/public-board-chrome.md
 * S6), so it needs the same two pages.
 *
 * Configured with `NEXT_PUBLIC_TALENT_UPLOAD_URL` and `NEXT_PUBLIC_TALENT_PANEL_URL`, page URLs kept verbatim (staging:
 * `https://talento.staging.peopleflow.tech/sube-tu-cv/` and `…/panel/`). Inlined at build time, so they must be set in the
 * build environment (Amplify). Outside production an unset or invalid value falls back to the staging pages (the marketing
 * site's dev map, `STAGING_DEFAULTS`); a production build without a valid https URL falls back to a page that always exists
 * (the marketing site's explanation of Talento, or its root), never a broken link or a foreign scheme.
 */
export const DEV_TALENT_UPLOAD_URL = "https://talento.staging.peopleflow.tech/sube-tu-cv/";
export const DEV_TALENT_PANEL_URL = "https://talento.staging.peopleflow.tech/panel/";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function resolveTalentUrl(value: string | undefined, nodeEnv: string | undefined, devDefault: string, productionFallback: string): string {
  const production = nodeEnv === "production";
  const fallback = production ? productionFallback : devDefault;
  const raw = value?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return fallback;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fallback;
  }
  const secure = url.protocol === "https:" || (url.protocol === "http:" && !production && LOOPBACK_HOSTS.has(url.hostname));
  if (!secure || url.username || url.password) return fallback;
  return url.href;
}

/** A page of the marketing site, or the site URL itself when it is not an absolute origin (production without the site). */
function marketingPage(path: string) {
  return /^https?:\/\//i.test(MARKETING_SITE_URL) ? new URL(path, MARKETING_SITE_URL).href : MARKETING_SITE_URL;
}

// Literal `process.env.NEXT_PUBLIC_…` access: Next inlines it in client bundles.
export const TALENT_UPLOAD_URL = resolveTalentUrl(process.env.NEXT_PUBLIC_TALENT_UPLOAD_URL, process.env.NODE_ENV, DEV_TALENT_UPLOAD_URL, marketingPage("talento"));
export const TALENT_PANEL_URL = resolveTalentUrl(process.env.NEXT_PUBLIC_TALENT_PANEL_URL, process.env.NODE_ENV, DEV_TALENT_PANEL_URL, marketingPage(""));
