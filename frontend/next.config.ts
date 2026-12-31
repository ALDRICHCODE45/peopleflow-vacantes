import type { NextConfig } from "next";

/** Canonical 8-4-4-4-12 UUID, the same shape `isValidJobId` accepts; any other id falls through to the page's `notFound()`. */
const VACANCY_ID = ":jobId([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})";

/**
 * CDN cache for the public board (odd/tasks/public-board-chrome.md S7, L15 «Frescura: Hasta 1 minuto»). Amplify Hosting's CDN
 * honours a framework Cache-Control on SSR routes, and Next keeps a Cache-Control that is already on the response for dynamic
 * routes (app-page: `if (!res.getHeader('Cache-Control'))`), so this header, set before the render, reaches the CDN as is.
 * The pages read nothing per viewer (no cookie, header or session; `/v2/jobs` anonymous), so one copy serves everyone.
 *
 * Amplify's cache key is the path, every query string, Accept and Host, not Next's RSC headers, so a flight payload is
 * marked shared only with both the `RSC` header and its cache-busting `_rsc` query, and a document only with neither: a
 * mixed request (e.g. `RSC: 1` without `_rsc`) keeps Next's private default and can never overwrite the document's entry.
 * `/vacantes/<id>/postular`, malformed ids (rewritten to the 404 page), auth and panel routes have no rule.
 */
const PUBLIC_BOARD_CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=86400";
const PUBLIC_BOARD_SOURCES = ["/vacantes", `/vacantes/${VACANCY_ID}`];

const nextConfig: NextConfig = {
  async headers() {
    const shared = [{ key: "Cache-Control", value: PUBLIC_BOARD_CACHE_CONTROL }];
    // The pictures of the avatars: the pieces live in a folder of their version, and a face that changes gets another name.
    const faces = { source: "/avatares/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] };
    return [faces, ...PUBLIC_BOARD_SOURCES.flatMap(source => [
      { source, missing: [{ type: "header" as const, key: "rsc" }, { type: "query" as const, key: "_rsc" }], headers: shared },
      { source, has: [{ type: "header" as const, key: "rsc", value: "1" }, { type: "query" as const, key: "_rsc" }], headers: shared },
    ])];
  },
  async redirects() {
    return [
      // The Configuración tab opens at its first module. This is an HTTP redirect, not a page-level `redirect()`: a page-level one
      // reaches an in-flight client navigation as a redirect error that `RedirectBoundary` turns into a second `router.replace`
      // after the render, which races a Link click on another tab («Rendered more hooks than during the previous render»). An HTTP
      // redirect is resolved inside the single router action, so there is nothing left to race.
      { source: `/empresa/vacantes/${VACANCY_ID}/configuracion`, destination: "/empresa/vacantes/:jobId/configuracion/columnas", permanent: false },
    ];
  },
};

export default nextConfig;
