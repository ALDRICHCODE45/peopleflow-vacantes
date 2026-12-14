interface ImportMetaEnv {
  readonly PUBLIC_SITE_URL?: string;
  readonly PUBLIC_APP_URL?: string;
  readonly PUBLIC_TALENT_UPLOAD_URL?: string;
  readonly PUBLIC_TALENT_PANEL_URL?: string;
  readonly PUBLIC_API_URL?: string;
  /** `true`/`false`; unset → noindex everywhere except https://peopleflow.tech. */
  readonly PUBLIC_NOINDEX?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
