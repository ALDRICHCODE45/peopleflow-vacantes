import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { IdentityState } from "@/features/identity/identity-session";
import type { ApplicationsPage } from "@/features/candidate-applications/model";
const session = vi.hoisted(() => ({ current: { status: "unauthenticated" } as Partial<IdentityState> }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => session.current }));
vi.mock("@/features/candidate-applications/actions", () => ({ loadApplicationsAction: vi.fn() }));
import { loadApplicationsAction } from "@/features/candidate-applications/actions";
import { ApplicationChannelProvider } from "../application/application-channel";
import { PublicApplyLink } from "./public-apply-link";
const jobId = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const applicationId = "0198f5a2-7c1b-7ddd-9c2e-aaaaaaaaaaaa";
type Item = ApplicationsPage["items"][number];
function application(status: Item["status"], vacancyState: Item["vacancy"]["state"] = "open", vacancyId = jobId, id = applicationId): Item {
  return { id, vacancy: { id: vacancyId, title: "Software Developer", state: vacancyState }, company: { id: applicationId, name: "Trust People Company" },
    applied_at: "2026-11-20T12:00:00Z", status, message: null };
}
const page = (items: Item[], next_cursor: string | null = null) => ({ ok: true as const, data: { items, next_cursor } });
// A fresh identity object per test: the per-identity QueryClient (WeakMap) never leaks a cached lookup between tests.
function candidate() { session.current = { status: "ready", result: { ok: true, data: { role: "candidate", user: { id: "candidate-1", full_name: "Ana Pérez", email: "ana@example.test" } } } }; }
const applyLink = () => screen.getByRole("link", { name: "Postularme" });
beforeEach(() => { vi.mocked(loadApplicationsAction).mockReset(); session.current = { status: "unauthenticated" }; });
afterEach(cleanup);

