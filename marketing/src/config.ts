import { loadConfig, type SiteConfig } from './lib/env';

/**
 * Site configuration, resolved once when Astro renders the pages (see README «Configuration»). `astro build` requires
 * every URL variable and fails listing the missing or malformed ones; `astro dev` falls back to staging (L27).
 */
export const config: SiteConfig = loadConfig(
  {
    PUBLIC_SITE_URL: import.meta.env.PUBLIC_SITE_URL,
    PUBLIC_APP_URL: import.meta.env.PUBLIC_APP_URL,
    PUBLIC_TALENT_UPLOAD_URL: import.meta.env.PUBLIC_TALENT_UPLOAD_URL,
    PUBLIC_TALENT_PANEL_URL: import.meta.env.PUBLIC_TALENT_PANEL_URL,
    PUBLIC_API_URL: import.meta.env.PUBLIC_API_URL,
    PUBLIC_NOINDEX: import.meta.env.PUBLIC_NOINDEX,
  },
  { mode: import.meta.env.DEV ? 'dev' : 'build' },
);

export type { SiteConfig };
