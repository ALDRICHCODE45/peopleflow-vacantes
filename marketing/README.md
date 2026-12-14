# PeopleFlow marketing site

Static marketing site for PeopleFlow: `/` (para empresas), `/candidatos` (buscar empleo con tu cuenta) and `/talento`
(Talento PeopleFlow, deja tu CV sin registro). Astro with `output: 'static'`, no UI framework, no cookies, no session.
The apps stay on their own subdomains (vacantes at `app.…`, talento at `talento.…`).

Spec: `odd/tasks/static-marketing-site.md` (T6a–T6e). Visual spec:
`design/peopleflow-marketing-site-v2/02-busca-empleo-se-divide.html`.

## Run

Requires Node 22 (≥ 22.23.4, Astro's minimum) and pnpm 10.

```sh
cd marketing
pnpm install
pnpm dev        # http://localhost:4321
pnpm test       # Vitest unit tests (config validation, nav model, disclosure, theme, copy guards)
pnpm check      # astro check (TypeScript strict, .astro + .ts)
pnpm build      # static output in dist/ (needs the PUBLIC_ URL variables, see Configuration)
pnpm preview    # serve dist/
```

`pnpm test:related <files>` runs only the tests related to the given files.

## Configuration (build time)

`src/config.ts` reads these `PUBLIC_` variables when the pages are rendered (they end up inlined in the HTML; nothing
is read at runtime). Rules (`src/lib/env.ts`, L27):

- **`astro build` requires every URL variable.** An unset or blank one fails the build, and the error lists every
  missing or malformed variable at once. There is no silent staging fallback in a deployable build.
- **`astro dev` falls back to staging** for unset URL variables, so `pnpm dev` works with no setup.
- URL format: absolute, `https:` only (`http:` only for `localhost`, `127.0.0.1`, `[::1]`), no credentials; base URLs
  carry no query or fragment and lose their trailing slash. A malformed value fails in both modes.

| Variable | Staging value (L6, L8) | Used for |
| --- | --- | --- |
| `PUBLIC_SITE_URL` | `https://staging.peopleflow.tech` | canonical and Open Graph URLs; default of `PUBLIC_NOINDEX` |
| `PUBLIC_APP_URL` | `https://app.staging.peopleflow.tech` | `/vacantes`, `/candidato/login`, `/empresa/login`, `/empresa/registro`, `/terminos`, `/aviso-de-privacidad` |
| `PUBLIC_TALENT_UPLOAD_URL` | `https://talento.staging.peopleflow.tech/sube-tu-cv/` | «Subir mi CV» / «Sí, quiero que me encuentren» (used verbatim) |
| `PUBLIC_TALENT_PANEL_URL` | `https://talento.staging.peopleflow.tech/panel/` | «Acceso a la base de talento»; its origin also serves talento's `/privacidad/` and `/terminos/` on `/talento` |
| `PUBLIC_API_URL` | `https://api.staging.peopleflow.tech` | build-time «Vacantes abiertas» fetch (T6d) |
| `PUBLIC_NOINDEX` | unset (→ `true`) | `true`/`1` or `false`/`0`. When `true`, every page gets `<meta name="robots" content="noindex,nofollow">`. Unset: `true` unless `PUBLIC_SITE_URL` is exactly `https://peopleflow.tech` (staging, previews and localhost stay out of search engines). Optional in both modes. |

Staging build:

```sh
PUBLIC_SITE_URL=https://staging.peopleflow.tech \
PUBLIC_APP_URL=https://app.staging.peopleflow.tech \
PUBLIC_TALENT_UPLOAD_URL=https://talento.staging.peopleflow.tech/sube-tu-cv/ \
PUBLIC_TALENT_PANEL_URL=https://talento.staging.peopleflow.tech/panel/ \
PUBLIC_API_URL=https://api.staging.peopleflow.tech \
pnpm build
```

For local overrides create `marketing/.env` with the variables above (it is git-ignored). Production values are not
defined yet; the deploy workflow sets every variable explicitly.

## Structure

```
src/
  config.ts            validated build-time config
  lib/env.ts           URL validation + staging defaults (tested)
  lib/nav.ts           header/footer model per page: links, current path, CTA, legal (tested)
  scripts/disclosure.ts  vanilla disclosure buttons: aria-expanded, Escape returns focus, click outside (tested)
  scripts/theme.ts     theme toggle + inline boot script (tested)
  layouts/BaseLayout.astro  <html lang="es-MX">, meta/OG, font preload, theme boot, skip link, header, footer
  lib/stage.ts         shared shapes for node visuals (stage, stepper, closing track)
  lib/copy.test.ts     copy guards on the page sources (L14, L16, L22)
  components/          Header, MobileMenu, Footer, Logo, ThemeToggle (T6a)
    PageHero           per-page hero: aurora slot, copy, CTAs, `fine`/`alt`/`stage`/`stats` slots
    Aurora             static CSS aurora; `hero` renders the T6c mount point (see below)
    PipelineStage      580×420 node stage (desktop) + vertical stepper (< 768 px)
    StatsStrip, AltLine, PreviewCard, ClosingCta (closing: proofs, preview, node track ending in the CTA, alt strip)
    OpenJobs           «Vacantes abiertas» mount point for T6d; renders nothing for now
    home/              TwoSystems (#soluciones, #bolsa-de-trabajo, #pipeline), ValueProps, BoardShowcase (#producto)
    talento/           HowItWorks (#como-funciona, six-card bento, L24–L25)
    Placeholder        T6a skeleton slot, no longer used by any page
  styles/              fonts.css (@font-face), tokens.css (design/system.md + landing palette), primitives.css
                       (chips, glass, nodes, rails, stepper, aurora layers, motion), global.css
  assets/fonts/        Geist + Geist Mono variable woff2, SIL OFL 1.1 (Geist-OFL.txt)
  assets/brand/        wordmark, 336×84 WebP re-exports of frontend/public/brand/peopleflow-{light,dark}.webp
public/                favicon.ico, favicon-32.png, apple-touch-icon.png (from the dark isotype)
```

## Decisions

- **Theme:** dark by default, as today's landing; no `prefers-color-scheme` switch on first visit. The toggle stores
  `pf-theme` in `localStorage`; an inline script in `<head>` applies it before first paint (no flash). The server HTML
  ships `data-theme="dark"`, so it also works without JavaScript.
- **Fonts:** Geist and Geist Mono variable, self-hosted and fingerprinted under `/_astro/`, `font-display: swap`. Only
  Geist is preloaded; Geist Mono downloads where it renders (eyebrows, labels).
- **Navigation:** «Para empresas · Busca empleo ▾ (two options) · Ingresar ▾ · tema · CTA», collapsed into a menu
  below 1280 px (same breakpoint as the app navbar). Disclosure buttons, not ARIA menus.
- **Legal:** the app's `/aviso-de-privacidad` and `/terminos` until the unified notice approved by the lawyers exists;
  `/talento` keeps talento's own documents.

## Pages (artboard 02)

- `/` (para empresas, employer-only, L22): hero + stage + stats, «Un ecosistema, dos sistemas», «Todo el proceso, bajo
  tu control», «Tu tablero, en acción», closing.
- `/candidatos` (buscar empleo, con tu cuenta): hero + stage + stats + cross-link to `/talento`, `OpenJobs`, closing.
- `/talento` (Talento PeopleFlow, sin registro): hero + CV-path stage + stats + cross-link to `/candidatos`,
  «Cómo funciona» bento, `OpenJobs`, closing.

Mount points for later tasks:

- **T6c aurora:** `<div class="aurora-layers hero-aurora" data-aurora="employer|candidate|talent">` at the top of each
  hero (`components/Aurora.astro` with `hero`). Its two CSS gradient layers are the static fallback and already the
  final look without WebGL or under reduced motion; the WebGL canvas mounts inside and fades in over them.
- **T6d «Vacantes abiertas»:** `components/OpenJobs.astro`, already placed on `/candidatos` (after the hero) and on
  `/talento` (after «Cómo funciona»). It must keep rendering nothing with 0 jobs or a failed fetch.

Motion: CSS only, `transform` and `opacity` only, all inside `prefers-reduced-motion: no-preference` (the artboard's
`stroke-dashoffset` flow and `box-shadow` pulse are re-expressed as translated dash strips and fading glow layers).

## Deploy (later, T7)

Target: private S3 bucket behind CloudFront (OAC) at the environment apex (`staging.peopleflow.tech`), deployed with
`aws s3 sync dist/` + an invalidation from a GitHub Actions OIDC role. Notes for that work:

- `build.format: 'directory'` emits `candidatos/index.html`; a CloudFront Function must map `/candidatos` and
  `/candidatos/` to it (S3 REST origins have no index documents in subfolders).
- `/_astro/*` is content-hashed: cache it as immutable; HTML short-lived.
- Keep the site cookie-free; never set cookies for `Domain=.staging.peopleflow.tech` (app sessions are host-only).
