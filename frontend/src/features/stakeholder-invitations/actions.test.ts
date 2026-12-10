import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/server", async () => await import("@/lib/api/requestJson"));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "https://api.example.test", apiTimeoutMs: 100 } }));
vi.mock("@/lib/auth/action-session", () => ({ getActionAccessToken: vi.fn() }));
import { getActionAccessToken } from "@/lib/auth/action-session";
import {
  acceptStakeholderInvitationAction, createStakeholderInvitationAction, listStakeholderInvitationsAction, revokeStakeholderInvitationAction,
} from "./actions";
import { acceptBody, companyId, createdInvitation, invitationId, memberId, pendingInvitation, urlToken } from "./test-fixtures";

const fetchMock = vi.fn();
beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("fetch", fetchMock); vi.mocked(getActionAccessToken).mockResolvedValue(" private-token "); });
afterEach(() => vi.unstubAllGlobals());
const envelope = (status: number, code: string) => Response.json({ error: "private backend message", code }, { status });
const call = (index = 0) => ({ url: String(fetchMock.mock.calls[index][0]), init: fetchMock.mock.calls[index][1] as RequestInit });

it("creates with the session token and returns the token-bearing 201 once", async () => {
  fetchMock.mockResolvedValue(Response.json(createdInvitation(), { status: 201 }));
  expect(await createStakeholderInvitationAction()).toEqual({ ok: true, invitation: createdInvitation() });
  const { url, init } = call();
  expect(url).toBe("https://api.example.test/v2/me/company/stakeholder-invitations");
  expect(init).toMatchObject({ method: "POST", redirect: "error" });
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer private-token");
});

it("maps 422 invitation_limit_reached to the limit and never leaks the backend text", async () => {
  fetchMock.mockResolvedValue(envelope(422, "invitation_limit_reached"));
  const result = await createStakeholderInvitationAction();
  expect(result).toEqual({ ok: false, reason: "limit_reached", reference: { status: 422, code: "invitation_limit_reached" } });
  expect(JSON.stringify(result)).not.toContain("private backend message");
});

it("treats a 200 instead of the contract's 201 as an unrecognized create", async () => {
  fetchMock.mockResolvedValue(Response.json(createdInvitation()));
  expect(await createStakeholderInvitationAction()).toMatchObject({ ok: false, reason: "unrecognized_response" });
});

it("lists pending invitations without any token", async () => {
  fetchMock.mockResolvedValue(Response.json({ items: [pendingInvitation()] }));
  expect(await listStakeholderInvitationsAction()).toEqual({ ok: true, items: [pendingInvitation()] });
  expect(call().url).toBe("https://api.example.test/v2/me/company/stakeholder-invitations");
  fetchMock.mockResolvedValue(Response.json({ items: [{ ...pendingInvitation(), url_token: urlToken }] }));
  expect(await listStakeholderInvitationsAction()).toMatchObject({ ok: false, reason: "unrecognized_response" });
});

it.each([
  [401, "unauthenticated", "unauthenticated"],
  [403, "forbidden", "forbidden"],
  [500, "internal_error", "server_error"],
  [502, "anything", "server_error"],
  [418, "teapot", "unrecognized_response"],
] as const)("maps a %s %s on reads and writes to «%s»", async (status, code, reason) => {
  fetchMock.mockImplementation(async () => envelope(status, code));
  expect(await listStakeholderInvitationsAction()).toMatchObject({ ok: false, reason, reference: { status } });
  expect(await createStakeholderInvitationAction()).toMatchObject({ ok: false, reason, reference: { status } });
  expect(await revokeStakeholderInvitationAction(invitationId)).toMatchObject({ ok: false, reason, reference: { status } });
});

it("reports no response on a network failure", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"));
  expect(await listStakeholderInvitationsAction()).toEqual({ ok: false, reason: "no_response", reference: {} });
  expect(await revokeStakeholderInvitationAction(invitationId)).toEqual({ ok: false, reason: "no_response", reference: {} });
  expect(await acceptStakeholderInvitationAction(urlToken)).toEqual({ ok: false, reason: "no_response", reference: {} });
});

it("revokes with DELETE and accepts the idempotent 204 (unknown, used or other-company ids too)", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
  expect(await revokeStakeholderInvitationAction(invitationId)).toEqual({ ok: true });
  const { url, init } = call();
  expect(url).toBe(`https://api.example.test/v2/me/company/stakeholder-invitations/${invitationId}`);
  expect(init).toMatchObject({ method: "DELETE", redirect: "error", cache: "no-store" });
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer private-token");
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  expect(await revokeStakeholderInvitationAction(invitationId)).toMatchObject({ ok: false, reason: "unrecognized_response" });
});

