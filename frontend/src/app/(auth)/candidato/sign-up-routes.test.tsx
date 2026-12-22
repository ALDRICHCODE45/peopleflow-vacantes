import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const lookup = vi.hoisted(() => ({ title: vi.fn() }));
vi.mock("@/components/auth/lazy-floating-lines", () => ({
  LazyFloatingLines: ({ variant }: { variant: string }) => <div data-floating-lines-host="" data-floating-lines-variant={variant} />,
}));
vi.mock("@/components/auth/sign-up/SignUpForm", () => ({
  SignUpForm: ({ audience, callbackUrl }: { audience: string; callbackUrl?: string }) => <form data-testid="sign-up-form" data-audience={audience} data-callback={callbackUrl ?? ""} />,
}));
vi.mock("@/components/auth/verify/VerifyForm", () => ({
  VerifyForm: ({ audience, callbackUrl, vacancyTitle }: { audience: string; callbackUrl?: string; vacancyTitle?: string | null }) => <form data-testid="verify-form" data-audience={audience} data-callback={callbackUrl ?? ""} data-vacancy-title={vacancyTitle ?? ""} />,
}));
vi.mock("@/components/auth/forgot-password/ForgotPasswordForm", () => ({
  ForgotPasswordForm: ({ audience, callbackUrl }: { audience: string; callbackUrl?: string }) => <form data-testid="recover-form" data-audience={audience} data-callback={callbackUrl ?? ""} />,
}));
vi.mock("@/features/candidate-applications/return-vacancy", () => ({ applicationReturnTitle: lookup.title }));

import SignUpPage, { metadata as signUpMetadata } from "./registro/page";
import VerifyPage, { metadata as verifyMetadata } from "./verificar/page";
import RecoverPage from "./recuperar/page";

const APPLY = "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e/postular";
const UNSAFE = ["https://evil.example/vacantes", "//evil.example", "/api/auth/signout", "/candidato/ingresar", "/%2F%2Fevil.example"];
const params = (value: Record<string, string | string[]> = {}) => ({ searchParams: Promise.resolve(value) });

beforeAll(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
beforeEach(() => { lookup.title.mockReset().mockResolvedValue(null); });
afterEach(cleanup);

describe("/candidato/registro", () => {
  it("renders «Crea tu perfil» in the login shell with FloatingLines kept, not indexed", async () => {
    const { container } = render(await SignUpPage(params()));
    expect(screen.getByText("Crear perfil")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Crea tu perfil");
    expect(screen.getByText("Postúlate en minutos y sigue cada proceso.")).toBeInTheDocument();
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-audience", "candidate");
    expect(container.querySelectorAll("[data-floating-lines-host]")).toHaveLength(1);
    expect(container.querySelector("[data-floating-lines-host]")).toHaveAttribute("data-floating-lines-variant", "candidate");
    expect(signUpMetadata.robots).toEqual({ index: false, follow: false });
  });

  it("links back to «Ingresar», to the employer sign-up and home, with 44 px targets", async () => {
    render(await SignUpPage(params()));
    expect(screen.getByText(/¿Ya tienes perfil\?/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ingresa" })).toHaveAttribute("href", "/candidato/login");
    expect(screen.getByText(/¿Contratas para tu empresa\?/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Registra tu empresa" })).toHaveAttribute("href", "/empresa/registro");
    for (const name of ["Ingresa", "Registra tu empresa", "Volver al inicio"]) {
      expect(screen.getByRole("link", { name }).className).toContain("min-h-11");
    }
    expect(screen.queryByRole("link", { name: "Crea tu perfil" })).not.toBeInTheDocument();
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-callback", "");
  });

  it("S5: keeps the vacancy (`next`) on the form and on «Ingresa»", async () => {
    render(await SignUpPage(params({ next: APPLY })));
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-callback", APPLY);
    expect(screen.getByRole("link", { name: "Ingresa" })).toHaveAttribute("href", `/candidato/login?next=${encodeURIComponent(APPLY)}`);
  });

  it.each(UNSAFE)("S5: drops the unsafe next %j", async value => {
    render(await SignUpPage(params({ next: value })));
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-callback", "");
    expect(screen.getByRole("link", { name: "Ingresa" })).toHaveAttribute("href", "/candidato/login");
  });
});

describe("/candidato/verificar", () => {
  it("leaves the heading and footer to the verify form (they depend on the carried email) and keeps FloatingLines", async () => {
    const { container } = render(await VerifyPage(params()));
    expect(screen.getByTestId("verify-form")).toHaveAttribute("data-audience", "candidate");
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Crea tu perfil" })).not.toBeInTheDocument();
    expect(container.querySelectorAll("[data-floating-lines-host]")).toHaveLength(1);
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(verifyMetadata.robots).toEqual({ index: false, follow: false });
    expect(lookup.title).not.toHaveBeenCalled();
  });

  it("S5: hands the vacancy next and its looked-up title to the verify form", async () => {
    lookup.title.mockResolvedValue("Ingeniera Frontend");
    render(await VerifyPage(params({ next: APPLY })));
    expect(lookup.title).toHaveBeenCalledExactlyOnceWith(APPLY);
    expect(screen.getByTestId("verify-form")).toHaveAttribute("data-callback", APPLY);
    expect(screen.getByTestId("verify-form")).toHaveAttribute("data-vacancy-title", "Ingeniera Frontend");
  });

  it.each(UNSAFE)("S5: drops the unsafe next %j without looking anything up", async value => {
    render(await VerifyPage(params({ next: value })));
    expect(screen.getByTestId("verify-form")).toHaveAttribute("data-callback", "");
    expect(lookup.title).not.toHaveBeenCalled();
  });
});

describe("/candidato/recuperar", () => {
  it("S5: keeps the vacancy (`next`) on the recovery form; drops an unsafe one", async () => {
    const view = render(await RecoverPage(params({ next: APPLY })));
    expect(screen.getByTestId("recover-form")).toHaveAttribute("data-callback", APPLY);
    view.unmount();
    render(await RecoverPage(params({ next: "//evil.example" })));
    expect(screen.getByTestId("recover-form")).toHaveAttribute("data-callback", "");
  });
});
