import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
// P3 · S3 (design/application-flow/02): stepper, vacancy context, one card per step, result states.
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
import { notifyActionResult } from "@/components/feedback/notify";
import { cv, library } from "@/features/candidate-cvs/test-fixtures";
import { vacancyDetail } from "@/features/jobs/api/public-fixtures";
import { loadApplicationsAction, loadScreeningAction, submitApplicationAction } from "./actions";
import { CandidateApplicationWizard } from "./wizard";
import { id, screening, submitted } from "./test-fixtures";

const user = () => userEvent.setup();
const job = { ...vacancyDetail, id };
beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.resetAllMocks();
  vi.mocked(loadProfileAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} });
  vi.mocked(loadMeAction).mockResolvedValue({ ok: true, data: { role: "candidate", user: { id, full_name: "Ana Pérez", email: "ana@example.test" } } });
  vi.mocked(loadCvsAction).mockResolvedValue({ ok: true, data: library });
  vi.mocked(loadScreeningAction).mockResolvedValue({ ok: true, data: screening });
  vi.mocked(submitApplicationAction).mockResolvedValue({ ok: true, data: submitted });
  vi.mocked(loadApplicationsAction).mockResolvedValue({ ok: true, data: { items: [], next_cursor: null } });
});
afterEach(() => { window.sessionStorage.clear(); cleanup(); vi.unstubAllGlobals(); });

const mount = () => render(<CandidateApplicationWizard job={job} />);
const stepper = () => screen.getByRole("navigation", { name: "Pasos de la postulación" });
const stepCard = () => document.querySelector<HTMLElement>('[data-pf-application-step]')!;
const continueButton = () => within(stepCard()).getByRole("button", { name: "Continuar" });
async function toCv() { await screen.findByRole("heading", { name: "Tus datos" }); await user().click(continueButton()); await screen.findByRole("radio", { name: cv.name }); }
async function toQuestions() { await toCv(); await user().click(screen.getByRole("radio", { name: cv.name })); await user().click(continueButton()); }
async function answer() { fireEvent.change(screen.getByLabelText("Cuéntanos tu experiencia"), { target: { value: "Experiencia Go" } }); await user().click(screen.getByRole("radio", { name: "Inmediata" })); }
async function toSummary() { await toQuestions(); await answer(); await user().click(continueButton()); await screen.findByRole("heading", { name: "Revisa y envía" }); }

it("names every step with its state and marks the current one with aria-current=step", async () => {
  mount(); await screen.findByRole("heading", { name: "Tus datos" });
  const items = within(stepper()).getAllByRole("listitem");
  expect(items.map(item => item.querySelector("[data-step-name]")?.textContent)).toEqual(["Datos", "CV", "Preguntas", "Resumen"]);
  expect(items[0]).toHaveAttribute("aria-current", "step");
  expect(items[0]).toHaveTextContent("En curso");
  expect(items[1]).not.toHaveAttribute("aria-current");
  expect(items[1]).toHaveTextContent("Pendiente");
  // Pending steps are not shortcuts past validation.
  expect(within(stepper()).queryAllByRole("button")).toHaveLength(0);
  await toCv();
  const next = within(stepper()).getAllByRole("listitem");
  expect(next[1]).toHaveAttribute("aria-current", "step");
  expect(next[0]).not.toHaveAttribute("aria-current");
  expect(within(next[0]).getByRole("button", { name: "Datos, listo. Volver a este paso" })).toBeVisible();
  expect(within(stepper()).getAllByRole("button")).toHaveLength(1);
});

it("drops Preguntas from the stepper when the vacancy has no questions", async () => {
  vi.mocked(loadScreeningAction).mockResolvedValue({ ok: true, data: { ...screening, questions: [] } });
  mount(); await screen.findByRole("heading", { name: "Tus datos" });
  expect(within(stepper()).getAllByRole("listitem").map(item => item.querySelector("[data-step-name]")?.textContent)).toEqual(["Datos", "CV", "Resumen"]);
  expect(within(stepCard()).getByText("Paso 1 de 3")).toBeVisible();
});

