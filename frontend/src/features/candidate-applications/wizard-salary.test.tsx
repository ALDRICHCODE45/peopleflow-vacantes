import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
import { loadApplicationsAction, loadScreeningAction, submitApplicationAction } from "./actions";
import { APPLICATION_PROGRESS_KEY } from "./application-progress";
import { CandidateApplicationWizard } from "./wizard";
import { id, screening, submitted } from "./test-fixtures";

const user = () => userEvent.setup();
const job = { ...vacancyDetail, id };
const signedInAs = (userId: string) => vi.mocked(loadMeAction).mockResolvedValue({ ok: true, data: { role: "candidate", user: { id: userId, full_name: "Ana Pérez", email: "ana@example.test" } } });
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

const said = { expected_salary: 32000, salary_currency: "MXN", expected_salary_period: "monthly", expected_salary_basis: "net" } as const;
const profileSays = (salary: Record<string, unknown>) => ({ ok: true, data: { languages: { languages: [] }, profile: { user_id: id, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", location: null, ...salary } } }) as unknown as Awaited<ReturnType<typeof loadProfileAction>>;
const amount = () => screen.findByRole("textbox", { name: "Cantidad" });
const basis = (name: string) => within(screen.getByRole("group", { name: "¿Neto o bruto?" })).getByRole("button", { name });
const summary = () => screen.getByRole("region", { name: "Expectativa salarial" });
const sent = async () => { await user().click(screen.getByRole("button", { name: "Enviar postulación" })); await screen.findByText("Postulación enviada"); return vi.mocked(submitApplicationAction).mock.lastCall![2]; };

it("starts from the profile, says who receives it and travels with the application", async () => {
  vi.mocked(loadProfileAction).mockResolvedValue(profileSays(said));
  mount();
  await waitFor(async () => expect(await amount()).toHaveValue("32,000"));
  expect(basis("Neto")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Viene de tu perfil. Si lo cambias aquí, tu perfil queda igual.")).toBeVisible();
  expect(screen.getByText(`${job.company.name} lo verá en tu postulación. Si prefieres no decirlo, deja el campo vacío.`)).toBeVisible();
  await toSummary();
  expect(summary()).toHaveTextContent("$32,000 MXN al mes · Neto");
  expect(screen.getByRole("group", { name: "Destino de la postulación" })).toHaveTextContent("tu expectativa salarial");
  expect(await sent()).toMatchObject({ expected_salary: { amount: 32000, currency: "MXN", period: "monthly", basis: "net" } });
});

it("changes it for this vacancy only", async () => {
  vi.mocked(loadProfileAction).mockResolvedValue(profileSays(said));
  mount();
  await waitFor(async () => expect(await amount()).toHaveValue("32,000"));
  fireEvent.change(await amount(), { target: { value: "3 000" } });
  expect(screen.queryByText(/Viene de tu perfil/)).toBeNull();
  await user().click(within(screen.getByRole("group", { name: "Moneda" })).getByRole("button", { name: "USD" }));
  await user().click(basis("Bruto"));
  await toSummary();
  expect(await sent()).toMatchObject({ expected_salary: { amount: 3000, currency: "USD", period: "monthly", basis: "gross" } });
});

it("never brings back what the candidate removed, not even after a reload", async () => {
  vi.mocked(loadProfileAction).mockResolvedValue(profileSays(said));
  mount();
  await waitFor(async () => expect(await amount()).toHaveValue("32,000"));
  await user().click(screen.getByRole("button", { name: "Quitar la cantidad" }));
  expect(await amount()).toHaveValue("");
  expect(await amount()).toHaveFocus();
  // With nothing to share there is nothing else to answer.
  expect(screen.queryByRole("group", { name: "¿Neto o bruto?" })).toBeNull();
  cleanup();
  mount();
  await waitFor(() => expect(loadProfileAction).toHaveBeenCalledTimes(2));
  expect(await amount()).toHaveValue("");
  await toSummary();
  expect(summary()).toHaveTextContent("No la compartes");
  expect(screen.getByRole("group", { name: "Destino de la postulación" })).not.toHaveTextContent("expectativa");
  expect(await sent()).not.toHaveProperty("expected_salary");
});

it("adds nothing they did not see when the profile loads late", async () => {
  let load!: (value: Awaited<ReturnType<typeof loadProfileAction>>) => void;
  vi.mocked(loadProfileAction).mockReturnValue(new Promise(resolve => { load = resolve; }));
  mount(); await toSummary();
  load(profileSays(said));
  await waitFor(() => expect(summary()).toHaveTextContent("No la compartes"));
  expect(await sent()).not.toHaveProperty("expected_salary");
});

it("shares nothing for whoever kept progress before this field existed", async () => {
  vi.mocked(loadProfileAction).mockResolvedValue(profileSays(said));
  window.sessionStorage.setItem(APPLICATION_PROGRESS_KEY, JSON.stringify({ userId: id, jobId: id, revision: screening.questionnaire_revision, step: "Resumen", cvId: cv.id, answers: {} }));
  mount();
  expect(await screen.findByRole("heading", { name: "Revisa y envía" })).toBeVisible();
  expect(summary()).toHaveTextContent("No la compartes");
});

it("asks for net or gross, and for an amount that makes sense, and takes the person there", async () => {
  mount();
  fireEvent.change(await amount(), { target: { value: "32000" } });
  await next();
  expect(screen.getByText("Elige si es neto o bruto, o borra la cantidad.")).toBeVisible();
  expect(basis("Neto")).toHaveFocus();
  await user().click(basis("Neto"));
  fireEvent.change(await amount(), { target: { value: "32 mil" } });
  await next();
  expect(screen.getByText("Escribe una cantidad entre 1 y 100,000,000, sin centavos.")).toBeVisible();
  expect(await amount()).toHaveFocus();
  expect(screen.getByRole("heading", { name: "Tus datos" })).toBeVisible();
});

it("goes on without it when the profile cannot be read", async () => {
  mount();
  expect(await amount()).toHaveValue("");
  await toSummary();
  expect(await sent()).not.toHaveProperty("expected_salary");
});

it("resends the very same salary when nobody knows if it arrived", async () => {
  vi.mocked(loadProfileAction).mockResolvedValue(profileSays(said));
  vi.mocked(submitApplicationAction).mockResolvedValueOnce({ ok: false, reason: "no_response", reference: {} });
  mount();
  await waitFor(async () => expect(await amount()).toHaveValue("32,000"));
  await toSummary();
  await user().click(screen.getByRole("button", { name: "Enviar postulación" }));
  await user().click(await screen.findByRole("button", { name: /Reintentar/ }));
  await screen.findByText("Postulación enviada");
  const [first, second] = vi.mocked(submitApplicationAction).mock.calls;
  expect(second).toEqual(first);
  expect(first[2]).toHaveProperty("expected_salary.amount", 32000);
});
