# Performance audit: /vacantes and cold sign-in (audit item #9)

## Method

Production build (`next build`) with the same source, measuring the Next.js
reported "First Load JS" per route. The build uses webpack's chunk splitting;
sizes are gzipped, as reported by the build output. No Playwright
CDP measurement was run because the production server requires real API and
Cognito credentials that are not available in the worktree environment.

The single change applied was deferring the FloatingLines OGL effect on the auth
routes, following the same `dynamic(() => import(…), { ssr: false })` pattern
already used by `board-rays.tsx` on the public board.

## Before / after

| Route              | Before (First Load JS) | After (First Load JS) | Delta   |
|--------------------|------------------------|-----------------------|---------|
| `/vacantes`        | 462 kB                 | 462 kB                | 0       |
| `/empresa/login`   | 168 kB                 | 153 kB                | −15 kB  |
| `/candidato/login` | 224 kB                 | 209 kB                | −15 kB  |
| `/candidato/ingresar` | 201 kB              | 201 kB                | 0 (static, already no OGL) |

The FloatingLines deferral removes ~15 kB (OGL + shaders) from the initial
server-rendered bundle of each login route. The effect's code is requested
separately, after the page's own code runs, so it no longer adds to the form's download. The host element keeps
its size (`absolute inset-0` on the visual panel), so no layout shift occurs.

`/candidato/ingresar` is a static page that was already not loading FloatingLines
at build time, so it is unaffected.

## /vacantes: largest chunks

`/vacantes` loads 34 JavaScript files, 462.6 kB gzipped in total (route entry in
`.next/app-build-manifest.json`, each file gzipped). The largest:

| Chunk        | Gzipped | Raw    |
|--------------|---------|--------|
| `5273-…`     | 56 kB   | 168 kB |
| `e37f05f3-…` | 54 kB   | 173 kB |
| `33-…`       | 47 kB   | 146 kB |
| `351-…`      | 46 kB   | 174 kB |
| `page-…`     | 43 kB   | 154 kB |
| `3245-…`     | 26 kB   | 74 kB  |

No single file dominates: the five largest add up to about 247 kB of the 462.6 kB.
The build's largest chunk (`22e31d1c…`, 134 kB gzipped) is pdf.js and is not part of
this route's initial load.

## Not measured

- Which libraries make up each shared chunk. That needs a bundle analyzer run, and
  should come before choosing what to defer on `/vacantes`.
- Load and interaction times in a browser. The tables compare download size only.

## Summary

The gain is small: 15 kB less JavaScript in each login route's initial load.
`/vacantes` did not change. No numeric budget was requested for this audit item.
