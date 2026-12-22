import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import type { IdentityState } from "@/features/identity/identity-session";
vi.mock("@/features/candidate/profile-actions", () => ({ loadProfileAction: vi.fn() }));
vi.mock("@/features/identity/actions", () => ({ loadMeAction: vi.fn() }));
vi.mock("@/features/candidate-cvs/actions", () => ({ loadCvsAction: vi.fn() }));
vi.mock("@/features/candidate-cvs/upload", () => ({ uploadCv: vi.fn() }));
vi.mock("./actions", () => ({ loadScreeningAction: vi.fn(), submitApplicationAction: vi.fn(), loadApplicationsAction: vi.fn() }));
vi.mock("@/features/geo/use-geo-catalog", () => ({ useGeoResource: vi.fn(() => ({ status: "success", data: { items: [] }, retry: vi.fn() })) }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn(), dismissActionResult: vi.fn() }));
// The session context the vacancy detail shares; one stable object, like the real provider between renders.
const session = vi.hoisted(() => ({ current: { status: "loading" } as Partial<IdentityState> }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => session.current }));
import { loadProfileAction } from "@/features/candidate/profile-actions";
import { loadMeAction } from "@/features/identity/actions";
import { loadCvsAction } from "@/features/candidate-cvs/actions";
import { cv, library } from "@/features/candidate-cvs/test-fixtures";
import { PublicApplyLink } from "@/features/jobs/components/public-apply-link";
import { loadApplicationsAction, loadScreeningAction, submitApplicationAction } from "./actions";
import { CandidateApplicationWizard } from "./wizard";
import { id, key, page, screening, submitted } from "./test-fixtures";
const job = { id, title: "Backend Go", company: { name: "Acme" } };
const candidate = { role: "candidate" as const, user: { id, full_name: "Ana Pérez", email: "ana@example.test" } };
const mount = () => render(<CandidateApplicationWizard job={job} />);
const applied = (status: "submitted" | "in_process" | "closed") => ({ ok: true as const, data: { ...page, items: [{ ...page.items[0], status }] } });
const none = { ok: true as const, data: { items: [], next_cursor: null } };
beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.resetAllMocks();
  session.current = { status: "loading" };
  vi.mocked(loadProfileAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} });
  // A fresh identity per read, like the real action.
  vi.mocked(loadMeAction).mockImplementation(async () => ({ ok: true, data: { ...candidate } }));
  vi.mocked(loadCvsAction).mockResolvedValue({ ok: true, data: library });
  vi.mocked(loadScreeningAction).mockResolvedValue({ ok: true, data: screening });
  vi.mocked(submitApplicationAction).mockResolvedValue({ ok: true, data: submitted });
  vi.mocked(loadApplicationsAction).mockResolvedValue(none);
});
afterEach(() => { window.sessionStorage.clear(); cleanup(); vi.unstubAllGlobals(); });

it.each([
  ["submitted", "Enviada"],
  ["in_process", "En proceso"],
  ["closed", "Cerrada"],
] as const)("shows the already-applied result before step 1 for a %s application", async (status, label) => {
  vi.mocked(loadApplicationsAction).mockResolvedValue(applied(status));
  mount();
  const heading = await screen.findByRole("heading", { name: "Ya te postulaste a esta vacante" });
  const card = heading.closest('[data-slot="card"]')!;
  expect(card.querySelector('[data-slot="card-header"] [data-slot="badge"]')).toHaveTextContent(label);
  expect(screen.getByRole("link", { name: "Ver mi postulación" })).toHaveAttribute("href", `/candidato/postulaciones?postulacion=${key}`);
  expect(screen.getByRole("link", { name: "Ver mi postulación" })).toHaveClass("bg-primary", "w-full", "sm:w-auto");
  expect(screen.queryByRole("heading", { name: "Tus datos" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Continuar" })).toBeNull();
  expect(submitApplicationAction).not.toHaveBeenCalled();
});
it("keeps the loading skeleton while the pre-check is pending, never flashing step 1", async () => {
  vi.mocked(loadApplicationsAction).mockReturnValue(new Promise(() => {}));
  mount();
  await waitFor(() => expect(loadScreeningAction).toHaveBeenCalled());
  await waitFor(() => expect(loadCvsAction).toHaveBeenCalled());
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(screen.getByRole("status")).toHaveTextContent("Cargando postulación");
  expect(screen.queryByRole("heading", { name: "Tus datos" })).toBeNull();
});
it.each([
  ["no application for this vacancy", () => vi.mocked(loadApplicationsAction).mockResolvedValue(none)],
  ["a failed lookup (the 409 at submit still guards it)", () => vi.mocked(loadApplicationsAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} })],
] as const)("opens step 1 after %s", async (_, arrange) => {
  arrange();
  mount();
  expect(await screen.findByRole("heading", { name: "Tus datos" })).toBeVisible();
  expect(screen.queryByText("Ya te postulaste a esta vacante")).toBeNull();
});
it.each([
  ["a recruiter", { ok: true as const, data: { role: "recruiter" as const, user: candidate.user } }],
  ["a visitor", { ok: false as const, reason: "unauthenticated" as const, reference: {} }],
])("never reads candidate applications for %s", async (_, me) => {
  vi.mocked(loadMeAction).mockResolvedValue(me);
  mount();
  await waitFor(() => expect(loadMeAction).toHaveBeenCalled());
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(loadApplicationsAction).not.toHaveBeenCalled();
});
it("refreshes the vacancy detail's lookup after a successful submit, so returning shows «Ya te postulaste»", async () => {
  session.current = { status: "ready", result: { ok: true, data: { ...candidate } } };
  render(<><PublicApplyLink jobId={id} /><CandidateApplicationWizard job={job} /></>);
  await screen.findByRole("heading", { name: "Tus datos" });
  expect(screen.getByRole("link", { name: "Postularme" })).toBeVisible();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await user.click(await screen.findByRole("radio", { name: cv.name }));
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await user.type(screen.getByLabelText("Cuéntanos tu experiencia"), "Experiencia Go");
  await user.click(screen.getByRole("radio", { name: "Inmediata" }));
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  vi.mocked(loadApplicationsAction).mockResolvedValue(applied("submitted"));
  await user.click(screen.getByRole("button", { name: "Enviar postulación" }));
  expect(await screen.findByRole("heading", { name: "Postulación enviada" })).toBeVisible();
  // P3: the sent state has its own «Ver mi postulación» beside the detail's link; both open the same application.
  await waitFor(() => expect(screen.getAllByRole("link", { name: "Ver mi postulación" })).toHaveLength(2));
  for (const link of screen.getAllByRole("link", { name: "Ver mi postulación" })) expect(link).toHaveAttribute("href", `/candidato/postulaciones?postulacion=${key}`);
  expect(screen.queryByRole("link", { name: "Postularme" })).toBeNull();
});
