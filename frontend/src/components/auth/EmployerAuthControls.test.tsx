import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  signIn: vi.fn(), signOut: vi.fn(), navigate: vi.fn(),
  session: { status: "unauthenticated", data: null } as {
    status: "loading" | "authenticated" | "unauthenticated";
    data: { user?: { name?: string }; error?: string } | null;
  },
  query: new URLSearchParams(),
}));
vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useSession: () => auth.session,
  signIn: auth.signIn, signOut: auth.signOut, getSession: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => auth.query }));
vi.mock("./sign-in/navigate", () => ({ navigateTo: auth.navigate }));
const role = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/features/identity/session-role", () => ({ loadSessionRoleAction: role.load }));

import { EmployerAuthControls } from "./EmployerAuthControls";

const PASSWORD = "Fixture#Pass2026";

afterEach(cleanup);
beforeEach(() => {
  auth.session = { status: "unauthenticated", data: null };
  auth.query = new URLSearchParams();
  auth.signIn.mockReset().mockResolvedValue({ ok: true, error: null, status: 200, url: "http://localhost:3000/empresa/dashboard" });
  auth.signOut.mockReset().mockResolvedValue(undefined);
  auth.navigate.mockReset();
  role.load.mockReset().mockResolvedValue("recruiter");
});

function signInWithPassword() {
  fireEvent.change(screen.getByLabelText("Correo corporativo"), { target: { value: "laura@empresa.mx" } });
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: PASSWORD } });
  fireEvent.click(screen.getByRole("button", { name: "Ingresar" }));
}

