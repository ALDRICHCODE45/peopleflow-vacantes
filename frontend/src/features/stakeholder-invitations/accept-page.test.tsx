import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
const mocks = vi.hoisted(() => ({ replace: vi.fn(), accept: vi.fn(), acceptAsNew: vi.fn(), loadCompany: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("./actions", () => ({ acceptStakeholderInvitationAction: mocks.accept, acceptInvitationAsNewEmployerAction: mocks.acceptAsNew }));
vi.mock("@/features/employer-company/actions", () => ({ loadCompanyStateAction: mocks.loadCompany }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
import { IdentityContext, type IdentityState } from "@/features/identity/identity-session";
import { CompanyMembershipProvider } from "@/features/employer-company/company-membership-context";
import { AcceptInvitationPage, AcceptOutcomePage, MEMBERSHIP_WAIT_MS } from "./accept-page";
import { companyId, memberId, urlToken } from "./test-fixtures";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";

const company = { id: companyId, name: "Talentia Consultores", rfc: "R", industry_id: "i", status: "active" as const, location: null, updated_at: "2026-10-20T12:00:00Z" };
const signedIn: IdentityState = { status: "ready", email: "j@example.test", retry() {}, update() {}, result: { ok: true, data: { role: "recruiter", user: { id: "u1", full_name: "Jorge Treviño", email: "j@example.test" } } } };
const visitor: IdentityState = { status: "unauthenticated", email: null, retry() {}, update() {} };
const mount = (ui: React.ReactNode, identity = signedIn) => render(<IdentityContext.Provider value={identity}><CompanyMembershipProvider>{ui}</CompanyMembershipProvider></IdentityContext.Provider>);
beforeEach(() => { vi.resetAllMocks(); mocks.loadCompany.mockReturnValue(new Promise(() => {})); });
afterEach(cleanup);

it("S6c: asks a visitor to sign in as an employer with role-neutral copy, keeping the token only in the login callback", () => {
  mount(<AcceptInvitationPage token={urlToken} />, visitor);
  expect(screen.getByRole("heading", { name: "Te invitaron a unirte a una empresa en PeopleFlow" })).toBeInTheDocument();
  expect(screen.getByText("Inicia sesión o crea una cuenta de empresa para aceptar. Al terminar volverás aquí y la invitación se confirmará sola.")).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/stakeholder|reclutador/i);
  expect(screen.getByRole("link", { name: "Iniciar sesión" })).toHaveAttribute("href", `/empresa/login?callbackUrl=${encodeURIComponent(`/empresa/invitacion/${urlToken}`)}`);
  expect(mocks.accept).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("confirms on the server once, then leaves the token URL for the joined outcome and re-reads the membership", async () => {
  let resolve!: (value: unknown) => void;
  mocks.loadCompany.mockResolvedValue({ kind: "none", industries: [] });
  mocks.accept.mockReturnValue(new Promise(done => { resolve = done; }));
  mount(<AcceptInvitationPage token={urlToken} />);
  expect(screen.getByRole("heading", { name: "Confirmando tu invitación…" })).toBeInTheDocument();
  expect(screen.getByText("Esto tarda unos segundos.")).toBeInTheDocument();
  await act(async () => resolve({ ok: true, companyId, memberId, role: "stakeholder" }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=unido"));
  expect(mocks.accept).toHaveBeenCalledExactlyOnceWith(urlToken);
  expect(mocks.loadCompany).toHaveBeenCalledTimes(2);
});

it("re-reads the membership before leaving for the joined outcome, so the welcome needs no page reload", async () => {
  let reread!: (value: unknown) => void;
  mocks.loadCompany.mockResolvedValueOnce({ kind: "none", industries: [] }).mockReturnValueOnce(new Promise(done => { reread = done; }));
  mocks.accept.mockResolvedValue({ ok: true, companyId, memberId, role: "stakeholder" });
  let navigate!: (path: string) => void;
  function Frame() {
    const [path, setPath] = React.useState<string | null>(null);
    navigate = setPath;
    return path ? <AcceptOutcomePage outcome="unido" /> : <AcceptInvitationPage token={urlToken} />;
  }
  mocks.replace.mockImplementation((path: string) => navigate(path));
  mount(<Frame />);
  await waitFor(() => expect(mocks.loadCompany).toHaveBeenCalledTimes(2));
  // Leaving while the read is in flight raced the router in the browser: the outcome waited for a read that never settled.
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Confirmando tu invitación…" })).toBeInTheDocument();
  await act(async () => reread({ kind: "exists", company, role: "stakeholder", industryLabel: "Tec", canViewTalentBase: false, canViewMetrics: true }));
  expect(await screen.findByRole("heading", { name: "Te uniste a Talentia Consultores" })).toBeInTheDocument();
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=unido");
  expect(mocks.loadCompany).toHaveBeenCalledTimes(2);
});

it("leaves for the joined outcome even when the membership re-read never answers", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mocks.accept.mockResolvedValue({ ok: true, companyId, memberId, role: "stakeholder" });
    mount(<AcceptInvitationPage token={urlToken} />);
    await waitFor(() => expect(mocks.loadCompany).toHaveBeenCalledTimes(2));
    await act(async () => { vi.advanceTimersByTime(MEMBERSHIP_WAIT_MS); });
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=unido"));
  } finally { vi.useRealTimers(); }
});

it("never spins forever on the joined outcome: a membership read that does not answer ends in a retry", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mount(<AcceptOutcomePage outcome="unido" />);
    expect(screen.getByRole("heading", { name: "Confirmando tu invitación…" })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(MEMBERSHIP_WAIT_MS); });
    expect(screen.getByRole("heading", { name: "No pudimos confirmar tu acceso" })).toBeInTheDocument();
    expect(screen.getByText("Si ya aceptaste la invitación, reintentar no repite nada.")).toBeInTheDocument();
    expect(screen.queryByText(/Te uniste/)).toBeNull();
    mocks.loadCompany.mockResolvedValue({ kind: "exists", company, role: "stakeholder", industryLabel: "Tec", canViewTalentBase: false, canViewMetrics: true });
    await act(async () => screen.getByRole("button", { name: "Reintentar" }).click());
    expect(await screen.findByRole("heading", { name: "Te uniste a Talentia Consultores" })).toBeInTheDocument();
    expect(mocks.loadCompany).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it.each([
  ["invitation_invalid", "invalida"],
  ["candidate_account", "cuenta-candidato"],
  ["already_company_member", "ya-miembro"],
] as const)("sends %s to its token-free outcome page", async (reason, outcome) => {
  mocks.accept.mockResolvedValue({ ok: false, reason, reference: {} });
  mount(<AcceptInvitationPage token={urlToken} />);
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith(`/empresa/invitacion?estado=${outcome}`));
  expect(mocks.replace.mock.calls[0][0]).not.toContain(urlToken);
});

it("keeps the token for a safe retry when the confirmation gets no answer", async () => {
  mocks.loadCompany.mockResolvedValue({ kind: "none", industries: [] });
  mocks.accept.mockResolvedValueOnce({ ok: false, reason: "no_response", reference: {} }).mockResolvedValueOnce({ ok: true, companyId, memberId, role: "stakeholder" });
  const user = userEvent.setup();
  mount(<AcceptInvitationPage token={urlToken} />);
  expect(await screen.findByRole("heading", { name: "No pudimos confirmar tu invitación" })).toBeInTheDocument();
  expect(screen.getByText("No se completó nada todavía. Puedes reintentar sin riesgo.")).toBeInTheDocument();
  expect(mocks.replace).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/empresa/invitacion?estado=unido"));
  expect(mocks.accept).toHaveBeenNthCalledWith(2, urlToken);
});

it("returns to the sign-in state when the session expired during the confirmation", async () => {
  mocks.accept.mockResolvedValue({ ok: false, reason: "unauthenticated", reference: {} });
  mount(<AcceptInvitationPage token={urlToken} />);
  expect(await screen.findByRole("link", { name: "Iniciar sesión" })).toBeInTheDocument();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("does not loop back to sign-in when the session exists but the API does not know the account yet", async () => {
  mocks.accept.mockResolvedValue({ ok: false, reason: "unauthenticated", reference: { status: 401, code: "unauthenticated" } });
  mount(<AcceptInvitationPage token={urlToken} />);
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=cuenta-no-lista"));
  expect(screen.queryByRole("link", { name: "Iniciar sesión" })).toBeNull();
});

it("explains an account the API does not know yet, with sign-out as the way out", () => {
  mount(<AcceptOutcomePage outcome="cuenta-no-lista" />);
  expect(screen.getByRole("heading", { name: "Tu cuenta todavía no está lista para PeopleFlow" })).toBeInTheDocument();
  expect(screen.getByText("Cierra sesión e inténtalo más tarde o contacta a soporte.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Iniciar sesión" })).toBeNull();
});

it("waits for the account check before confirming", () => {
  mount(<AcceptInvitationPage token={urlToken} />, { ...signedIn, status: "loading", result: undefined });
  expect(screen.getByRole("heading", { name: "Confirmando tu invitación…" })).toBeInTheDocument();
  expect(mocks.accept).not.toHaveBeenCalled();
});

it("welcomes a stakeholder to its company with the way to Métricas", async () => {
  mocks.loadCompany.mockResolvedValue({ kind: "exists", company, role: "stakeholder", industryLabel: "Tec", canViewTalentBase: false, canViewMetrics: true });
  mount(<AcceptOutcomePage outcome="unido" />);
  expect(await screen.findByRole("heading", { name: "Te uniste a Talentia Consultores" })).toBeInTheDocument();
  expect(screen.getByText("Ves Métricas y los documentos de las vacantes (solo lectura). Puedes ver nombres de candidatos en el detalle; cada consulta queda registrada.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Ver métricas" })).toHaveAttribute("href", "/empresa/metricas");
});

it("never claims a join the membership does not confirm", async () => {
  mocks.loadCompany.mockResolvedValue({ kind: "exists", company, role: "owner", industryLabel: "Tec", canViewTalentBase: true, canViewMetrics: true });
  mount(<AcceptOutcomePage outcome="unido" />);
  expect(await screen.findByRole("heading", { name: "Abre tu enlace de invitación" })).toBeInTheDocument();
  expect(screen.queryByText(/Te uniste/)).toBeNull();
});

it.each([
  ["invalida", "Este enlace ya no es válido", "Puede haber vencido, haberse revocado o ya se usó. Pide a quien te invitó un enlace nuevo.", ["Ir al inicio"]],
  ["cuenta-candidato", "Este enlace es para cuentas de empresa", "Entraste con una cuenta de candidato. Cierra sesión, entra con una cuenta de empresa (o crea una) y vuelve a abrir el enlace que te enviaron.", ["Cerrar sesión"]],
  ["ya-miembro", "Ya perteneces a una empresa", "Tu cuenta ya es parte de otra empresa y solo puede pertenecer a una. Para aceptar esta invitación, usa otra cuenta de empresa.", ["Ir a mi empresa", "Cerrar sesión"]],
  [null, "Abre tu enlace de invitación", "Para unirte a una empresa necesitas el enlace que te envió la persona dueña de la cuenta.", ["Ir al inicio"]],
] as const)("explains the %s outcome with its way out", (outcome, title, description, actions) => {
  mount(<AcceptOutcomePage outcome={outcome} />);
  expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  expect(screen.getByText(description)).toBeInTheDocument();
  for (const name of actions) expect(screen.getAllByRole(name === "Cerrar sesión" ? "button" : "link", { name }).length).toBe(1);
});

it.each(["invalida", null] as const)("sends «Ir al inicio» on the %s outcome to the marketing site", (outcome) => {
  mount(<AcceptOutcomePage outcome={outcome} />);
  expect(screen.getByRole("link", { name: "Ir al inicio" })).toHaveAttribute("href", MARKETING_SITE_URL);
});

it("lines «Cerrar sesión» up under the primary action at full width on phones", () => {
  mount(<AcceptOutcomePage outcome="ya-miembro" />);
  const bar = screen.getByRole("button", { name: "Cerrar sesión" }).closest("[data-pf-action-bar-actions]")!;
  expect(bar.parentElement?.parentElement).toHaveClass("[&>[data-pf-action-bar]]:w-full");
  expect(bar.parentElement?.parentElement).toHaveClass("flex", "w-full", "justify-center", "[&_[data-pf-action-bar-actions]]:w-full");
});

it("S6d: welcomes a recruiter to its company with the way to the dashboard", async () => {
  mocks.loadCompany.mockResolvedValue({ kind: "exists", company, role: "recruiter", industryLabel: "Tec", canViewTalentBase: false, canViewMetrics: false });
  mount(<AcceptOutcomePage outcome="unido" />);
  expect(await screen.findByRole("heading", { name: "Te uniste a Talentia Consultores" })).toBeInTheDocument();
  expect(screen.getByText("Tu acceso está listo; verás las vacantes cuando te asignen a una.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Ir al dashboard" })).toHaveAttribute("href", "/empresa/dashboard");
  expect(screen.queryByRole("link", { name: "Ver métricas" })).toBeNull();
});

it("S6d: a recruiter who accepts leaves the token URL for the joined outcome too", async () => {
  mocks.loadCompany.mockResolvedValue({ kind: "none", industries: [] });
  mocks.accept.mockResolvedValue({ ok: true, companyId, memberId, role: "recruiter" });
  mount(<AcceptInvitationPage token={urlToken} />);
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=unido"));
});

describe("S6f: a signed-in person without an account yet (back from registro)", () => {
  const account = { role: "recruiter" as const, user: { id: "u9", full_name: "Ana Nueva", email: "ana@example.test" } };
  const newcomer = (name: string | null): IdentityState => ({ status: "ready", email: "ana@example.test", name, retry() {}, update: vi.fn(), result: { ok: true, data: { role: null, user: null } } });

  it("creates the employer account with the session name and accepts once, never through the company step", async () => {
    mocks.loadCompany.mockResolvedValue({ kind: "none", industries: [] });
    mocks.acceptAsNew.mockResolvedValue({ ok: true, companyId, memberId, role: "recruiter", account });
    const identity = newcomer("Ana Nueva");
    mount(<AcceptInvitationPage token={urlToken} />, identity);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=unido"));
    expect(mocks.acceptAsNew).toHaveBeenCalledExactlyOnceWith(urlToken, "Ana Nueva");
    expect(mocks.accept).not.toHaveBeenCalled();
    expect(identity.update).toHaveBeenCalledWith(account);
    expect(mocks.replace.mock.calls.flat().join()).not.toContain("/empresa/registro/empresa");
  });

  it("does not accept again when the refreshed identity re-renders the page", async () => {
    mocks.loadCompany.mockResolvedValue({ kind: "none", industries: [] });
    mocks.acceptAsNew.mockResolvedValue({ ok: true, companyId, memberId, role: "stakeholder", account });
    function Live() {
      const [identity, setIdentity] = React.useState<IdentityState>(() => ({ ...newcomer("Ana Nueva"), update: next => setIdentity(value => ({ ...value, result: { ok: true, data: next } })) }));
      return <IdentityContext.Provider value={identity}><CompanyMembershipProvider><AcceptInvitationPage token={urlToken} /></CompanyMembershipProvider></IdentityContext.Provider>;
    }
    render(<Live />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(mocks.acceptAsNew).toHaveBeenCalledTimes(1);
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("asks for «Nombre completo» first when the session has no usable name, then accepts with it", async () => {
    mocks.loadCompany.mockResolvedValue({ kind: "none", industries: [] });
    mocks.acceptAsNew.mockResolvedValue({ ok: true, companyId, memberId, role: "stakeholder", account });
    const user = userEvent.setup();
    mount(<AcceptInvitationPage token={urlToken} />, newcomer(null));
    const field = await screen.findByLabelText("Nombre completo");
    expect(mocks.acceptAsNew).not.toHaveBeenCalled();
    expect(mocks.accept).not.toHaveBeenCalled();
    await user.type(field, "A");
    await user.click(screen.getByRole("button", { name: "Aceptar invitación" }));
    expect(await screen.findByText("Escribe un nombre de 2 a 120 caracteres.")).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(mocks.acceptAsNew).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, "  Ana   Nueva ");
    await user.click(screen.getByRole("button", { name: "Aceptar invitación" }));
    await waitFor(() => expect(mocks.acceptAsNew).toHaveBeenCalledExactlyOnceWith(urlToken, "Ana Nueva"));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=unido"));
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("asks for the name when the session name breaks the rule", async () => {
    mount(<AcceptInvitationPage token={urlToken} />, newcomer("X"));
    expect(await screen.findByLabelText("Nombre completo")).toBeInTheDocument();
    expect(mocks.acceptAsNew).not.toHaveBeenCalled();
  });

  it("shows the name form when the API rejects the name", async () => {
    mocks.acceptAsNew.mockResolvedValue({ ok: false, reason: "invalid_name", reference: { status: 400, code: "validation_error" } });
    mount(<AcceptInvitationPage token={urlToken} />, newcomer("Ana Nueva"));
    expect(await screen.findByLabelText("Nombre completo")).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("sends an unverified email to «cuenta-no-lista»", async () => {
    mocks.acceptAsNew.mockResolvedValue({ ok: false, reason: "account_not_ready", reference: { status: 422, code: "email_not_verified" } });
    mount(<AcceptInvitationPage token={urlToken} />, newcomer("Ana Nueva"));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/empresa/invitacion?estado=cuenta-no-lista"));
  });

  it("retries the account and the accept together after no answer", async () => {
    mocks.loadCompany.mockResolvedValue({ kind: "none", industries: [] });
    mocks.acceptAsNew.mockResolvedValueOnce({ ok: false, reason: "no_response", reference: {} }).mockResolvedValueOnce({ ok: true, companyId, memberId, role: "stakeholder", account });
    const user = userEvent.setup();
    mount(<AcceptInvitationPage token={urlToken} />, newcomer("Ana Nueva"));
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/empresa/invitacion?estado=unido"));
    expect(mocks.acceptAsNew).toHaveBeenNthCalledWith(2, urlToken, "Ana Nueva");
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("keeps the existing-account path for a recruiter", async () => {
    mocks.accept.mockResolvedValue({ ok: true, companyId, memberId, role: "stakeholder" });
    mount(<AcceptInvitationPage token={urlToken} />, { ...signedIn, name: "Jorge Treviño" });
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledExactlyOnceWith(urlToken));
    expect(mocks.acceptAsNew).not.toHaveBeenCalled();
  });
});
