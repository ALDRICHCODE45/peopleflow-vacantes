import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// S4 inside /postular and the S5 «closed meanwhile» return: what a person sees on /vacantes/<id>/postular after an auth branch.
const out = vi.hoisted(() => ({ signOut: vi.fn(), identity: { status: "loading" } as { status: string; result?: unknown } }));
vi.mock("@/features/candidate/profile-actions", () => ({ loadProfileAction: vi.fn() }));
vi.mock("@/features/identity/actions", () => ({ loadMeAction: vi.fn() }));
vi.mock("@/features/candidate-cvs/actions", () => ({ loadCvsAction: vi.fn() }));
vi.mock("@/features/candidate-cvs/upload", () => ({ uploadCv: vi.fn() }));
vi.mock("./actions", () => ({ loadScreeningAction: vi.fn(), submitApplicationAction: vi.fn(), loadApplicationsAction: vi.fn() }));
vi.mock("@/features/geo/use-geo-catalog", () => ({ useGeoResource: vi.fn(() => ({ status: "success", data: { items: [] }, retry: vi.fn() })) }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn(), dismissActionResult: vi.fn() }));
vi.mock("@/lib/audit/sign-out", () => ({ signOutWithAudit: out.signOut }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => out.identity }));

import { loadProfileAction } from "@/features/candidate/profile-actions";
import { loadMeAction } from "@/features/identity/actions";
import { loadCvsAction } from "@/features/candidate-cvs/actions";
import { library } from "@/features/candidate-cvs/test-fixtures";
import { takeCandidateReturn } from "@/features/identity/pending-return";
import { loadApplicationsAction, loadScreeningAction } from "./actions";
import { CandidateApplicationWizard } from "./wizard";
import { ClosedOnReturn } from "./closed-on-return";
import { rememberPendingApplication } from "./pending-application";
import { id, screening } from "./test-fixtures";

const APPLY = `/vacantes/${id}/postular`;
const job = { id, title: "Backend Go", company: { name: "Acme" } };
const mount = () => render(<CandidateApplicationWizard job={job} />);
const recruiter = { ok: true as const, data: { role: "recruiter" as const, user: { id, full_name: "Empresa", email: "e@example.test" } } };
const candidate = { ok: true as const, data: { role: "candidate" as const, user: { id, full_name: "Ana Pérez", email: "ana@example.test" } } };

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  out.identity = { status: "loading" };
  out.signOut.mockResolvedValue(undefined);
  vi.mocked(loadProfileAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} });
  vi.mocked(loadMeAction).mockResolvedValue(candidate);
  vi.mocked(loadCvsAction).mockResolvedValue({ ok: true, data: library });
  vi.mocked(loadScreeningAction).mockResolvedValue({ ok: true, data: screening });
  vi.mocked(loadApplicationsAction).mockResolvedValue({ ok: true, data: { items: [], next_cursor: null } });
});
afterEach(cleanup);