it("refuses a malformed invitation id before any request", async () => {
  expect(await revokeStakeholderInvitationAction("../members")).toEqual({ ok: false, reason: "invalid_request", reference: {} });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("answers unauthenticated without a request when there is no session", async () => {
  vi.mocked(getActionAccessToken).mockResolvedValue(null);
  expect(await createStakeholderInvitationAction()).toEqual({ ok: false, reason: "unauthenticated", reference: {} });
  expect(await listStakeholderInvitationsAction()).toEqual({ ok: false, reason: "unauthenticated", reference: {} });
  expect(await revokeStakeholderInvitationAction(invitationId)).toEqual({ ok: false, reason: "unauthenticated", reference: {} });
  expect(await acceptStakeholderInvitationAction(urlToken)).toEqual({ ok: false, reason: "unauthenticated", reference: {} });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("accepts by posting the token in the body, never in the URL", async () => {
  fetchMock.mockResolvedValue(Response.json(acceptBody));
  expect(await acceptStakeholderInvitationAction(urlToken)).toEqual({ ok: true, companyId, memberId, role: "stakeholder" });
  const { url, init } = call();
  expect(url).toBe("https://api.example.test/v2/me/stakeholder-invitations/accept");
  expect(url).not.toContain(urlToken);
  expect(init).toMatchObject({ method: "POST", redirect: "error", body: JSON.stringify({ token: urlToken }) });
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer private-token");
});

it("treats the same-user replay (200, same body) exactly like the first accept", async () => {
  fetchMock.mockImplementation(async () => Response.json(acceptBody));
  const first = await acceptStakeholderInvitationAction(urlToken);
  expect(await acceptStakeholderInvitationAction(urlToken)).toEqual(first);
});

it.each([
  [404, "invitation_invalid", "invitation_invalid"],
  [403, "candidate_account", "candidate_account"],
  [409, "already_company_member", "already_company_member"],
  [400, "invalid_request", "invitation_invalid"],
  [401, "unauthenticated", "unauthenticated"],
  [500, "internal_error", "server_error"],
  [403, "forbidden", "unrecognized_response"],
  [409, "conflict", "unrecognized_response"],
] as const)("maps an accept %s %s to «%s» without echoing the token or the backend text", async (status, code, reason) => {
  fetchMock.mockResolvedValue(envelope(status, code));
  const result = await acceptStakeholderInvitationAction(urlToken);
  expect(result).toMatchObject({ ok: false, reason, reference: { status } });
  expect(JSON.stringify(result)).not.toContain(urlToken);
  expect(JSON.stringify(result)).not.toContain("private backend message");
});

it("S6b: returns the accepted role, recruiter as sent and stakeholder when the old backend omits it", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ ...acceptBody, role: "recruiter" }));
  expect(await acceptStakeholderInvitationAction(urlToken)).toEqual({ ok: true, companyId, memberId, role: "recruiter" });
  fetchMock.mockResolvedValueOnce(Response.json({ company_id: companyId, member_id: memberId }));
  expect(await acceptStakeholderInvitationAction(urlToken)).toEqual({ ok: true, companyId, memberId, role: "stakeholder" });
});

it("rejects an accept body with a role outside the invitation roles", async () => {
  fetchMock.mockResolvedValue(Response.json({ ...acceptBody, role: "owner" }));
  expect(await acceptStakeholderInvitationAction(urlToken)).toMatchObject({ ok: false, reason: "unrecognized_response" });
});

it.each([
  [403, "candidate_account", "candidate_account"],
  [400, "invalid_request", "invitation_invalid"],
  [404, "invitation_invalid", "invitation_invalid"],
] as const)("lets the API judge a malformed token so the account type is checked first (%s %s → «%s»)", async (status, code, reason) => {
  fetchMock.mockResolvedValue(envelope(status, code));
  expect(await acceptStakeholderInvitationAction("abc/def?x=1")).toMatchObject({ ok: false, reason, reference: { status } });
  const { url, init } = call();
  expect(url).toBe("https://api.example.test/v2/me/stakeholder-invitations/accept");
  expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ token: "abc/def?x=1" }) });
});