describe("employer embedded sign-in", () => {
  it("collects email and password in PeopleFlow and no longer offers the hosted Cognito page", async () => {
    render(<EmployerAuthControls />);
    expect(screen.queryByRole("button", { name: /Cognito/i })).not.toBeInTheDocument();
    signInWithPassword();
    await waitFor(() => expect(auth.signIn).toHaveBeenCalledExactlyOnceWith("password", {
      redirect: false, email: "laura@empresa.mx", password: PASSWORD, callbackUrl: "/empresa/dashboard",
    }));
    await waitFor(() => expect(auth.navigate).toHaveBeenCalledExactlyOnceWith("/empresa/dashboard"));
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("shows social buttons only for the providers the server enabled", () => {
    render(<EmployerAuthControls socialProviders={[{ id: "microsoft", identityProvider: "Microsoft" }]} />);
    expect(screen.getByRole("button", { name: "Continuar con Microsoft" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();
  });

  it("disables sign-in while session state is loading", () => {
    auth.session = { status: "loading", data: null };
    render(<EmployerAuthControls />);
    signInWithPassword();
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it("renders generic callback error feedback without reflecting untrusted query text", () => {
    auth.query = new URLSearchParams("error=private-token-from-query");
    render(<EmployerAuthControls />);
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos completar el acceso. Inténtalo de nuevo.");
    expect(screen.queryByText(/private-token-from-query/)).not.toBeInTheDocument();
  });

  it("shows the already-registered notice for a social sign-in whose email has a password account", () => {
    auth.query = new URLSearchParams("error=email_in_use");
    render(<EmployerAuthControls />);
    expect(screen.getByRole("status")).toHaveTextContent("Ese correo ya tiene cuenta. Entra con tu contraseña.");
  });
});

describe("employer return path", () => {
  it("returns to the requested employer page after signing in", async () => {
    auth.query = new URLSearchParams("callbackUrl=%2Fempresa%2Fequipo");
    render(<EmployerAuthControls />);
    signInWithPassword();
    await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith("password", expect.objectContaining({ callbackUrl: "/empresa/equipo" })));
    await waitFor(() => expect(auth.navigate).toHaveBeenCalledWith("/empresa/equipo"));
  });

  it("carries the same return path into a social sign-in", () => {
    auth.signIn.mockReturnValue(new Promise(() => {}));
    auth.query = new URLSearchParams("callbackUrl=%2Fempresa%2Fequipo");
    render(<EmployerAuthControls socialProviders={[{ id: "google", identityProvider: "Google" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Continuar con Google" }));
    expect(auth.signIn).toHaveBeenCalledWith("cognito", { callbackUrl: "/empresa/equipo" }, { identity_provider: "Google" });
  });

  it.each(["https://evil.example/empresa", "//evil.example/empresa", "/candidato/perfil", "/empresa/../api/x", "/empresa\\evil", "empresa/equipo", "http://localhost:3000/empresa/login", "/empresa/login", "/empresa/login/"])("never follows an unsafe return path %s", async callbackUrl => {
    auth.query = new URLSearchParams({ callbackUrl });
    render(<EmployerAuthControls />);
    signInWithPassword();
    await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith("password", expect.objectContaining({ callbackUrl: "/empresa/dashboard" })));
    await waitFor(() => expect(auth.navigate).toHaveBeenCalledWith("/empresa/dashboard"));
  });
});

describe("employer session and logout", () => {
  it("does not claim company permissions from the authenticated identity", async () => {
    auth.session = { status: "authenticated", data: { user: { name: "Recruiter" } } };
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Sesión iniciada."));
    expect(screen.queryByRole("button", { name: /ingresar/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Contraseña")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
    expect(screen.queryByText(/permisos confirmados|empresa verificada/i)).not.toBeInTheDocument();
  });

  it("ignores a stale callback error once signed in and links to the company panel", async () => {
    auth.session = { status: "authenticated", data: { user: { name: "Recruiter" } } };
    auth.query = new URLSearchParams("error=OAuthCallback");
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi panel" })).toHaveAttribute("href", "/empresa/dashboard"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("S6f: «Ir a mi panel» returns to the invitation when the login carries one", async () => {
    const invitation = "/empresa/invitacion/q3Jv8tR0wXbN5eLk2sYp9uHf7aCd1gMz4iOq6TnVrWo";
    auth.session = { status: "authenticated", data: { user: { name: "Nueva" } } };
    role.load.mockResolvedValue(null);
    auth.query = new URLSearchParams({ callbackUrl: invitation });
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi panel" })).toHaveAttribute("href", invitation));
  });

  it("S6f: «Ir a mi panel» ignores an unsafe callback", async () => {
    auth.session = { status: "authenticated", data: { user: { name: "Recruiter" } } };
    auth.query = new URLSearchParams({ callbackUrl: "https://evil.example/empresa" });
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi panel" })).toHaveAttribute("href", "/empresa/dashboard"));
  });

  it("clears the local session via NextAuth before its redirect to the same-origin logout endpoint", async () => {
    auth.session = { status: "authenticated", data: { user: {} } };
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ callbackUrl: "/api/auth/cognito/logout" }));
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it("does not claim a valid session after refresh failure and offers the sign-in form with the expired banner", () => {
    auth.session = { status: "authenticated", data: { error: "RefreshAccessTokenError" } };
    render(<EmployerAuthControls />);
    expect(screen.queryByText("Sesión iniciada.")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Tu sesión venció. Vuelve a ingresar.");
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ingresar" })).toBeInTheDocument();
  });

  it("keeps «Cerrar sesión» next to the form when the session expired, clearing it through the same logout", async () => {
    auth.session = { status: "authenticated", data: { error: "RefreshAccessTokenError" } };
    render(<EmployerAuthControls />);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ callbackUrl: "/api/auth/cognito/logout" }));
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it("offers no «Cerrar sesión» without any session", () => {
    render(<EmployerAuthControls />);
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
  });

  it("reports a logout failure from the expired state without its detail", async () => {
    auth.session = { status: "authenticated", data: { error: "RefreshAccessTokenError" } };
    auth.signOut.mockRejectedValue(new Error("private-refresh-token"));
    render(<EmployerAuthControls />);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cerrar la sesión. Inténtalo de nuevo."));
    expect(screen.queryByText(/private-refresh-token/)).not.toBeInTheDocument();
  });

  it("reports logout failure and never claims successful logout", async () => {
    auth.session = { status: "authenticated", data: { user: {} } };
    auth.signOut.mockRejectedValue(new Error("private-refresh-token"));
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cerrar la sesión. Inténtalo de nuevo."));
    expect(screen.queryByText(/private-refresh-token/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
  });
});

describe("employer login with a session of another role", () => {
  beforeEach(() => { auth.session = { status: "authenticated", data: { user: {} } }; });

  it("tells a candidate session to sign out first instead of offering the company panel", async () => {
    role.load.mockResolvedValue("candidate");
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tu sesión es de candidato" })).toBeInTheDocument());
    expect(screen.getByText("Para entrar con una cuenta de empresa, primero cierra sesión.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como empresa" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Ir a mi panel de candidato" })).toHaveAttribute("href", "/candidato/dashboard");
    expect(screen.queryByRole("link", { name: "Ir a mi panel" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sesión iniciada.")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Contraseña")).not.toBeInTheDocument();
  });

  it("signs the candidate out through the same logout, which lands back on the employer login", async () => {
    role.load.mockResolvedValue("candidate");
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como empresa" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión y entrar como empresa" }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ callbackUrl: "/api/auth/cognito/logout" }));
  });

  it("reports a failed candidate logout without its detail and lets the person retry", async () => {
    role.load.mockResolvedValue("candidate");
    auth.signOut.mockRejectedValue(new Error("private-refresh-token"));
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como empresa" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión y entrar como empresa" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cerrar la sesión. Inténtalo de nuevo."));
    expect(screen.queryByText(/private-refresh-token/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión y entrar como empresa" })).toBeEnabled();
  });

  it("keeps a recruiter session on the company panel", async () => {
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi panel" })).toHaveAttribute("href", "/empresa/dashboard"));
    expect(screen.getByRole("status")).toHaveTextContent("Sesión iniciada.");
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: /Tu sesión es de/ })).not.toBeInTheDocument();
  });

  it.each([
    ["no role", () => role.load.mockResolvedValue(null)],
    ["a failed lookup", () => role.load.mockRejectedValue(new Error("private"))],
  ])("falls back to the neutral signed-in state with %s", async (_case, arrange) => {
    arrange();
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Ir a mi panel" })).toHaveAttribute("href", "/empresa/dashboard"));
    expect(screen.getByRole("status")).toHaveTextContent("Sesión iniciada.");
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: /Tu sesión es de/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/private/)).not.toBeInTheDocument();
  });

  it("shows a neutral status while the role loads, never «Ir a mi panel»", async () => {
    role.load.mockReturnValue(new Promise(() => {}));
    render(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Comprobando tu sesión…"));
    expect(screen.queryByRole("link", { name: /Ir a mi panel/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Tu sesión es de/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Contraseña")).not.toBeInTheDocument();
  });

  it("never looks up the role without a valid session", async () => {
    auth.session = { status: "unauthenticated", data: null };
    const view = render(<EmployerAuthControls />);
    auth.session = { status: "authenticated", data: { error: "RefreshAccessTokenError" } };
    view.rerender(<EmployerAuthControls />);
    await waitFor(() => expect(screen.getByLabelText("Contraseña")).toBeInTheDocument());
    expect(role.load).not.toHaveBeenCalled();
  });
});
