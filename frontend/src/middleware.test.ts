// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { config, middleware } from "./middleware";
import nextConfig from "../next.config";

const origin = "http://localhost:3100";
const id = "11111111-1111-4111-8111-111111111111";
const request = (path: string) => new NextRequest(new URL(path, origin));

describe("public vacancy HTTP decisions before streaming", () => {
  it.each(["/vacantes/not-a-uuid", "/vacantes/not-a-uuid/postular"])("rewrites %s outside the loading ancestry to the branded 404", (path) => {
    const response = middleware(request(path));
    expect(response.status).toBe(404);
    expect(response.headers.get("x-middleware-rewrite")).toBe(`${origin}/vacante-no-encontrada`);
    // S7: the not-found page is static now that the group layout reads no cookie; its 404 must not be shared (Next would
    // send s-maxage=31536000 for the prerendered page).
    expect(response.headers.get("cache-control")).toBe("private, no-cache, no-store, max-age=0, must-revalidate");
  });

  it("a direct visit to the not-found page is never shared either", () => {
    const response = middleware(request("/vacante-no-encontrada"));
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("cache-control")).toBe("private, no-cache, no-store, max-age=0, must-revalidate");
  });

  it.each(["/vacantes", "/vacantes?q=React", `/vacantes/${id}`, `/vacantes/${id}/postular`])("passes through %s", (path) => {
    expect(middleware(request(path)).headers.get("x-middleware-next")).toBe("1");
  });

  it.each([
    ["/vacantes?q=", "/vacantes"],
    ["/vacantes?currency=mxn&unknown=drop-me", "/vacantes"],
    ["/vacantes?q=%20React%20&unknown=drop", "/vacantes?q=React"],
  ])("redirects %s with the exact canonical Location", (path, canonical) => {
    const response = middleware(request(path));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${origin}${canonical}`);
    // The Location carries the request's scheme and host: never shared at the CDN (S7).
    expect(response.headers.get("cache-control")).toBe("private, no-cache, no-store, max-age=0, must-revalidate");
  });

  it.each(["host", "x-forwarded-host"])("does not derive redirect authority from %s", (header) => {
    const incoming = new NextRequest(`${origin}/vacantes?q=`, {
      headers: { [header]: "evil.com", "x-forwarded-proto": "https" },
    });
    const response = middleware(incoming);
    const location = response.headers.get("location");
    expect(location).toBe(`${incoming.nextUrl.origin}/vacantes`);
    expect(location).not.toContain("evil.com");
  });

  it.each(["/", "/vacante-no-encontrada/x", "/api/jobs", "/candidato", "/vacantes/a/other", "/vacantes/a/postular/extra", "/vacantes-extra"])("does not match unrelated %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
  });

  it.each(["/vacantes", `/vacantes/${id}`, `/vacantes/${id}/postular`, "/vacante-no-encontrada"])("matches %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true);
  });
});

describe("stakeholder invitation pages never leak the token (stakeholder-metrics-v1 §1.3)", () => {
  const token = "q3Jv8tR0wXbN5eLk2sYp9uHf7aCd1gMz4iOq6TnVrWo";
  it.each([`/empresa/invitacion/${token}`, "/empresa/invitacion", "/empresa/invitacion?estado=unido"])("sends no referrer and stores nothing for %s", (path) => {
    const response = middleware(request(path));
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["/empresa/invitacion", `/empresa/invitacion/${token}`])("matches %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true);
  });

  it.each(["/empresa/dashboard", "/empresa/invitaciones", `/empresa/invitacion/${token}/extra`])("leaves %s untouched", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
  });

  it("keeps the public vacancy decisions free of the invitation headers", () => {
    expect(middleware(request(`/vacantes/${id}`)).headers.get("referrer-policy")).toBeNull();
  });
});

describe("S6f: auth screens that may carry an invitation callback never leak it", () => {
  const callback = encodeURIComponent("/empresa/invitacion/q3Jv8tR0wXbN5eLk2sYp9uHf7aCd1gMz4iOq6TnVrWo");
  it.each(["/empresa/login", "/empresa/registro", "/empresa/verificar", "/empresa/recuperar", `/empresa/login?callbackUrl=${callback}`, `/empresa/registro?callbackUrl=${callback}`, `/empresa/verificar?callbackUrl=${callback}`, `/empresa/recuperar?callbackUrl=${callback}`])("sends no referrer and stores nothing for %s", (path) => {
    const response = middleware(request(path));
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["/empresa/login", "/empresa/registro", "/empresa/verificar", "/empresa/recuperar"])("matches %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true);
  });

  it.each(["/empresa/registro/empresa", "/candidato/recuperar", "/candidato/login", "/candidato/registro", "/empresa/dashboard"])("leaves %s untouched", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
  });
});

describe("email unsubscribe landing never leaks the token (notifications-v2 Q4)", () => {
  const token = "v1.AbC-123_xyz.Sig_nature-9";
  it.each([`/notificaciones/baja?token=${token}`, "/notificaciones/baja"])("sends no referrer and stores nothing for %s", (path) => {
    const response = middleware(request(path));
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["/notificaciones/baja", `/notificaciones/baja?token=${token}`])("matches %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true);
  });

  it.each(["/notificaciones", "/notificaciones/bajas", "/notificaciones/baja/extra", "/api/notificaciones/baja"])("leaves %s untouched", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
  });
});

// odd/tasks/public-board-chrome.md S7: the public board's documents and their RSC payloads are cached at Amplify's CDN.
// next.config.ts `headers()` sets the header before the render; Next keeps a preset Cache-Control on dynamic routes.
describe("S7 CDN cache for the public board (next.config.ts headers)", () => {
  const SHARED = "public, s-maxage=60, stale-while-revalidate=86400";
  const cacheControl = async (url: string, headers: Record<string, string> = {}) =>
    (await unstable_getResponseFromNextConfig({ url: `${origin}${url}`, nextConfig, headers })).headers.get("cache-control");
  const rsc = { rsc: "1", "next-router-state-tree": "%5B%22%22%5D" };

  it.each(["/vacantes", "/vacantes?q=React", "/vacantes?q=React&pagina=2&modalidad=remoto", `/vacantes/${id}`, `/vacantes/${id}?origen=sitio`, `/vacantes/${id.toUpperCase()}`])("a document request for %s is shared for 60 s", async (url) => {
    expect(await cacheControl(url)).toBe(SHARED);
  });

  it.each(["/vacantes?_rsc=1x2y3", `/vacantes/${id}?_rsc=1x2y3`, `/vacantes/${id}?origen=sitio&_rsc=1x2y3`])("an RSC navigation %s (RSC header and its cache-busting _rsc) is shared too", async (url) => {
    expect(await cacheControl(url, rsc)).toBe(SHARED);
  });

  // Amplify's cache key holds the path, every query string, Accept and Host, not Next's RSC headers: a flight payload may
  // only be stored under a key that carries `_rsc`, and a document only under a key that does not.
  it.each([
    ["an RSC request without _rsc (would poison the document key)", "/vacantes", rsc],
    ["an RSC request without _rsc on the detail", `/vacantes/${id}`, rsc],
    ["a document request that carries _rsc", `/vacantes/${id}?_rsc=1x2y3`, {}],
  ] as const)("%s gets no shared header", async (_, url, headers) => {
    expect(await cacheControl(url, headers)).toBeNull();
  });

  it.each([`/vacantes/${id}/postular`, `/vacantes/${id}/postular?origen=sitio`, "/vacantes/not-a-uuid", "/vacante-no-encontrada", "/candidato/dashboard", "/candidato/login", "/empresa/login", "/empresa/dashboard", "/empresa/vacantes", "/vacantes-extra", "/"])("%s is never shared", async (url) => {
    expect(await cacheControl(url)).toBeNull();
    expect(await cacheControl(`${url}${url.includes("?") ? "&" : "?"}_rsc=1x2y3`, rsc)).toBeNull();
  });
});