it("D11: creates with an empty body without a note and sends {note} only when filled (trimmed)", async () => {
  fetchMock.mockImplementation(async () => Response.json(createdInvitation(), { status: 201 }));
  await createStakeholderInvitationAction();
  expect(call(0).init.body).toBeUndefined();
  await createStakeholderInvitationAction({});
  await createStakeholderInvitationAction({ note: "   " });
  expect(call(1).init.body).toBeUndefined();
  expect(call(2).init.body).toBeUndefined();
  expect(await createStakeholderInvitationAction({ note: "  Para Luis  " })).toEqual({ ok: true, invitation: createdInvitation() });
  expect(call(3).init).toMatchObject({ method: "POST", body: JSON.stringify({ note: "Para Luis" }) });
});
it("D11: returns the note from the create response and the list when the backend sends it", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ ...createdInvitation(), note: "Para Luis" }, { status: 201 }));
  expect(await createStakeholderInvitationAction({ note: "Para Luis" })).toMatchObject({ ok: true, invitation: { note: "Para Luis" } });
  fetchMock.mockResolvedValueOnce(Response.json({ items: [{ ...pendingInvitation(), note: null }, { ...pendingInvitation(), note: "Para Luis" }] }));
  expect(await listStakeholderInvitationsAction()).toMatchObject({ ok: true, items: [{ note: null }, { note: "Para Luis" }] });
});
it.each(["a".repeat(81), "con\nsalto"])("D11: never calls the API for the invalid note %j", async note => {
  expect(await createStakeholderInvitationAction({ note })).toEqual({ ok: false, reason: "invalid_note", reference: {} });
  expect(fetchMock).not.toHaveBeenCalled();
});
it("D11: maps the backend 400 validation_error on the note field to «invalid_note», and other 400s stay generic", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: "private backend message", code: "validation_error", fields: [{ field: "note", code: "invalid" }] }, { status: 400 }));
  const result = await createStakeholderInvitationAction({ note: "x" });
  expect(result).toEqual({ ok: false, reason: "invalid_note", reference: { status: 400, code: "validation_error" } });
  expect(JSON.stringify(result)).not.toContain("private backend message");
  fetchMock.mockResolvedValueOnce(Response.json({ error: "m", code: "validation_error", fields: [{ field: "other", code: "invalid" }] }, { status: 400 }));
  expect(await createStakeholderInvitationAction({ note: "x" })).toMatchObject({ ok: false, reason: "unrecognized_response" });
});

it("S6a: sends {role:\"recruiter\"} (and {note, role} with a note) and returns the role from the 201", async () => {
  fetchMock.mockImplementation(async () => Response.json(createdInvitation({ role: "recruiter" }), { status: 201 }));
  expect(await createStakeholderInvitationAction({ role: "recruiter" })).toEqual({ ok: true, invitation: createdInvitation({ role: "recruiter" }) });
  expect(call(0).init).toMatchObject({ method: "POST", body: JSON.stringify({ role: "recruiter" }) });
  await createStakeholderInvitationAction({ note: "  Para Ana ", role: "recruiter" });
  expect(call(1).init.body).toBe(JSON.stringify({ note: "Para Ana", role: "recruiter" }));
});
it("S6a: the stakeholder role sends exactly what it sends today (no body, or {note}) so the old backend keeps working", async () => {
  fetchMock.mockImplementation(async () => Response.json(createdInvitation({ role: "stakeholder" }), { status: 201 }));
  expect(await createStakeholderInvitationAction({ role: "stakeholder" })).toMatchObject({ ok: true, invitation: { role: "stakeholder" } });
  expect(call(0).init.body).toBeUndefined();
  await createStakeholderInvitationAction({ role: "stakeholder", note: "Para Luis" });
  expect(call(1).init.body).toBe(JSON.stringify({ note: "Para Luis" }));
});
it.each(["owner", "", "Recruiter"])("S6a: refuses the unknown role %j before any request", async role => {
  expect(await createStakeholderInvitationAction({ role } as never)).toEqual({ ok: false, reason: "invalid_request", reference: {} });
  expect(fetchMock).not.toHaveBeenCalled();
});
it("S6b: decodes list items with role recruiter, absent or null", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ items: [pendingInvitation({ role: "recruiter" }), pendingInvitation(), { ...pendingInvitation(), role: null }] }));
  expect(await listStakeholderInvitationsAction()).toEqual({ ok: true, items: [pendingInvitation({ role: "recruiter" }), pendingInvitation(), pendingInvitation({ role: null })] });
  fetchMock.mockResolvedValueOnce(Response.json({ items: [{ ...pendingInvitation(), role: "owner" }] }));
  expect(await listStakeholderInvitationsAction()).toMatchObject({ ok: false, reason: "unrecognized_response" });
});