it("forwards the careers site channel the route resolved into the postular link", () => {
  render(<ApplicationChannelProvider channel="careers_site"><PublicApplyLink jobId={jobId} /></ApplicationChannelProvider>);
  expect(applyLink()).toHaveAttribute("href", `/vacantes/${jobId}/postular?origen=sitio`);
});
it("keeps the plain portal link for the portal channel and without a provider", () => {
  render(<ApplicationChannelProvider channel="portal"><PublicApplyLink jobId={jobId} /></ApplicationChannelProvider>);
  expect(applyLink()).toHaveAttribute("href", `/vacantes/${jobId}/postular`);
  cleanup(); render(<PublicApplyLink jobId={jobId} />);
  expect(applyLink()).toHaveAttribute("href", `/vacantes/${jobId}/postular`);
});
it.each([
  ["a visitor", { status: "unauthenticated" }],
  ["an unresolved session", { status: "loading" }],
  ["an account without a role", { status: "ready", result: { ok: true, data: { role: null, user: null } } }],
] as const)("keeps «Postularme» for %s and never reads applications", (_, state) => {
  session.current = state as Partial<IdentityState>;
  render(<PublicApplyLink jobId={jobId} />);
  expect(applyLink()).toHaveAttribute("href", `/vacantes/${jobId}/postular`);
  expect(loadApplicationsAction).not.toHaveBeenCalled();
});
it("keeps the recruiter note and never reads candidate applications", () => {
  session.current = { status: "ready", result: { ok: true, data: { role: "recruiter", user: { id: "r", full_name: "Reclutadora", email: "r@example.test" } } } as IdentityState["result"] };
  render(<PublicApplyLink jobId={jobId} />);
  expect(screen.getByText("Las postulaciones son para cuentas de candidato")).toBeVisible();
  expect(screen.getByRole("link", { name: "Ir a mi panel" })).toHaveAttribute("href", "/empresa/dashboard");
  expect(screen.queryByRole("link", { name: "Postularme" })).toBeNull();
  expect(loadApplicationsAction).not.toHaveBeenCalled();
});
it("keeps «Postularme» while the candidate's lookup is pending (the /postular pre-check still guards it)", () => {
  candidate();
  vi.mocked(loadApplicationsAction).mockReturnValue(new Promise(() => {}));
  render(<PublicApplyLink jobId={jobId} />);
  expect(applyLink()).toHaveAttribute("href", `/vacantes/${jobId}/postular`);
  expect(screen.queryByText("Ya te postulaste")).toBeNull();
  expect(loadApplicationsAction).toHaveBeenCalledWith({ limit: 50 });
});
it("keeps «Postularme» when the candidate has not applied to this vacancy", async () => {
  candidate();
  vi.mocked(loadApplicationsAction).mockResolvedValue(page([application("in_process", "open", "0198f5a2-7c1b-7ddd-9c2e-bbbbbbbbbbbb")]));
  render(<PublicApplyLink jobId={jobId} />);
  await waitFor(() => expect(loadApplicationsAction).toHaveBeenCalledTimes(1));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(applyLink()).toBeVisible();
  expect(screen.queryByText("Ya te postulaste")).toBeNull();
});
it.each([
  ["submitted", "open", "Enviada"],
  ["in_process", "open", "En proceso"],
  ["closed", "open", "Cerrada"],
  ["in_process", "closed", "Vacante cerrada"],
] as const)("shows «Ya te postulaste» for a %s application on a %s vacancy with the inbox badge «%s»", async (status, state, label) => {
  candidate();
  vi.mocked(loadApplicationsAction).mockResolvedValue(page([application(status, state)]));
  render(<PublicApplyLink jobId={jobId} />);
  const view = await screen.findByRole("link", { name: "Ver mi postulación" });
  expect(view).toHaveAttribute("href", `/candidato/postulaciones?postulacion=${applicationId}`);
  expect(view).toHaveClass("bg-primary", "h-12", "w-full");
  const line = screen.getByText("Ya te postulaste");
  expect(line.closest("p")).toHaveTextContent(`Ya te postulaste ${label}`);
  expect(screen.getByText(label)).toHaveAttribute("data-slot", "badge");
  expect(view).toHaveAccessibleDescription(`Ya te postulaste ${label}`);
  expect(screen.queryByRole("link", { name: "Postularme" })).toBeNull();
});
it("pages the candidate applications until it finds this vacancy, matching its id case-insensitively", async () => {
  candidate();
  vi.mocked(loadApplicationsAction)
    .mockResolvedValueOnce(page([application("submitted", "open", "0198f5a2-7c1b-7ddd-9c2e-bbbbbbbbbbbb", "0198f5a2-7c1b-7ddd-9c2e-cccccccccccc")], "next"))
    .mockResolvedValueOnce(page([application("in_process", "open", jobId.toUpperCase())]));
  render(<PublicApplyLink jobId={jobId} />);
  expect(await screen.findByRole("link", { name: "Ver mi postulación" })).toHaveAttribute("href", `/candidato/postulaciones?postulacion=${applicationId}`);
  expect(screen.getByText("En proceso")).toBeVisible();
  expect(loadApplicationsAction).toHaveBeenLastCalledWith({ limit: 50, cursor: "next" });
});
it.each([
  ["a typed failure", () => vi.mocked(loadApplicationsAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} })],
  ["a rejected action", () => vi.mocked(loadApplicationsAction).mockRejectedValue(new Error("network"))],
] as const)("falls back to «Postularme» after %s", async (_, arrange) => {
  candidate(); arrange();
  render(<PublicApplyLink jobId={jobId} />);
  await waitFor(() => expect(loadApplicationsAction).toHaveBeenCalled());
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(applyLink()).toHaveAttribute("href", `/vacantes/${jobId}/postular`);
  expect(screen.queryByText("Ya te postulaste")).toBeNull();
});
it("shares one lookup between the detail aside and the mobile bar of the same candidate", async () => {
  candidate();
  vi.mocked(loadApplicationsAction).mockResolvedValue(page([application("in_process")]));
  render(<><PublicApplyLink jobId={jobId} /><PublicApplyLink jobId={jobId} /></>);
  expect(await screen.findAllByRole("link", { name: "Ver mi postulación" })).toHaveLength(2);
  expect(loadApplicationsAction).toHaveBeenCalledTimes(1);
});
