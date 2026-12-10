// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, middleware } from "./middleware";

const origin = "http://localhost:3100";
const id = "11111111-1111-4111-8111-111111111111";
const request = (path: string) => new NextRequest(new URL(path, origin));

describe("public vacancy HTTP decisions before streaming", () => {
  it.each(["/vacantes/not-a-uuid", "/vacantes/not-a-uuid/postular"])("rewrites %s outside the loading ancestry to the branded 404", (path) => {
    const response = middleware(request(path));
    expect(response.status).toBe(404);
    expect(response.headers.get("x-middleware-rewrite")).toBe(`${origin}/vacante-no-encontrada`);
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

  it.each(["/", "/vacante-no-encontrada", "/api/jobs", "/candidato", "/vacantes/a/other", "/vacantes/a/postular/extra", "/vacantes-extra"])("does not match unrelated %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
  });

  it.each(["/vacantes", `/vacantes/${id}`, `/vacantes/${id}/postular`])("matches %s", (url) => {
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