it("goes back through a completed step, focuses its heading and keeps the answers", async () => {
  mount(); await toSummary();
  await user().click(within(stepper()).getByRole("button", { name: "Preguntas, listo. Volver a este paso" }));
  const heading = await screen.findByRole("heading", { name: "Preguntas de Acme" });
  await waitFor(() => expect(heading).toHaveFocus());
  expect(screen.getByLabelText("Cuéntanos tu experiencia")).toHaveValue("Experiencia Go");
  expect(screen.getByRole("radio", { name: "Inmediata" })).toHaveAttribute("aria-checked", "true");
  await user().click(within(stepper()).getByRole("button", { name: "CV, listo. Volver a este paso" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Elige tu CV" })).toHaveFocus());
  expect(screen.getByRole("radio", { name: cv.name })).toHaveAttribute("aria-checked", "true");
  await user().click(within(stepCard()).getByRole("button", { name: "Atrás" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Tus datos" })).toHaveFocus());
});

it("edits one summary section and returns to the summary with Continuar", async () => {
  mount(); await toSummary();
  await user().click(screen.getByRole("button", { name: "Editar las respuestas" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Preguntas de Acme" })).toHaveFocus());
  fireEvent.change(screen.getByLabelText("Cuéntanos tu experiencia"), { target: { value: "Experiencia Go y SQL" } });
  await user().click(continueButton());
  await waitFor(() => expect(screen.getByRole("heading", { name: "Revisa y envía" })).toHaveFocus());
  expect(within(stepCard()).getByText("Experiencia Go y SQL")).toBeVisible();
  await user().click(screen.getByRole("button", { name: "Editar la expectativa salarial" }));
  await screen.findByRole("heading", { name: "Tus datos" });
  await user().click(continueButton());
  expect(await screen.findByRole("heading", { name: "Revisa y envía" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Editar el CV" })).toBeVisible();
});

it("keeps the vacancy context visible: logo, title, company, salary and modality", async () => {
  mount(); await screen.findByRole("heading", { name: "Tus datos" });
  const aside = screen.getByRole("complementary", { name: "Vacante" });
  expect(aside).toHaveTextContent("Backend Go");
  expect(aside).toHaveTextContent("Acme");
  expect(aside).toHaveTextContent("$30,000 – $40,000");
  expect(aside).toHaveTextContent("MXN");
  expect(aside).toHaveTextContent("Híbrido · Ciudad de México");
  expect(aside).toHaveTextContent("Tiempo completo");
  expect(within(aside).getByRole("link", { name: "Ver la vacante completa" })).toHaveAttribute("href", `/vacantes/${id}`);
  const strip = screen.getByRole("region", { name: "Vacante: Backend Go" });
  expect(strip).toHaveTextContent("Acme · Híbrido");
  expect(strip).toHaveTextContent("$30,000 – $40,000");
});

it("shows only the identity the application sends on Datos, and what you chose so far beside it", async () => {
  mount(); await screen.findByRole("heading", { name: "Tus datos" });
  const card = stepCard();
  expect(within(card).getByText("Ana Pérez").closest("dd")).not.toBeNull();
  expect(within(card).getByText("ana@example.test").closest("dd")).not.toBeNull();
  expect(card).not.toHaveTextContent(/Teléfono|Ubicación/);
  await toQuestions();
  const progress = screen.getByRole("region", { name: "Tu postulación" });
  expect(progress).toHaveTextContent("Ana Pérez");
  expect(progress).toHaveTextContent(cv.name);
  expect(progress).toHaveTextContent("0 de 2 respondidas");
});

it("says each thing about the chosen CV once: in its row, and with a download before sending", async () => {
  mount(); await toCv();
  await user().click(screen.getByRole("radio", { name: cv.name }));
  expect(within(stepCard()).getAllByText(cv.name)).toHaveLength(1);
  await user().click(continueButton());
  fireEvent.change(await screen.findByLabelText("Cuéntanos tu experiencia"), { target: { value: "Experiencia Go" } });
  await user().click(screen.getByRole("radio", { name: "Inmediata" }));
  await user().click(continueButton());
  const chosen = await screen.findByRole("region", { name: "CV" });
  expect(chosen).toHaveTextContent("PDF · 340 KB");
  expect(within(chosen).getByRole("link", { name: `Descargar ${cv.name}` })).toHaveAttribute("href", `/api/candidate/cvs/${cv.id}/file`);
});

it("reviews one sheet with what the company receives, without repeating it beside", async () => {
  vi.mocked(loadProfileAction).mockResolvedValue({ ok: true, data: { languages: { languages: [] }, profile: { user_id: id, professional_title: "Ingeniera de datos", years_of_experience: "1", phone: "+528112345678", salary_currency: "MXN", location: { country: { id: "MX", name: "México" }, state: null, municipality: null, postal_code: null, label: "Monterrey, Nuevo León" }, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" } } } as unknown as Awaited<ReturnType<typeof loadProfileAction>>);
  mount(); await toSummary();
  expect(stepCard()).toHaveTextContent("Esto es lo que recibirá Acme.");
  expect(within(stepCard()).getAllByText("Ana Pérez")).toHaveLength(1);
  expect(stepCard()).toHaveTextContent("Ingeniera de datos");
  const profile = screen.getByRole("region", { name: "Tu perfil" });
  expect(profile).toHaveTextContent("1 año de experiencia · Monterrey, Nuevo León");
  expect(within(profile).getByRole("link", { name: "Ver perfil" })).toHaveAttribute("href", "/candidato/perfil");
  expect(screen.getByRole("region", { name: "Tus respuestas" })).toHaveTextContent("Experiencia Go");
  expect(screen.queryByRole("region", { name: "Tu postulación" })).toBeNull();
});

it("marks every question as required and counts open-answer characters", async () => {
  mount(); await toQuestions();
  expect(within(stepCard()).getAllByText("Obligatoria")).toHaveLength(screening.questions.length);
  expect(screen.getByLabelText("Cuéntanos tu experiencia")).toBeRequired();
  fireEvent.change(screen.getByLabelText("Cuéntanos tu experiencia"), { target: { value: "Hola" } });
  expect(screen.getByText("4 de 2000 caracteres")).toBeVisible();
  await user().click(continueButton());
  const current = within(stepper()).getAllByRole("listitem")[2];
  expect(current).toHaveTextContent("1 por responder");
  expect(screen.getByRole("radiogroup", { name: "Disponibilidad" })).toHaveAttribute("aria-invalid", "true");
});

it("confirms the sent application with next steps and a deep link to it, without a toast", async () => {
  mount(); await toSummary();
  await user().click(screen.getByRole("button", { name: "Enviar postulación" }));
  const heading = await screen.findByRole("heading", { name: "Postulación enviada" });
  await waitFor(() => expect(heading).toHaveFocus());
  expect(screen.getByRole("heading", { name: "Qué sigue" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Ver mi postulación" })).toHaveAttribute("href", `/candidato/postulaciones?postulacion=${submitted.id}`);
  expect(screen.getByRole("link", { name: "Explorar más vacantes" })).toHaveAttribute("href", "/vacantes");
  expect(within(stepper()).getAllByRole("listitem").every(item => item.textContent?.includes("Listo"))).toBe(true);
  expect(within(stepper()).queryAllByRole("button")).toHaveLength(0);
  expect(notifyActionResult).not.toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Postulación enviada" }));
});

it("explains a network failure next to Reintentar, keeping the summary", async () => {
  vi.mocked(submitApplicationAction).mockResolvedValueOnce({ ok: false, reason: "no_response", reference: {} });
  mount(); await toSummary();
  await user().click(screen.getByRole("button", { name: "Enviar postulación" }));
  expect(await within(stepCard()).findByRole("button", { name: "Reintentar" })).toBeVisible();
  expect(stepCard()).toHaveTextContent("No hubo respuesta del servidor");
  expect(stepCard()).toHaveTextContent("Conservamos tus datos. Puedes reintentar de forma segura sin duplicar la postulación.");
  expect(within(stepCard()).getByText("Experiencia Go")).toBeVisible();
});

it("turns a vacancy that stopped accepting applications into the closed state, without a stepper", async () => {
  vi.mocked(submitApplicationAction).mockResolvedValue({ ok: false, reason: "vacancy_not_accepting_applications", reference: { status: 409 } });
  mount(); await toSummary();
  await user().click(screen.getByRole("button", { name: "Enviar postulación" }));
  const heading = await screen.findByRole("heading", { name: "Vacante cerrada" });
  await waitFor(() => expect(heading).toHaveFocus());
  expect(screen.getByText(/Esta vacante dejó de recibir postulaciones\./)).toBeVisible();
  expect(screen.getByRole("link", { name: "Ver otras vacantes" })).toHaveAttribute("href", "/vacantes");
  expect(screen.queryByRole("navigation", { name: "Pasos de la postulación" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Enviar postulación" })).toBeNull();
  expect(within(screen.getByRole("complementary", { name: "Vacante" })).getByText("Vacante cerrada")).toBeVisible();
});

it("shows the already-applied state without a stepper and keeps the vacancy beside it", async () => {
  vi.mocked(submitApplicationAction).mockResolvedValue({ ok: false, reason: "already_applied", reference: { status: 409 } });
  mount(); await toSummary();
  await user().click(screen.getByRole("button", { name: "Enviar postulación" }));
  expect(await screen.findByRole("heading", { name: "Ya te postulaste a esta vacante" })).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Pasos de la postulación" })).toBeNull();
  expect(screen.getByRole("complementary", { name: "Vacante" })).toHaveTextContent("Backend Go");
});
