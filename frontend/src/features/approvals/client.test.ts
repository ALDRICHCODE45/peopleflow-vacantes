import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://api.test", apiTimeoutMs: 1000 } }));
import { sendApprovalMessage, sendParticipationMessage } from "./client";

const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`, answers = (status: number, body?: object) => { const fetch = vi.fn().mockResolvedValue(new Response(body ? JSON.stringify(body) : null, { status })); vi.stubGlobal("fetch", fetch); return fetch; };
afterEach(() => { vi.unstubAllGlobals(); });

it("sends a question and a reply, that the API answers with 201 and no body", async () => {
  const fetch = answers(201);
  expect(await sendApprovalMessage("t", id(1), id(2), "¿Viaja?")).toEqual({ ok: true, data: null });
  expect(await sendParticipationMessage("t", id(3), id(4), id(5), "Sí")).toEqual({ ok: true, data: null });
  expect(fetch.mock.calls.map(([url, init]) => [String(url), init.method, JSON.parse(init.body)])).toEqual([
    [`http://api.test/v2/me/company/approvals/${id(1)}/messages`, "POST", { id: id(2), body: "¿Viaja?" }],
    [`http://api.test/v2/me/company/job-drafts/${id(3)}/participations/${id(4)}/approval/messages`, "POST", { id: id(5), body: "Sí" }],
  ]);
});

it("says who answered before", async () => {
  answers(409, { error: "x", code: "approval_already_answered", data: { answered_by_name: "Olga Dueña", decision: "approved" } });
  expect(await sendApprovalMessage("t", id(1), id(2), "¿Viaja?")).toMatchObject({ ok: false, code: "approval_already_answered", data: { answered_by_name: "Olga Dueña" } });
});
