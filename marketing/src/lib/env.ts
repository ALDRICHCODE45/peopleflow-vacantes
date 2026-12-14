/**
 * Build-time configuration for the static site. Values come from PUBLIC_ env vars (inlined by Astro/Vite at build
 * time; nothing is read at runtime in the browser). Unset or blank values fall back to the staging map agreed in
 * odd/tasks/static-marketing-site.md (L6, L8); a value that is set but malformed fails the build.
 */

export interface SiteConfig {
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

export type EnvSource = Readonly<Record<string, string | boolean | undefined>>;

/** `base` URLs are joined with paths later; `page` URLs are links used as they are. */
export type UrlKind = 'base' | 'page';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export const STAGING_DEFAULTS: Readonly<SiteConfig> = Object.freeze({
  siteUrl: 'https://staging.peopleflow.tech',
  appUrl: 'https://app.staging.peopleflow.tech',
  talentUploadUrl: 'https://talento.staging.peopleflow.tech/sube-tu-cv/',
  talentPanelUrl: 'https://talento.staging.peopleflow.tech/panel/',
  apiUrl: 'https://api.staging.peopleflow.tech',
});

const VARIABLES: ReadonlyArray<readonly [keyof SiteConfig, string, UrlKind]> = [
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

/** Reads and validates every PUBLIC_ URL; collects all errors before throwing. */
export function loadConfig(env: EnvSource): SiteConfig {
  const config: Partial<SiteConfig> = {};
  const errors: string[] = [];

  for (const [key, name, kind] of VARIABLES) {
    const raw = env[name];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) {
      config[key] = STAGING_DEFAULTS[key];
      continue;
    }
    try {
      config[key] = parsePublicUrl(name, value, kind);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (errors.length > 0) {
    throw new ConfigError(`Invalid marketing site configuration:\n- ${errors.join('\n- ')}`);
  }
  return config as SiteConfig;
}
