import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ fetch: vi.fn(), navigate: vi.fn(), replace: vi.fn(), notify: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), session: { status: "unauthenticated", data: null } as { status: string; data: { error?: string } | null }, query: new URLSearchParams() }));
vi.mock("next-auth/react", () => ({ SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, useSession: () => auth.session, signIn: auth.signIn, signOut: auth.signOut, getSession: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => auth.query, useRouter: () => ({ replace: auth.replace }) }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: auth.notify }));
vi.mock("./sign-in/navigate", () => ({ navigateTo: auth.navigate }));
const role = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/features/identity/session-role", () => ({ loadSessionRoleAction: role.load }));
import { CandidateAuthControls } from "./CandidateAuthControls";
import { CANDIDATE_RETURN_KEY, rememberCandidateReturn, takeCandidateReturn } from "@/features/identity/pending-return";
const PASSWORD = "Fixture#Pass2026";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.sessionStorage.clear(); });
beforeEach(() => {
  vi.resetAllMocks();
  auth.session = { status: "unauthenticated", data: null }; auth.query = new URLSearchParams();
  auth.signIn.mockResolvedValue({ ok: true, error: null, status: 200, url: "http://localhost:3000/candidato/ingresar" });
  vi.stubGlobal("fetch", auth.fetch);
  role.load.mockResolvedValue("candidate");
});
function signInWithPassword() {
  fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "ximena@correo.com" } });
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: PASSWORD } });
  fireEvent.click(screen.getByRole("button", { name: "Ingresar" }));
}
it.each(["/vacantes?search=react&estado=published", "/vacantes?search=React+Next&ciudad=M%C3%A9xico", "/vacantes/job-123", "/vacantes/job-123/postular"])("password sign-in goes through /candidato/ingresar carrying next: %s", async next => {
  auth.query.set("next", next);
  render(<CandidateAuthControls />);
  signInWithPassword();
  const callbackUrl = `/candidato/ingresar?next=${encodeURIComponent(next)}`;
  await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith("password", { redirect: false, email: "ximena@correo.com", password: PASSWORD, callbackUrl }));
  await waitFor(() => expect(auth.navigate).toHaveBeenCalledWith(callbackUrl));
});
it("social sign-in carries the same candidate callback", () => {
  auth.signIn.mockReturnValue(new Promise(() => {}));
  auth.query.set("next", "/vacantes/job-123");
  render(<CandidateAuthControls socialProviders={[{ id: "linkedin", identityProvider: "LinkedIn" }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Continuar con LinkedIn" }));
  expect(auth.signIn).toHaveBeenCalledWith("cognito", { callbackUrl: "/candidato/ingresar?next=%2Fvacantes%2Fjob-123" }, { identity_provider: "LinkedIn" });
});
it("signed-in account link preserves next without bypassing role checks", async () => {
  auth.session = { status: "authenticated", data: {} };
  auth.query.set("next", "/vacantes/job-123");
  render(<CandidateAuthControls />);
  await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi cuenta" })).toHaveAttribute("href", "/candidato/ingresar?next=%2Fvacantes%2Fjob-123"));
});
it.each([
  ["absolute", "https://evil.test/vacantes"], ["scheme", "javascript:alert(1)"],
  ["protocol-relative", "//evil.test"], ["slash-backslash", "/\\evil.test"],
  ["backslash", "/vacantes\\evil"], ["relative", "vacantes"],
  ["leading whitespace", " /vacantes"], ["control", "/vacantes\n"],
  ["encoded tab", "/%09/evil.test"], ["format character", "/\u200bevil.test"],
  ["encoded login loop", "/candidato/%6cogin"], ["api root", "/api"],
  ["loop with trailing slash", "/candidato/ingresar/"],
  ["encoded control", "/vacantes%0d%0aLocation:evil"],
  ["encoded authority", "/%2fevil.test"], ["double encoded authority", "/%252fevil.test"],
  ["encoded backslash", "/%5cevil.test"], ["api", "/api/auth/signout"],
  ["normalized api", "/vacantes/../api/auth/signout"], ["encoded api", "/%61pi/auth"],
  ["login loop", "/candidato/login?next=/vacantes"], ["entry loop", "/candidato/ingresar"],
  ["normalized loop", "/vacantes/../candidato/login"], ["malformed escape", "/%zz"],
  ["overlong", "/" + "a".repeat(4096)],
])("sign-in silently rejects %s next", async (_rule, next) => {
  auth.query.set("next", next);
  render(<CandidateAuthControls />);
  signInWithPassword();
  await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith("password", expect.objectContaining({ callbackUrl: "/candidato/ingresar" })));
  await waitFor(() => expect(auth.navigate).toHaveBeenCalledWith("/candidato/ingresar"));
  expect(screen.queryByRole("alert")).toBeNull();
});
it("no longer offers the hosted Cognito sign-up: «Crea tu perfil» is a PeopleFlow route outside these controls", () => {
  render(<CandidateAuthControls />);
  expect(screen.queryByRole("button", { name: "Crear cuenta" })).toBeNull();
  expect(screen.queryByText(/Cognito/)).toBeNull();
  expect(auth.fetch).not.toHaveBeenCalled();
});
it("disables sign-in while loading", () => {
  auth.session.status = "loading"; render(<CandidateAuthControls />);
  signInWithPassword();
  expect(auth.signIn).not.toHaveBeenCalled();
});
it("uses generic callback and expired messages", () => {
  auth.query = new URLSearchParams("error=private-value");
  const view = render(<CandidateAuthControls />);
  expect(screen.getByRole("alert")).toHaveTextContent("No pudimos completar el acceso. Inténtalo de nuevo.");
  auth.session = { status: "authenticated", data: { error: "RefreshAccessTokenError" } }; view.rerender(<CandidateAuthControls />);
  expect(screen.getByRole("status")).toHaveTextContent("Tu sesión venció. Vuelve a ingresar.");
  expect(screen.queryByText(/private-value/)).toBeNull();
});
it("keeps a signed-in route exit and candidate logout", async () => {
  auth.session = { status: "authenticated", data: {} }; render(<CandidateAuthControls />);
  await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi cuenta" })).toHaveAttribute("href", "/candidato/ingresar"));
  expect(screen.queryByLabelText("Contraseña")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ callbackUrl: "/api/auth/cognito/logout?to=candidato" }));
});
it("reports a logout failure without disclosing its detail", async () => {
  auth.session = { status: "authenticated", data: {} };
  auth.signOut.mockRejectedValueOnce(new Error("secret"));
  render(<CandidateAuthControls />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No pudimos cerrar la sesión. Inténtalo de nuevo."));
  expect(auth.notify).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "No pudimos cerrar la sesión", reference: expect.any(Object) }));
  expect(screen.queryByText("secret")).toBeNull();
});
it("keeps «Cerrar sesión» next to the form when the session expired", async () => {
  auth.session = { status: "authenticated", data: { error: "RefreshAccessTokenError" } };
  render(<CandidateAuthControls />);
  expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ callbackUrl: "/api/auth/cognito/logout?to=candidato" }));
});
it("offers no «Cerrar sesión» without any session", () => {
  render(<CandidateAuthControls />);
  expect(screen.queryByRole("button", { name: "Cerrar sesión" })).toBeNull();
});
it("ignores a stale callback error once signed in", async () => {
  auth.session = { status: "authenticated", data: {} };
  auth.query = new URLSearchParams("error=OAuthCallback");
  render(<CandidateAuthControls />);
  await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi cuenta" })).toBeInTheDocument());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
describe("candidate login with a session of another role", () => {
  beforeEach(() => { auth.session = { status: "authenticated", data: {} }; });

  it("tells a recruiter session to sign out first instead of offering the candidate account", async () => {
    role.load.mockResolvedValue("recruiter");
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tu sesión es de empresa" })).toBeInTheDocument());
    expect(screen.getByText("Para entrar con una cuenta de candidato, primero cierra sesión.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Ir a mi panel de empresa" })).toHaveAttribute("href", "/empresa/dashboard");
    expect(screen.queryByRole("link", { name: "Ir a mi cuenta" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Ir a mi panel" })).toBeNull();
    expect(screen.queryByLabelText("Contraseña")).toBeNull();
  });

  it("signs the recruiter out through the candidate logout, which lands back on the candidate login", async () => {
    role.load.mockResolvedValue("recruiter");
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ callbackUrl: "/api/auth/cognito/logout?to=candidato" }));
  });

  it("reports a failed recruiter logout without its detail", async () => {
    role.load.mockResolvedValue("recruiter");
    auth.signOut.mockRejectedValueOnce(new Error("secret"));
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No pudimos cerrar la sesión. Inténtalo de nuevo."));
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" })).toBeEnabled();
  });

  it("keeps a candidate session on its account", async () => {
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi cuenta" })).toHaveAttribute("href", "/candidato/ingresar"));
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: /Tu sesión es de/ })).toBeNull();
  });

  it.each([
    ["no role", () => role.load.mockResolvedValue(null)],
    ["a failed lookup", () => role.load.mockRejectedValue(new Error("private"))],
  ])("falls back to today's signed-in state with %s", async (_case, arrange) => {
    arrange();
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi cuenta" })).toHaveAttribute("href", "/candidato/ingresar"));
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: /Tu sesión es de/ })).toBeNull();
    expect(screen.queryByText(/private/)).toBeNull();
  });

  it("shows a neutral status while the role loads, never the wrong buttons", async () => {
    role.load.mockReturnValue(new Promise(() => {}));
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Comprobando tu sesión…"));
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("heading", { name: /Tu sesión es de/ })).toBeNull();
    expect(screen.queryByLabelText("Contraseña")).toBeNull();
  });

  it("never looks up the role without a valid session", async () => {
    auth.session = { status: "authenticated", data: { error: "RefreshAccessTokenError" } };
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByLabelText("Contraseña")).toBeInTheDocument());
    expect(role.load).not.toHaveBeenCalled();
  });
});

