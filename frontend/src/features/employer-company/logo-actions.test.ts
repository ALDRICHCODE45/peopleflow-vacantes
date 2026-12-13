import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/action-session", () => ({ getActionAccessToken: vi.fn() }));
vi.mock("./api/logo-client", () => ({ setCompanyLogo: vi.fn(), removeCompanyLogo: vi.fn() }));
vi.mock("@/features/company-site/api/client", () => ({ getSite: vi.fn() }));
import { getActionAccessToken } from "@/lib/auth/action-session";
import { getSite } from "@/features/company-site/api/client";
import { removeCompanyLogo, setCompanyLogo } from "./api/logo-client";
import { loadSitePublishedAction, removeCompanyLogoAction, setCompanyLogoAction } from "./logo-actions";

const mediaId = "12345678-1234-4123-8123-123456789abc";
const logo = { logo_url: `https://app.staging.peopleflow.tech/media/sitios/${mediaId}`, logo_media_id: mediaId, updated_at: "2026-12-12T10:00:00.123456Z" };
const fail = (status: number, envelope?: { code: string; fields?: { field: string; code: string }[] }) => ({ ok: false as const, error: { kind: "status" as const, status, retryable: false as const }, ...(envelope ? { envelope } : {}) });
beforeEach(() => { vi.resetAllMocks(); vi.mocked(getActionAccessToken).mockResolvedValue("secret"); });

it("sets the logo once with the session token and returns only the confirmed logo", async () => {
  vi.mocked(setCompanyLogo).mockResolvedValue({ ok: true, data: logo });
  expect(await setCompanyLogoAction(mediaId)).toEqual({ kind: "updated", logo });
  expect(setCompanyLogo).toHaveBeenCalledExactlyOnceWith({ token: "secret", mediaId });
});
it.each([undefined, "", "not-a-uuid", `${mediaId}/../x`, 1])("refuses media id %j before calling the backend", async value => {
  expect(await setCompanyLogoAction(value as string)).toEqual({ kind: "invalid_media", reference: {} });
  expect(setCompanyLogo).not.toHaveBeenCalled();
});
it("fails closed without a session for both writes", async () => {
  vi.mocked(getActionAccessToken).mockResolvedValue(null);
  expect(await setCompanyLogoAction(mediaId)).toEqual({ kind: "unauthenticated", reference: {} });
  expect(await removeCompanyLogoAction()).toEqual({ kind: "unauthenticated", reference: {} });
  expect(setCompanyLogo).not.toHaveBeenCalled(); expect(removeCompanyLogo).not.toHaveBeenCalled();
});
it.each([
  [fail(400, { code: "validation_error", fields: [{ field: "media_id", code: "invalid" }] }), { kind: "invalid_media", reference: { status: 400, code: "validation_error" } }],
  [fail(400, { code: "validation_error", fields: [{ field: "other", code: "invalid" }] }), { kind: "unrecognized_response", reference: { status: 400, code: "validation_error" } }],
  [fail(400, { code: "invalid_request" }), { kind: "invalid", reference: { status: 400, code: "invalid_request" } }],
  [fail(400), { kind: "unrecognized_response", reference: { status: 400 } }],
  [fail(401, { code: "unauthenticated" }), { kind: "unauthenticated", reference: { status: 401, code: "unauthenticated" } }],
  [fail(403, { code: "forbidden" }), { kind: "forbidden", reference: { status: 403, code: "forbidden" } }],
  [fail(503, { code: "unavailable" }), { kind: "server_error", reference: { status: 503, code: "unavailable" } }],
  [fail(409, { code: "conflict" }), { kind: "unrecognized_response", reference: { status: 409, code: "conflict" } }],
  [{ ok: false as const, error: { kind: "network" as const, retryable: false as const } }, { kind: "no_response", reference: {} }],
  [{ ok: false as const, error: { kind: "timeout" as const, retryable: false as const } }, { kind: "no_response", reference: {} }],
  [{ ok: false as const, error: { kind: "invalid_response" as const, retryable: false as const } }, { kind: "unrecognized_response", reference: {} }],
])("maps a PUT failure %j to a safe reason", async (failure, expected) => {
  vi.mocked(setCompanyLogo).mockResolvedValue(failure);
  const result = await setCompanyLogoAction(mediaId);
  expect(result).toEqual(expected);
  expect(setCompanyLogo).toHaveBeenCalledTimes(1);
});
it("removes the logo once and reports it removed", async () => {
  vi.mocked(removeCompanyLogo).mockResolvedValue({ ok: true, data: null });
  expect(await removeCompanyLogoAction()).toEqual({ kind: "removed" });
  expect(removeCompanyLogo).toHaveBeenCalledExactlyOnceWith({ token: "secret" });
});
it.each([
  [fail(401), "unauthenticated"], [fail(403), "forbidden"], [fail(503), "server_error"], [fail(500), "server_error"], [fail(404), "unrecognized_response"],
  [{ ok: false as const, error: { kind: "network" as const, retryable: false as const } }, "no_response"],
  [{ ok: false as const, error: { kind: "timeout" as const, retryable: false as const } }, "no_response"],
  [{ ok: false as const, error: { kind: "invalid_response" as const, retryable: false as const } }, "unrecognized_response"],
])("maps a DELETE failure %j to %s", async (failure, kind) => {
  vi.mocked(removeCompanyLogo).mockResolvedValue(failure);
  expect(await removeCompanyLogoAction()).toMatchObject({ kind });
  expect(removeCompanyLogo).toHaveBeenCalledTimes(1);
});
it("sanitizes thrown errors from both writes", async () => {
  vi.mocked(setCompanyLogo).mockRejectedValue(new Error("secret"));
  vi.mocked(removeCompanyLogo).mockRejectedValue(new Error("secret"));
  expect(await setCompanyLogoAction(mediaId)).toEqual({ kind: "no_response", reference: {} });
  expect(await removeCompanyLogoAction()).toEqual({ kind: "no_response", reference: {} });
});
it("tells whether the careers site is published, and nothing else; unknown on any failure", async () => {
  const state = (published: unknown) => ({ kind: "success" as const, etag: "\"1\"", data: { published, draft: { secret: true } } as never });
  vi.mocked(getSite).mockResolvedValueOnce(state({ version: 2, slug: "acme", published_at: "2026-12-12T10:00:00Z" }));
  expect(await loadSitePublishedAction()).toBe(true);
  expect(getSite).toHaveBeenCalledWith("secret");
  vi.mocked(getSite).mockResolvedValueOnce(state(null));
  expect(await loadSitePublishedAction()).toBe(false);
  vi.mocked(getSite).mockResolvedValueOnce({ kind: "uncertain" });
  expect(await loadSitePublishedAction()).toBeNull();
  vi.mocked(getSite).mockRejectedValueOnce(new Error("secret"));
  expect(await loadSitePublishedAction()).toBeNull();
  vi.mocked(getActionAccessToken).mockResolvedValue(null);
  expect(await loadSitePublishedAction()).toBeNull();
});
