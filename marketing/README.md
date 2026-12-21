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
pnpm test       # Vitest unit tests (config validation, nav model, disclosure, theme, copy guards, open jobs)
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
  scripts/disclosure.ts  vanilla disclosure buttons: aria-expanded, Escape returns focus, click/focus outside (tested)
  scripts/theme.ts     theme toggle + inline boot script, both keep <meta name="theme-color"> in step (tested)
  scripts/phone-menu.ts  full-screen phone menu (< 768 px): scroll lock, «Cerrar» focused, Tab trap, Escape (tested)
  scripts/aurora/      hero aurora: core.ts (pure parts, tested), gl.ts (WebGL), mount.ts (DOM wiring, tested)
  layouts/BaseLayout.astro  <html lang="es-MX">, meta/OG (+ og:image), font preload, theme boot, skip link, header, footer
  lib/stage.ts         shared shapes for node visuals (stage, stepper, closing track)
  lib/jobs.ts          build-time «Vacantes abiertas» fetch, decode and card formatters (tested, fixture in lib/__fixtures__)
  lib/copy.test.ts     copy guards on the page sources (L14, L16, L22)
  components/          Header, MobileMenu, Footer, Logo, ThemeToggle (T6a)
    PhoneMenu          below 768 px: the app board's compact header and full-screen menu (S11, L27), mirrored in rem
    PageHero           per-page hero: aurora slot, copy, CTAs, `fine`/`alt`/`stage`/`stats` slots
    Aurora             hero: still WebP + WebGL aurora (see «Aurora» below); sections: two CSS gradient layers
    PipelineStage      580×420 node stage (desktop) + vertical stepper (< 768 px)
    StatsStrip, AltLine, PreviewCard, ClosingCta (closing: proofs, preview, node track ending in the CTA, alt strip)
    OpenJobs           «Vacantes abiertas» (T6d): build-time job cards; renders nothing with 0 jobs or a failed fetch;
                       its stylesheet (styles/open-jobs.css) is linked from inside the section, so no jobs = no CSS
    home/              TwoSystems (#soluciones, #bolsa-de-trabajo, #pipeline), ValueProps, BoardShowcase (#producto)
    talento/           HowItWorks (#como-funciona, six-card bento, L24–L25)
    Placeholder        T6a skeleton slot, no longer used by any page
  styles/              fonts.css (@font-face), tokens.css (design/system.md + landing palette), primitives.css
                       (chips, glass, nodes, rails, stepper, aurora layers, motion), global.css
  assets/fonts/        Geist + Geist Mono variable woff2, SIL OFL 1.1 (Geist-OFL.txt)
  assets/aurora/       hero stills: {employer,candidate,talent}-{dark,light}[-m].webp (rendered from gl.ts)
  assets/brand/        wordmark, 336×84 WebP re-exports of frontend/public/brand/peopleflow-{light,dark}.webp
public/                favicon.ico, favicon-32.png, apple-touch-icon.png (from the dark isotype); og-image.png (1200×630
                       share card rendered offline from the dark employer aurora still, the wordmark and Geist)
pages/404.astro        branded 404 → dist/404.html (noindex, no canonical); CloudFront custom error response in T7
```

## Decisions

- **Theme:** the same as the app (`frontend/src/components/theme/theme-toggle.tsx`, S9): with nothing stored it follows
  the OS (`prefers-color-scheme`, live); the first click switches to the opposite of what's on screen, then light ↔ dark,
  stored as `pf-theme`. An inline script in `<head>` applies it before first paint (no flash). The change is the app's
  circular View Transitions reveal from the button (400 ms, ease-in-out; instant with reduced motion or no API support),
  with the same lucide icons. The server HTML ships `data-theme="dark"`, so it also works without JavaScript.
- **Fonts:** Geist and Geist Mono variable, self-hosted and fingerprinted under `/_astro/`, `font-display: swap`. Only
  Geist is preloaded; Geist Mono downloads where it renders (eyebrows, labels, footer column titles — every page, so it
  stays in the shared stylesheet).
- **Hero copy over the aurora:** the lead, fine print and stage notes use `--pf-on-aurora-muted` (muted nudged toward
  the ink); the lead has a feathered page-colour backdrop (`--pf-aurora-scrim`, 0.5) and the `/talento` fine print sits
  in small glass chips, so every hero text reaches 4.5:1 (3:1 for the headline) over the still at 1440 and 390 px.
- **Small brand text in light:** `--pf-text-brand-small` (light = system.md `--primary-text` = `--primary`) for
  10–11 px brand text on brand tints (`.chip-brand`, header path tag, `.ext` badges); dark keeps the landing violet.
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

- **T6c aurora:** `<div class="aurora-layers hero-aurora" data-aurora="employer|candidate|talent">` in each hero
  (`components/Aurora.astro` with `hero`). See «Aurora» below.
- **T6d «Vacantes abiertas»:** `components/OpenJobs.astro`, placed on `/candidatos` (after the hero) and on
  `/talento` (after «Cómo funciona»). See «Vacantes abiertas» below.

Motion: CSS only, `transform` and `opacity` only, all inside `prefers-reduced-motion: no-preference` (the artboard's
`stroke-dashoffset` flow and `box-shadow` pulse are re-expressed as translated dash strips and fading glow layers).

## Aurora (T6c, L18–L19)

Hand-written WebGL (no library): one full-screen triangle, one program, today's app.staging shader with 2 noise
octaves and the light theme's `contrast(1.06) saturate(1.25)` computed in the shader (no CSS filter). The output is
opaque (`alpha: false`) and blends with the page through the host's `mix-blend-mode` (screen dark, multiply light).

- **Still WebP first.** The hero has no CSS gradient layers: its background is a still frame of the same shader per
  palette × theme, at the desktop aspect and at the ≤767px aspect (`assets/aurora/*.webp`, 2–4 KB, only one loads per
  view). They were rendered offline from `gl.ts` at `STILL_TIME_S` with Playwright; the canvas starts at that time, so
  the fade-in (0.8 s opacity) does not jump. Without JavaScript, under reduced motion or on any failure, the still is
  the final look. Re-render them when the shader, the palettes or the hero box change.
- **Box.** As today's hero: from under the header to the end of the hero (desktop overhangs the clipped bottom by 80px
  so the band sits at ~580px at 1440×900), no CSS mask (the shader's vignette feathers the edges). The section paints
  the page colour so the blend has a backdrop (`.hero:has(> .hero-aurora)`).
- **Start.** Never under `prefers-reduced-motion: reduce`. After `load` + `requestIdleCallback` (setTimeout fallback),
  only while the hero is on screen in a visible tab. Context `{alpha:false, antialias:false, depth:false,
  stencil:false, preserveDrawingBuffer:false, powerPreference:'low-power', failIfMajorPerformanceCaveat:true}`; a
  failed context or program keeps the still.
- **Startup probe.** Before the canvas enters the page, 5 frames are drawn and waited for with a 1-pixel `readPixels`,
  one per task, on a fixed 504×266 buffer (`PROBE_SIZE`, the 1440 px hero at 0.35×) whatever the hero size, so a small
  phone buffer cannot hide a slow GPU. If the median of frames 2–5 is over 4 ms (`PROBE_BUDGET_MS`), the canvas is
  dropped and the still stays; otherwise the buffer is resized to the hero and the canvas fades in.
  Measured: capable GPU ≈ 1 ms, SwiftShader ≈ 10 ms. It catches software rendering, which `failIfMajorPerformanceCaveat`
  does not refuse in current Chromium and where Chromium reads the canvas back on every commit (~+40 points of main
  thread at a steady 60 fps, invisible to the frame-interval step-down).
- **Running.** Drawing buffer = CSS size × min(DPR, 1) × 0.35, capped at 150 000 px, upscaled by CSS. 30 fps
  time-based, pointer easing frame-rate independent (passive `pointermove`, hero box cached by ResizeObserver).
  Paused off-screen (IntersectionObserver), in a hidden tab (`visibilitychange`) and for 300 ms around a theme switch
  (one frame with the new palette is drawn right away). Theme follows `data-theme` on `<html>` (MutationObserver).
- **Step-down.** If the smoothed rAF interval stays over 40 ms for ~2 s, the buffer drops to 0.25×; if it stays slow,
  the aurora freezes on its current frame and stops. A context loss removes the canvas (the still stays).
- **Diagnostics.** `data-aurora-state` on the host: `live`, `frozen` or `off` (nothing styles it).

## Vacantes abiertas (T6d)

- **Data is baked at build time.** The API has no CORS (L2), so `src/lib/jobs.ts` fetches
  `${PUBLIC_API_URL}/v2/jobs?limit=10` while Astro renders the pages (one request per build, shared by `/candidatos`
  and `/talento`; 8 s timeout). The browser never calls the API. Wire shape: `publicJobsListSchema` in
  `frontend/src/features/jobs/schemas.ts` (`{ items, next_cursor, total? }`, items `source: vacancy | legacy`),
  hand-validated: malformed or duplicate items are dropped, extra fields are ignored.
- **Never fails the build.** Network error, timeout, HTTP error, bad JSON or an unexpected body → no cards and one
  `[open-jobs] … hidden` warning in the build log. With 0 cards the section is not rendered at all (staging today).
- **Card:** title, company (logo only from an absolute `https:` URL, initials otherwise), `location_label`, modality,
  public salary only («$18,000 – $22,000 MXN al mes»), «Publicada el 1 de diciembre» (America/Mexico_City; the year
  only when it is not the current one); the card links to `PUBLIC_APP_URL/vacantes/<id>`, the footer link to
  `PUBLIC_APP_URL/vacantes`.
- **Freshness — scheduled rebuild:** `.github/workflows/deploy-marketing.yml` runs every 15 min (cron `*/15 * * * *`),
  rebuilds and syncs without invalidating (pages carry `s-maxage=300`), so a vacancy published or closed shows up
  within ~15 min + build time + up to 5 min of edge cache. If the jobs fetch fails in a scheduled build (the
  `[open-jobs] «Vacantes abiertas» hidden` warning), that run skips the sync and the previous deploy stays. GitHub may
  delay or skip scheduled runs under load, so the cron is best-effort. Optional later: trigger the dispatch from the
  backend on publish/close. See «Deploy».
- **Local preview with data:** point `PUBLIC_API_URL` at any server that answers `GET /v2/jobs` with the shape above,
  e.g. one serving `src/lib/__fixtures__/jobs-v2.json` (`http://127.0.0.1:<port>` is accepted).

## Deploy

Private S3 bucket behind CloudFront (OAC) at the environment apex (`https://staging.peopleflow.tech`). Infra, cache
rules, CloudFront Function (`/candidatos` → `candidatos/index.html`, `/candidatos/` → 301), 404 and security headers:
`infra/README.md` §12. Keep the site cookie-free; never set cookies for `Domain=.staging.peopleflow.tech` (app
sessions are host-only).

### Workflows

- **`.github/workflows/ci.yml`, job `marketing`** (every PR and push to main): `pnpm install --frozen-lockfile`,
  `pnpm test`, `pnpm check`, `pnpm build` with the staging link map and an unreachable loopback API (the jobs fetch
  fails fast, the section is hidden). No AWS access; never deployed.
- **`.github/workflows/deploy-marketing.yml`** (GitHub environment `staging`, role `gha-deploy-staging` via OIDC,
  concurrency group `deploy-marketing-staging` without cancelling a run in progress):

  | Trigger | What it does |
  | --- | --- |
  | push to `main` touching `marketing/**` or the workflow | test, check, build, both syncs, invalidate `/*`, smoke |
  | `workflow_dispatch` (main) | same as push |
  | `schedule` every 15 min («Vacantes abiertas» refresh) | test, check, build, both syncs, smoke; **no invalidation** (`s-maxage=300`); skips the sync when the jobs fetch failed |

  Steps (the contract of `infra/README.md` §12c): build → `aws s3 sync dist/_astro s3://$B/_astro --cache-control
  "public, max-age=31536000, immutable"` (hashed assets first, never deleted: cached pages may still reference them) →
  `aws s3 sync dist s3://$B --exclude "_astro/*" --delete --cache-control "public, max-age=0, s-maxage=300,
  must-revalidate"` → `aws cloudfront create-invalidation --paths '/*'` and wait for it → smoke test: `/`,
  `/candidatos`, `/talento` answer 200 and `/no-existe` 404 (5 tries, 6 s apart). `s3 sync` compares size and
  modification time, and a fresh build touches every file, so each run re-uploads the whole build (about 30 files,
  700 KB; the bucket keeps noncurrent versions 30 days). AWS credentials are configured only after the build; the job
  holds `id-token: write` throughout, as deploy-staging does.

### Required GitHub configuration

Variables in the GitHub environment **`staging`** (*Settings → Environments → staging → Environment variables*);
no secrets are needed (OIDC):

| Variable | Staging value | Source | Becomes |
| --- | --- | --- | --- |
| `AWS_REGION` | `us-east-1` | already set (deploy-staging) | CLI region |
| `AWS_DEPLOY_ROLE_ARN` | `gha-deploy-staging` ARN | already set (deploy-staging) | role to assume |
| `API_BASE_URL` | `https://api.staging.peopleflow.tech` | already set (deploy-staging) | `PUBLIC_API_URL` |
| `MARKETING_SITE_URL` | `https://staging.peopleflow.tech` | **new**, `github_environment_variables` | `PUBLIC_SITE_URL` |
| `MARKETING_SITE_BUCKET` | `peopleflow-staging-marketing-site-471112545308` | **new**, `github_environment_variables` | sync target |
| `MARKETING_SITE_DISTRIBUTION_ID` | `E2HR912E3WQ5NR` | **new**, `github_environment_variables` | invalidation |

The other URLs are derived from the host of `MARKETING_SITE_URL` (L8 domain map): `PUBLIC_APP_URL` =
`https://app.<host>`, `PUBLIC_TALENT_UPLOAD_URL` = `https://talento.<host>/sube-tu-cv/`, `PUBLIC_TALENT_PANEL_URL` =
`https://talento.<host>/panel/`. `PUBLIC_NOINDEX` stays unset (→ `noindex` everywhere but `https://peopleflow.tech`).

### First-time setup

1. Infra applied (`infra/README.md` §12a) and the deploy role extended (§12b: `staging_marketing_distribution_id` in
   `bootstrap/terraform.tfvars`, plan shows 1 change, apply). Without §12b the syncs fail with `AccessDenied`.
2. Add the three `MARKETING_SITE_*` variables above to the environment `staging`
   (`terraform -chdir=infra/envs/staging output -json github_environment_variables`).
3. The environment `staging` must keep «Deployment branches: `main` only» (§7). **Required reviewers** on `staging`
   would also gate the 15-minute scheduled run (one approval per run); if they are enabled, either accept that or
   move the marketing deploy to its own environment with the same OIDC subject rules.
4. Run the workflow once by hand (below) and check the smoke step.

### Manual deploy

*Actions → deploy-marketing → Run workflow → Branch: main*, or `gh workflow run deploy-marketing.yml --ref main`.
Use it to publish right away (e.g. after a vacancy changes, instead of waiting for the next scheduled run) or to
retry a failed deploy.

### Rollback

- **Re-deploy a previous version:** revert the bad commit on `main` (the push deploys it), or check out the last good
  commit locally, build with the same variables and run the two syncs + the invalidation of `infra/README.md` §12c by
  hand (needs credentials with the deploy permissions). *Re-run all jobs* on an older run of `deploy-marketing`
  re-deploys that run's commit, but the next push or scheduled run (≤ 15 min, from `main`) overwrites it; disable the
  workflow first (*Actions → deploy-marketing → ⋯ → Disable workflow*) if `main` is still bad.
- **Restore objects:** the bucket is versioned (noncurrent versions kept 30 days); restore the previous versions of the
  changed objects, then invalidate `/*`.
- **DNS or everything:** `infra/README.md` §12d.
