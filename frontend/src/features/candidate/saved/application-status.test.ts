import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/features/candidate-applications/actions", () => ({ loadApplicationsAction: vi.fn() }));
import { loadApplicationsAction } from "@/features/candidate-applications/actions";
import type { ApplicationsPage } from "@/features/candidate-applications/model";
import { findApplicationForJob } from "./application-status";

type Item = ApplicationsPage["items"][number];
const jobId = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const other = "0198f5a2-7c1b-7ddd-9c2e-bbbbbbbbbbbb";
const item = (vacancyId: string, id = "0198f5a2-7c1b-7ddd-9c2e-aaaaaaaaaaaa"): Item => ({ id, vacancy: { id: vacancyId, title: "Software Developer", state: "open" },
  company: { id, name: "Trust People Company" }, applied_at: "2026-11-20T12:00:00Z", status: "in_process", message: null });
const page = (items: Item[], next_cursor: string | null) => ({ ok: true as const, data: { items, next_cursor } });
beforeEach(() => { vi.mocked(loadApplicationsAction).mockReset(); });

it("stops at the page that holds the vacancy", async () => {
  vi.mocked(loadApplicationsAction).mockResolvedValueOnce(page([item(other)], "c1")).mockResolvedValueOnce(page([item(jobId)], "c2"));
  await expect(findApplicationForJob(jobId)).resolves.toMatchObject({ vacancy: { id: jobId } });
  expect(loadApplicationsAction).toHaveBeenCalledTimes(2);
  expect(loadApplicationsAction).toHaveBeenNthCalledWith(1, { limit: 50 });
  expect(loadApplicationsAction).toHaveBeenNthCalledWith(2, { limit: 50, cursor: "c1" });
});
it("resolves null when the list ends without this vacancy", async () => {
  vi.mocked(loadApplicationsAction).mockResolvedValue(page([item(other)], null));
  await expect(findApplicationForJob(jobId)).resolves.toBeNull();
});
it("reads at most four pages, like the saved list join", async () => {
  vi.mocked(loadApplicationsAction).mockResolvedValue(page([item(other)], "more"));
  await expect(findApplicationForJob(jobId)).resolves.toBeNull();
  expect(loadApplicationsAction).toHaveBeenCalledTimes(4);
});
it.each([
  ["a typed failure", () => vi.mocked(loadApplicationsAction).mockResolvedValue({ ok: false, reason: "server_error", reference: { status: 503 } })],
  ["a rejected action", () => vi.mocked(loadApplicationsAction).mockRejectedValue(new Error("network"))],
] as const)("throws after %s with nothing found, so a later mount retries", async (_, arrange) => {
  arrange();
  await expect(findApplicationForJob(jobId)).rejects.toThrow();
});
it("treats a failure after earlier pages as unknown, never as «not applied»", async () => {
  vi.mocked(loadApplicationsAction).mockResolvedValueOnce(page([item(other)], "c1")).mockResolvedValueOnce({ ok: false, reason: "no_response", reference: {} });
  await expect(findApplicationForJob(jobId)).rejects.toThrow();
});