describe("S5 / S4: the vacancy behind «Postularme» survives the candidate login", () => {
  const APPLY = "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e/postular";
  const NEXT = (path: string) => `${path}?next=${encodeURIComponent(APPLY)}`;

  it("«¿Olvidaste tu contraseña?» keeps the vacancy", () => {
    auth.query.set("next", APPLY);
    render(<CandidateAuthControls />);
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", NEXT("/candidato/recuperar"));
  });

  it("an unconfirmed account goes to verify with the vacancy kept", async () => {
    auth.signIn.mockResolvedValue({ ok: false, error: "not_confirmed", status: 401, url: null });
    auth.query.set("next", APPLY);
    render(<CandidateAuthControls />);
    signInWithPassword();
    await waitFor(() => expect(auth.navigate).toHaveBeenCalledExactlyOnceWith(NEXT("/candidato/verificar")));
  });

  it("a recruiter signing out to apply carries the vacancy across the logout", async () => {
    auth.session = { status: "authenticated", data: {} };
    role.load.mockResolvedValue("recruiter");
    auth.query.set("next", APPLY);
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ callbackUrl: "/api/auth/cognito/logout?to=candidato" }));
    expect(takeCandidateReturn()).toBe(APPLY);
  });

  it("a failed recruiter logout carries nothing", async () => {
    auth.session = { status: "authenticated", data: {} };
    role.load.mockResolvedValue("recruiter");
    auth.signOut.mockRejectedValueOnce(new Error("secret"));
    auth.query.set("next", APPLY);
    render(<CandidateAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión y entrar como candidato" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No pudimos cerrar la sesión. Inténtalo de nuevo."));
    expect(window.sessionStorage.getItem(CANDIDATE_RETURN_KEY)).toBeNull();
  });

  it("back from the logout, the login puts the carried vacancy back in its URL once", async () => {
    rememberCandidateReturn(APPLY);
    render(<CandidateAuthControls />);
    await waitFor(() => expect(auth.replace).toHaveBeenCalledExactlyOnceWith(NEXT("/candidato/login")));
    expect(window.sessionStorage.getItem(CANDIDATE_RETURN_KEY)).toBeNull();
  });

  it("a next already in the URL wins and the carried one is dropped", async () => {
    rememberCandidateReturn("/vacantes");
    auth.query.set("next", APPLY);
    render(<CandidateAuthControls />);
    await waitFor(() => expect(window.sessionStorage.getItem(CANDIDATE_RETURN_KEY)).toBeNull());
    expect(auth.replace).not.toHaveBeenCalled();
  });

  it.each(["https://evil.example", "//evil.example", "/api/auth/signout", "/candidato/login"])("ignores a planted unsafe value %j", async value => {
    window.sessionStorage.setItem(CANDIDATE_RETURN_KEY, value);
    render(<CandidateAuthControls />);
    await waitFor(() => expect(window.sessionStorage.getItem(CANDIDATE_RETURN_KEY)).toBeNull());
    expect(auth.replace).not.toHaveBeenCalled();
  });
});