describe("S4: a recruiter session on /postular", () => {
  it.each([
    ["a recruiter identity", () => vi.mocked(loadMeAction).mockResolvedValue(recruiter)],
    ["a wrong_role answer", () => vi.mocked(loadScreeningAction).mockResolvedValue({ ok: false, reason: "wrong_role", reference: {} })],
  ])("explains it with the S4 copy for %s", async (_case, arrange) => {
    arrange();
    mount();
    expect(await screen.findByRole("heading", { name: "Tu sesión es de empresa" })).toBeVisible();
    expect(screen.getByText("Para postularte necesitas una cuenta de candidato con otro correo. Una cuenta de empresa no puede postularse a vacantes.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Cerrar sesión y postularme como candidato" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Ir a mi panel de empresa" })).toHaveAttribute("href", "/empresa/dashboard");
    expect(screen.queryByText("Las postulaciones son para cuentas de candidato")).toBeNull();
  });

  it("«Cerrar sesión y postularme como candidato» signs out to the candidate login with the vacancy kept", async () => {
    vi.mocked(loadMeAction).mockResolvedValue(recruiter);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Cerrar sesión y postularme como candidato" }));
    await waitFor(() => expect(out.signOut).toHaveBeenCalledExactlyOnceWith("/api/auth/cognito/logout?to=candidato"));
    // The candidate login reads it once and puts it back in its URL (CandidateAuthControls).
    expect(takeCandidateReturn()).toBe(APPLY);
  });

  it("a failed logout says so, keeps the button and carries nothing", async () => {
    vi.mocked(loadMeAction).mockResolvedValue(recruiter);
    out.signOut.mockRejectedValueOnce(new Error("secret"));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Cerrar sesión y postularme como candidato" }));
    expect(await screen.findByText("No se cerró la sesión. Intenta nuevamente.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Cerrar sesión y postularme como candidato" })).toBeEnabled();
    expect(takeCandidateReturn()).toBeNull();
    expect(screen.queryByText("secret")).toBeNull();
  });
});

describe("S5: the vacancy closed while the person created their profile", () => {
  const closed = { ok: false as const, reason: "vacancy_unavailable" as const, vacancy: { id, title: "Backend Go", company: { id, name: "Acme" }, availability: "closed" as const }, reference: {} };

  it("a visitor who chose «Crear perfil y continuar» and comes back as a candidate gets the S5 message", async () => {
    vi.mocked(loadMeAction).mockResolvedValueOnce({ ok: false, reason: "unauthenticated", reference: {} });
    mount();
    const signUp = await screen.findByRole("link", { name: "Crear perfil y continuar" });
    signUp.addEventListener("click", event => event.preventDefault());
    fireEvent.click(signUp);
    cleanup();
    vi.mocked(loadScreeningAction).mockResolvedValue(closed);
    mount();
    expect(await screen.findByRole("heading", { name: "Esta vacante cerró mientras creabas tu perfil." })).toBeVisible();
    expect(screen.getByText("Tu cuenta ya está lista.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Ver vacantes similares" })).toHaveAttribute("href", "/vacantes?q=Backend+Go");
  });

  it("also when the vacancy stopped accepting applications", async () => {
    rememberPendingApplication(id);
    vi.mocked(loadScreeningAction).mockResolvedValue({ ok: false, reason: "vacancy_not_accepting_applications", reference: { status: 409 } });
    mount();
    expect(await screen.findByRole("heading", { name: "Esta vacante cerró mientras creabas tu perfil." })).toBeVisible();
    expect(screen.getByRole("link", { name: "Ver vacantes similares" })).toHaveAttribute("href", "/vacantes?q=Backend+Go");
  });

  it("is said once: the next visit shows the usual closed card", async () => {
    rememberPendingApplication(id);
    vi.mocked(loadScreeningAction).mockResolvedValue(closed);
    mount();
    await screen.findByRole("heading", { name: "Esta vacante cerró mientras creabas tu perfil." });
    cleanup();
    mount();
    expect(await screen.findByRole("heading", { name: "Vacante cerrada" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Ver otras vacantes" })).toHaveAttribute("href", "/vacantes");
  });

  it("never for another vacancy's pending application", async () => {
    rememberPendingApplication("0198f5a2-7c1b-7ddd-9c2e-000000000000");
    vi.mocked(loadScreeningAction).mockResolvedValue(closed);
    mount();
    expect(await screen.findByRole("heading", { name: "Vacante cerrada" })).toBeVisible();
    expect(screen.queryByText("Tu cuenta ya está lista.")).toBeNull();
  });

  describe("when the page itself finds it closed (410 before the wizard)", () => {
    const vacancy = closed.vacancy;
    const fallback = <p>Vacante cerrada (tarjeta de siempre)</p>;

    it("a returning candidate gets the S5 message", async () => {
      rememberPendingApplication(id);
      out.identity = { status: "ready", result: candidate };
      render(<ClosedOnReturn vacancy={vacancy}>{fallback}</ClosedOnReturn>);
      expect(await screen.findByRole("heading", { name: "Esta vacante cerró mientras creabas tu perfil." })).toBeVisible();
      expect(screen.getByRole("link", { name: "Ver vacantes similares" })).toHaveAttribute("href", "/vacantes?q=Backend+Go");
    });

    it.each([
      ["a visitor (never «Tu cuenta ya está lista»)", { status: "unauthenticated" }, true],
      ["a candidate who never left from the gate", { status: "ready", result: candidate }, false],
    ])("keeps the usual card for %s", async (_case, identity, pending) => {
      if (pending) rememberPendingApplication(id);
      out.identity = identity;
      render(<ClosedOnReturn vacancy={vacancy}>{fallback}</ClosedOnReturn>);
      expect(await screen.findByText("Vacante cerrada (tarjeta de siempre)")).toBeVisible();
      expect(screen.queryByText("Tu cuenta ya está lista.")).toBeNull();
    });
  });
});
