# /vacantes speed on Amplify Hosting — research (2026-12-17)

User (verbatim): «el tema aqui es que esto seria servido por amplify, y ya vimos que amplify tarda en prender los servidores y nos
da un tiempo de respuesta de 7 seg aprox, … o tener los servidores calientes todo el tiempo … o hacer que ciertas partes del
frontend … se sirvan rapido y lo demas se sirva despues … investigalo a fondo y dime lo que encuentres.»

## Measured (2026-12-17, warm; edge QRO53-P4)
- /vacantes: TTFB 177–268 ms warm; `cache-control: private, no-cache, no-store, max-age=0, must-revalidate`; `x-cache: Miss`.
- /_next/static chunk: 12–19 ms, `x-cache: Hit`, immutable.
- Cold reference: 7,326 ms (static-marketing-site.md L4). Cold not re-measured.

## Why /vacantes is dynamic today
- `frontend/src/app/(candidato)/layout.tsx:30` `cookies()` for `sidebar_state` (cosmetic) → whole group dynamic.
- `vacantes/(listado)/page.tsx:20-21` force-dynamic; `:53` searchParams. `[jobId]/page.tsx:16-17` force-dynamic; `:90` origen.
  `postular/page.tsx:17,68`.
- `lib/api/requestJson.ts:203` `cache: "no-store"` on all server fetches.
- Middleware reads no session; header/session/owner actions are client-side. HTML is not personalized except the sidebar
  cookie and (since L11) the layout-only role hint read on the detail.
- Earlier decision (openspec archive exploration:156-170): uncached SSR so published/closed changes show on the next request.

## Amplify Hosting (classic, WEB_COMPUTE)
- Managed Lambda x64 1024 MB, no memory/concurrency/provisioned knobs; open issue #3993 (7–15 s cold starts).
- Supports SSR, SSG, time-based ISR, middleware; NOT on-demand ISR, streaming, `after`
  (docs.aws.amazon.com/amplify/hosting/userguide/ssr-amplify-support.html, …/nextjs-isr.html).
- CDN honours framework `Cache-Control` for SSR routes; custom headers override; cache cleared on every deploy
  (…/cache-configuration-type.html, …/caching.html). A CDN hit never invokes compute → no cold start.
- Time-based ISR on App Router has reported refresh issues (#3707).

## Next.js 15.5.25
- Streaming: unsupported on classic Amplify and doesn't fix a cold function. PPR: experimental in 15, needs CDN shell support.
- Static/ISR possible after removing the layout cookie read, force-dynamic and no-store for the list; filters stay dynamic
  unless CDN-cached per query string.

## Options (ranked)
1. CDN cache of /vacantes* HTML (`s-maxage` + `stale-while-revalidate`): ~20–40 ms on hit, low/medium effort; freshness trade-off.
2. Warmer (EventBridge every 5 min): < $0.50/month, keeps ~1 instance warm, not guaranteed (#3993). For the rest of the app.
3. Amplify Gen 3 (streaming, on-demand ISR; ~1.7 s cold): with the Next 16 upgrade.
4. Board on Astro, OpenNext, Fargate: high effort or cost.

## Experiment
Custom header for /vacantes `Cache-Control: public, s-maxage=60, stale-while-revalidate=86400`; check Hit/age, idle 30 min,
?_rsc navigations.
