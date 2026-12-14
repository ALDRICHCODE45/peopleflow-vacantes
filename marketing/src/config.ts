import { loadConfig, type SiteConfig } from './lib/env';

/**
 * Site configuration, resolved once at build time from the PUBLIC_ env vars (see .env.example). A malformed value
 * throws here and fails `astro build`.
 */
export const config: SiteConfig = loadConfig({
  PUBLIC_SITE_URL: import.meta.env.PUBLIC_SITE_URL,
  PUBLIC_APP_URL: import.meta.env.PUBLIC_APP_URL,
  PUBLIC_TALENT_UPLOAD_URL: import.meta.env.PUBLIC_TALENT_UPLOAD_URL,
  PUBLIC_TALENT_PANEL_URL: import.meta.env.PUBLIC_TALENT_PANEL_URL,
  PUBLIC_API_URL: import.meta.env.PUBLIC_API_URL,
});

export type { SiteConfig };
