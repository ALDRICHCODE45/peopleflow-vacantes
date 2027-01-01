import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { adjustAutomation, assignTemplateUse, changeVacancyTemplate, createTemplate, getAsTemplate, getVacancyTemplate } from "./client";
import { approval, direct, template } from "./testing";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/server", () => import("@/lib/api/requestJson"));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://api.test", apiTimeoutMs: 8000 } }));

const vacancy = "aaaaaaaa-0000-4000-8000-000000000001", client = "cccccccc-0000-4000-8000-000000000001", one = template(1), base = "http://api.test/v2/me/company";
const settings = { template: { id: one.id, version: 1, name: one.name }, settings: { schema_version: 1, columns: {}, client: direct.client, interview: direct.interview }, can_change: true };
const parsed = { ...settings, version: 0, automations: [] };
const fetchMock = vi.fn();
const answers = (status: number, body?: unknown) => fetchMock.mockResolvedValueOnce(new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const sent = () => { const [url, init] = fetchMock.mock.lastCall as [string | URL, RequestInit]; return [init.method, String(url).replace(base, ""), init.body ? JSON.parse(init.body as string) : undefined]; };

beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());

it("reads and changes the template of a vacancy", async () => {
  answers(200, settings);
  expect(await getVacancyTemplate("t", vacancy)).toEqual({ ok: true, data: parsed });
  expect(sent()).toEqual(["GET", `/job-drafts/${vacancy}/process-template`, undefined]);
  answers(200, settings);
  expect(await changeVacancyTemplate("t", vacancy, one.id)).toEqual({ ok: true, data: parsed });
  expect(sent()).toEqual(["PUT", `/job-drafts/${vacancy}/process-template`, { template_id: one.id }]);
  answers(409, { error: "no", code: "vacancy_already_published" });
  expect(await changeVacancyTemplate("t", vacancy, one.id)).toMatchObject({ ok: false, code: "vacancy_already_published" });
});

it("reads a vacancy as a template, and creates one with the id of the page", async () => {
  answers(200, { definition: approval });
  expect(await getAsTemplate("t", vacancy)).toEqual({ ok: true, data: { definition: approval } });
  expect(sent()).toEqual(["GET", `/job-drafts/${vacancy}/as-template`, undefined]);
  answers(200, one);
  expect(await createTemplate("t", one.id, "Nuestra", approval)).toMatchObject({ ok: true });
  expect(sent()).toEqual(["POST", "/process-templates", { id: one.id, name: "Nuestra", definition: { ...approval, substates: [] } }]);
});

it("says which one a client uses, or that it has none of its own", async () => {
  answers(204);
  expect(await assignTemplateUse("t", client, one.id)).toEqual({ ok: true, data: null });
  expect(sent()).toEqual(["PUT", "/process-template-uses", { client_id: client, template_id: one.id }]);
  answers(204);
  await assignTemplateUse("t", client, null);
  expect(sent()[2]).toEqual({ client_id: client, template_id: null });
  answers(404, { error: "no", code: "not_found" });
  expect(await assignTemplateUse("t", client, one.id)).toMatchObject({ ok: false, code: "not_found" });
});

it("asks for nothing with something that is not an id", async () => {
  expect(await changeVacancyTemplate("t", vacancy, "../x")).toMatchObject({ ok: false, code: "invalid_request" });
  expect(await getAsTemplate("t", "../x")).toMatchObject({ ok: false, code: "invalid_request" });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("adjusts an automation and reads a 409 conflict", async () => {
  const stage = "bbbbbbbb-0000-4000-8000-000000000001";
  const withAuto = { ...settings, version: 2, automations: [{ stage_id: stage, stage_name: "Screening", next_name: "OK", kind: "advance", when: "checklist_done", mode: "propose", to: null, text: null, enabled: true, applies: true }] };
  answers(200, withAuto);
  const result = await adjustAutomation("t", vacancy, stage, "advance", { version: 1, enabled: true, mode: "propose" });
  expect(result).toMatchObject({ ok: true });
  expect(sent()).toEqual(["PUT", `/job-drafts/${vacancy}/automations/${stage}/advance`, { version: 1, enabled: true, mode: "propose" }]);
  answers(409, { code: "process_settings_changed", data: { current: withAuto } });
  const conflict = await adjustAutomation("t", vacancy, stage, "advance", { version: 1, enabled: false });
  expect(conflict).toMatchObject({ ok: false, code: "process_settings_changed" });
});
