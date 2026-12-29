import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const { mockCall, mockNoContent } = vi.hoisted(() => ({ mockCall: vi.fn(), mockNoContent: vi.fn() }));
vi.mock("@/features/clients/call", async () => {
  const actual = await vi.importActual<typeof import("@/features/clients/call")>("@/features/clients/call");
  return { ...actual, call: mockCall, noContent: mockNoContent };
});

import { getClientView, setContactSees, changeClientView } from "./client";

const token = "tok", vacancy = "aaaaaaaa-0000-4000-8000-000000000001", contact = "bbbbbbbb-0000-4000-8000-000000000001";
beforeEach(() => { vi.resetAllMocks(); });

describe("client view API", () => {
  it("GET job-drafts/{id}/client", async () => {
    mockCall.mockResolvedValueOnce({ ok: true, data: {} });
    await getClientView(token, vacancy);
    expect(mockCall).toHaveBeenCalledWith(token, `job-drafts/${vacancy}/client`, [vacancy], expect.anything());
    expect(mockCall.mock.calls[0][4]).toBeUndefined();
  });

  it("PUT job-drafts/{id}/client/contacts/{contact} with { sees }", async () => {
    mockNoContent.mockResolvedValueOnce({ ok: true, data: null });
    await setContactSees(token, vacancy, contact, true);
    expect(mockNoContent).toHaveBeenCalledWith(token, `job-drafts/${vacancy}/client/contacts/${contact}`, "PUT", { sees: true });
  });

  it("PUT job-drafts/{id}/client-view with version and portal fields", async () => {
    mockCall.mockResolvedValueOnce({ ok: true, data: {} });
    const body = { version: 2, progress: true, people: false, agreements: true, documents: true, times: false };
    await changeClientView(token, vacancy, body);
    expect(mockCall).toHaveBeenCalledWith(token, `job-drafts/${vacancy}/client-view`, [vacancy], expect.anything(), { method: "PUT", body, status: 200 });
  });

  it("rejects invalid IDs for contacts PUT", async () => {
    const result = await setContactSees(token, "not-a-uuid", contact, true);
    expect(result).toEqual({ ok: false, code: "invalid_request", reference: {} });
    expect(mockNoContent).not.toHaveBeenCalled();
  });
});
