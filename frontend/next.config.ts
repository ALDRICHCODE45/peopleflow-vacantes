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
    const cfg = `/empresa/vacantes/${VACANCY_ID}/configuracion`;
    return [
      // Old module slugs → new sections. The backend still links to old ones, so the redirects stay.
      { source: `${cfg}/columnas`, destination: "/empresa/vacantes/:jobId/configuracion/proceso", permanent: false },
      { source: `${cfg}/automatizaciones`, destination: "/empresa/vacantes/:jobId/configuracion/proceso", permanent: false },
      { source: `${cfg}/solicitud`, destination: "/empresa/vacantes/:jobId/configuracion/entrega", permanent: false },
      { source: `${cfg}/checklist`, destination: "/empresa/vacantes/:jobId/configuracion/evaluacion#checklist", permanent: false },
      { source: `${cfg}/psicometria`, destination: "/empresa/vacantes/:jobId/configuracion/evaluacion#prueba", permanent: false },
      { source: `${cfg}/equipo`, destination: "/empresa/vacantes/:jobId/configuracion/personas", permanent: false },
      { source: `${cfg}/cliente`, destination: "/empresa/vacantes/:jobId/configuracion/personas#cliente", permanent: false },
    ];
  },
};

export default nextConfig;
