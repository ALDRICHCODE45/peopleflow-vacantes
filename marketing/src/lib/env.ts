/**
 * Build-time configuration for the static site. Values come from PUBLIC_ env vars (inlined by Astro/Vite at build
 * time; nothing is read at runtime in the browser). In `astro build` every URL variable is required (L27); only
 * `astro dev` falls back to the staging map agreed in odd/tasks/static-marketing-site.md (L6, L8). A value that is set
 * but malformed always fails.
 */

export interface SiteUrls {
  /** Origin of this marketing site (canonical and OG URLs). No trailing slash. */
  siteUrl: string;
  /** peopleflow-vacantes app (login, registration, /vacantes, legal). No trailing slash. */
  appUrl: string;
  /** Talento PeopleFlow CV upload flow (owned by the talento app). Kept verbatim. */
  talentUploadUrl: string;
  /** Talento PeopleFlow recruiter panel. Kept verbatim. */
  talentPanelUrl: string;
  /** Public API, used by the build-time «Vacantes abiertas» fetch (T6d). No trailing slash. */
  apiUrl: string;
}

export interface SiteConfig extends SiteUrls {
  /** `<meta name="robots" content="noindex,nofollow">` on every page (PUBLIC_NOINDEX; L27). */
  noindex: boolean;
}

/** `build` requires every URL variable; `dev` falls back to staging. */
export type ConfigMode = 'build' | 'dev';

export interface LoadOptions {
  mode?: ConfigMode;
}

/** The only site URL that is indexable by default; everything else (staging, previews, localhost) is noindex. */
export const PRODUCTION_SITE_URL = 'https://peopleflow.tech';

export type EnvSource = Readonly<Record<string, string | boolean | undefined>>;

/** `base` URLs are joined with paths later; `page` URLs are links used as they are. */
export type UrlKind = 'base' | 'page';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export const STAGING_DEFAULTS: Readonly<SiteUrls> = Object.freeze({
  siteUrl: 'https://staging.peopleflow.tech',
  appUrl: 'https://app.staging.peopleflow.tech',
  talentUploadUrl: 'https://talento.staging.peopleflow.tech/sube-tu-cv/',
  talentPanelUrl: 'https://talento.staging.peopleflow.tech/panel/',
  apiUrl: 'https://api.staging.peopleflow.tech',
});

const VARIABLES: ReadonlyArray<readonly [keyof SiteUrls, string, UrlKind]> = [
  ['siteUrl', 'PUBLIC_SITE_URL', 'base'],
  ['appUrl', 'PUBLIC_APP_URL', 'base'],
  ['talentUploadUrl', 'PUBLIC_TALENT_UPLOAD_URL', 'page'],
  ['talentPanelUrl', 'PUBLIC_TALENT_PANEL_URL', 'page'],
  ['apiUrl', 'PUBLIC_API_URL', 'base'],
];

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Validates one URL: absolute, `https:` (or `http:` only for a loopback host), no credentials; base URLs also carry
 * no query or fragment and lose their trailing slash.
 */
export function parsePublicUrl(name: string, raw: string, kind: UrlKind): string {
  const value = raw.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`${name} must be an absolute URL, got "${value}".`);
  }

  const isLoopback = LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback)) {
    throw new ConfigError(`${name} must use https (http only for localhost), got "${value}".`);
  }
  if (url.username || url.password) {
    throw new ConfigError(`${name} must not contain credentials.`);
  }
  if (kind === 'base' && (url.search || url.hash)) {
    throw new ConfigError(`${name} is a base URL and must not have a query or fragment, got "${value}".`);
  }

  if (kind === 'page') return url.href;
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path}`;
}

const TRUE_VALUES = new Set(['true', '1']);
const FALSE_VALUES = new Set(['false', '0']);

/** Parses PUBLIC_NOINDEX: `true`/`1` or `false`/`0` (any case); unset or blank → `fallback`; anything else throws. */
export function parseNoindex(raw: string | boolean | undefined, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  const value = (raw ?? '').trim().toLowerCase();
  if (!value) return fallback;
  if (TRUE_VALUES.has(value)) return true;
  if (FALSE_VALUES.has(value)) return false;
  throw new ConfigError(`PUBLIC_NOINDEX must be "true" or "false", got "${String(raw).trim()}".`);
}

/**
 * Reads and validates every PUBLIC_ variable and collects all errors before throwing. In `build` mode an unset URL
 * variable is an error (no silent staging fallback in a deployable build); in `dev` it falls back to staging.
 */
export function loadConfig(env: EnvSource, { mode = 'dev' }: LoadOptions = {}): SiteConfig {
  const urls: Partial<SiteUrls> = {};
  const errors: string[] = [];

  for (const [key, name, kind] of VARIABLES) {
    const raw = env[name];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) {
      if (mode === 'build') {
        errors.push(`${name} is required in a build (staging fallbacks apply only in astro dev).`);
      } else {
        urls[key] = STAGING_DEFAULTS[key];
      }
      continue;
    }
    try {
      urls[key] = parsePublicUrl(name, value, kind);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  let noindex = true;
  try {
    noindex = parseNoindex(env.PUBLIC_NOINDEX, urls.siteUrl !== PRODUCTION_SITE_URL);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }

  if (errors.length > 0) {
    throw new ConfigError(`Invalid marketing site configuration:\n- ${errors.join('\n- ')}`);
  }
  return { ...(urls as SiteUrls), noindex };
}
