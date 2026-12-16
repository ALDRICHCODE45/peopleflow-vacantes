import { beforeEach, describe, expect, it, vi } from "vitest";

const jobs = vi.hoisted(() => ({ getJob: vi.fn() }));
vi.mock("@/features/jobs/api/getJob", () => ({ getJob: jobs.getJob }));

import { applicationReturnTitle } from "./return-vacancy";

const JOB = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const APPLY = `/vacantes/${JOB}/postular`;
beforeEach(() => { jobs.getJob.mockReset(); });

describe("applicationReturnTitle (S5 verify eyebrow)", () => {
  it("names the published vacancy the candidate is applying to", async () => {
    jobs.getJob.mockResolvedValue({ ok: true, data: { title: "Ingeniera Frontend" } });
    await expect(applicationReturnTitle(APPLY)).resolves.toBe("Ingeniera Frontend");
    expect(jobs.getJob).toHaveBeenCalledExactlyOnceWith(JOB);
  });

  it("still names a vacancy that closed meanwhile (410 envelope)", async () => {
    jobs.getJob.mockResolvedValue({ ok: false, error: { kind: "status", status: 410 }, envelope: { data: { title: "Backend Go" } } });
    await expect(applicationReturnTitle(`${APPLY}?origen=sitio`)).resolves.toBe("Backend Go");
  });

  it.each([
    ["a failed read", () => jobs.getJob.mockResolvedValue({ ok: false, error: { kind: "network" } })],
    ["a thrown read", () => jobs.getJob.mockRejectedValue(new Error("down"))],
  ])("is null after %s (generic eyebrow)", async (_case, arrange) => {
    arrange();
    await expect(applicationReturnTitle(APPLY)).resolves.toBeNull();
  });

  it.each([undefined, "/vacantes", `/vacantes/${JOB}`, "//evil.example", `https://evil.example${APPLY}`])("never reads anything for %j", async value => {
    await expect(applicationReturnTitle(value)).resolves.toBeNull();
    expect(jobs.getJob).not.toHaveBeenCalled();
  });
});
