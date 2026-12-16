// @ts-check
import { defineConfig } from 'astro/config';

// Site URLs (canonical, Open Graph, app and talento links) come from PUBLIC_ env vars through src/config.ts, which
// validates them at build time; Astro's own `site` option is not needed.
export default defineConfig({
  output: 'static',
  // S3 + CloudFront: `/candidatos/` → `candidatos/index.html` keeps clean URLs (CloudFront Function adds index.html).
  build: { format: 'directory' },
  trailingSlash: 'ignore',
  // No client framework, no session, no cookies: HTML + CSS + two tiny scripts.
  devToolbar: { enabled: false },
});
