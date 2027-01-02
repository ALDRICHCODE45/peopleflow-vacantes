import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "https://api.test", apiTimeoutMs: 1000 } }));
import { answerRun, finishArrivals } from "./client";

const vacancy = "123e4567-e89b-42d3-a456-426614174000", run = "223e4567-e89b-42d3-a456-426614174000", asked = vi.fn();
beforeEach(() => { asked.mockReset().mockResolvedValue(new Response(null, { status: 204 })); vi.stubGlobal("fetch", asked); });
const sent = () => { const [url, init] = asked.mock.lastCall!; return [init.method, new URL(url).pathname, init.body]; };

it("answers a rule, and says that somebody saw to those who arrived", async () => {
  expect(await answerRun("t", vacancy, run, "accept")).toEqual({ ok: true, data: null });
  expect(sent()).toEqual(["POST", `/v2/me/company/job-drafts/${vacancy}/automation-runs/${run}/accept`, undefined]);
  await finishArrivals("t", vacancy, [run]);
  expect(sent()).toEqual(["POST", `/v2/me/company/job-drafts/${vacancy}/arrivals/done`, JSON.stringify({ participation_ids: [run] })]);
});
it("a yes may say why they go on without what their column asks for, and brings what they lack", async () => {
  await answerRun("t", vacancy, run, "accept", "Urge");
  expect(sent()[2]).toBe(JSON.stringify({ skip_reason: "Urge" }));
  const data = { stage_id: run, stage_name: "Screening", needs: [{ kind: "checklist_done", met: false }], can_skip: false };
  asked.mockResolvedValueOnce(Response.json({ error: "x", code: "stage_needs_pending", data }, { status: 409 }));
  expect(await answerRun("t", vacancy, run, "accept")).toMatchObject({ ok: false, code: "stage_needs_pending", data });
});
it("says why it was refused, and sends nothing that is not an id", async () => {
  asked.mockResolvedValueOnce(Response.json({ error: "x", code: "automation_cannot_undo" }, { status: 409 }));
  expect(await answerRun("t", vacancy, run, "undo")).toMatchObject({ ok: false, code: "automation_cannot_undo" });
  asked.mockClear();
  expect(await answerRun("t", vacancy, "../x", "undo")).toMatchObject({ ok: false, code: "invalid_request" });
  expect(await finishArrivals("t", vacancy, [])).toMatchObject({ ok: false });
  expect(asked).not.toHaveBeenCalled();
});
