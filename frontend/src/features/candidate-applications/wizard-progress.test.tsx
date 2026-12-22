import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notifyActionResult } from "@/components/feedback/notify";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
// A session that expires mid-application must not cost the candidate their answers.
vi.mock("@/features/candidate/profile-actions", () => ({ loadProfileAction: vi.fn() }));
vi.mock("@/features/identity/actions", () => ({ loadMeAction: vi.fn() }));
vi.mock("@/features/candidate-cvs/actions", () => ({ loadCvsAction: vi.fn() }));
vi.mock("@/features/candidate-cvs/upload", () => ({ uploadCv: vi.fn() }));
vi.mock("./actions", () => ({ loadScreeningAction: vi.fn(), submitApplicationAction: vi.fn(), loadApplicationsAction: vi.fn() }));
vi.mock("@/features/geo/use-geo-catalog", () => ({ useGeoResource: vi.fn(() => ({ status: "success", data: { items: [] }, retry: vi.fn() })) }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn(), dismissActionResult: vi.fn() }));
import { loadProfileAction } from "@/features/candidate/profile-actions";
import { loadMeAction } from "@/features/identity/actions";
import { loadCvsAction } from "@/features/candidate-cvs/actions";
import { cv, library } from "@/features/candidate-cvs/test-fixtures";
import { vacancyDetail } from "@/features/jobs/api/public-fixtures";
import { signOutWithAudit } from "@/lib/audit/sign-out";
import { loadApplicationsAction, loadScreeningAction, submitApplicationAction } from "./actions";
import { APPLICATION_PROGRESS_KEY } from "./application-progress";
import { CandidateApplicationWizard } from "./wizard";
import { id, key, screening, submitted } from "./test-fixtures";

const user = () => userEvent.setup();
const job = { ...vacancyDetail, id };
const signedInAs = (userId: string) => vi.mocked(loadMeAction).mockResolvedValue({ ok: true, data: { role: "candidate", user: { id: userId, full_name: "Ana Pérez", email: "ana@example.test" } } });
const RESTORED = "Recuperamos el avance de tu postulación. Revísalo antes de enviar.";
beforeEach(() => {
  window.sessionStorage.clear();
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.resetAllMocks();
  signedInAs(id);
  vi.mocked(loadProfileAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} });
  vi.mocked(loadCvsAction).mockResolvedValue({ ok: true, data: library });
  vi.mocked(loadScreeningAction).mockResolvedValue({ ok: true, data: screening });
  vi.mocked(submitApplicationAction).mockResolvedValue({ ok: true, data: submitted });
  vi.mocked(loadApplicationsAction).mockResolvedValue({ ok: true, data: { items: [], next_cursor: null } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const mount = () => render(<CandidateApplicationWizard job={job} />);
const next = async () => user().click(screen.getByRole("button", { name: "Continuar" }));
async function toSummary() {
  await screen.findByRole("heading", { name: "Tus datos" }); await next();
  await user().click(await screen.findByRole("radio", { name: cv.name })); await next();
  fireEvent.change(await screen.findByLabelText("Cuéntanos tu experiencia"), { target: { value: "Experiencia Go" } });
  await user().click(screen.getByRole("radio", { name: "Inmediata" })); await next();
  await screen.findByRole("heading", { name: "Revisa y envía" });
}

it("keeps the step, CV and answers when the session expires on submit", async () => {
  vi.mocked(submitApplicationAction).mockResolvedValueOnce({ ok: false, reason: "unauthenticated", reference: {} });
  mount(); await toSummary();
  await user().click(screen.getByRole("button", { name: "Enviar postulación" }));
  expect(await screen.findByText("Tu sesión expiró")).toBeVisible();
  expect(screen.getByText("Guardamos tu avance en esta pestaña. Ingresa para continuar donde te quedaste.")).toBeVisible();
  expect(notifyActionResult).not.toHaveBeenCalled();
  cleanup();

  mount();
  expect(await screen.findByRole("heading", { name: "Revisa y envía" })).toBeVisible();
  expect(screen.getByText(RESTORED)).toBeVisible();
  expect(screen.getByText("Experiencia Go")).toBeVisible();
  await user().click(screen.getByRole("button", { name: "Enviar postulación" }));
  await screen.findByText("Postulación enviada");
  expect(vi.mocked(submitApplicationAction).mock.lastCall?.[2]).toMatchObject({ cv_id: cv.id, answers: [{ question_id: id, text: "Experiencia Go" }, expect.anything()] });
  expect(window.sessionStorage.getItem(APPLICATION_PROGRESS_KEY)).toBeNull();
});

it("never shows one candidate's progress to another", async () => {
  mount(); await toSummary(); cleanup();
  signedInAs(key); mount();
  expect(await screen.findByRole("heading", { name: "Tus datos" })).toBeVisible();
  expect(screen.queryByText(RESTORED)).toBeNull();
  await waitFor(() => expect(window.sessionStorage.getItem(APPLICATION_PROGRESS_KEY)).toBeNull());
});

it("asks again when the questions changed, keeping the CV", async () => {
  mount(); await toSummary(); cleanup();
  vi.mocked(loadScreeningAction).mockResolvedValue({ ok: true, data: { ...screening, questionnaire_revision: "revision-2" } });
  mount();
  expect(await screen.findByLabelText("Cuéntanos tu experiencia")).toHaveValue("");
  expect(screen.getByText("Las preguntas cambiaron. Revisa tus respuestas.")).toBeVisible();
});

it("returns to the CV step when the chosen CV no longer exists, keeping the answers", async () => {
  mount(); await toSummary(); cleanup();
  vi.mocked(loadCvsAction).mockResolvedValue({ ok: true, data: { ...library, items: library.items.map(item => ({ ...item, id: key.replace("b12", "e12") })) } });
  mount();
  expect(await screen.findByText("Ese CV ya no está en tu biblioteca. Elige otro.")).toBeVisible();
  await user().click(screen.getByRole("radio", { name: cv.name })); await next();
  expect(await screen.findByLabelText("Cuéntanos tu experiencia")).toHaveValue("Experiencia Go");
});

it("forgets the progress on an explicit sign-out", async () => {
  mount(); await toSummary();
  expect(window.sessionStorage.getItem(APPLICATION_PROGRESS_KEY)).not.toBeNull();
  await signOutWithAudit("/", { endSession: async () => {}, signOut: async () => {}, timeoutMs: 10 });
  expect(window.sessionStorage.getItem(APPLICATION_PROGRESS_KEY)).toBeNull();
});
