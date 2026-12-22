import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("@/components/auth/lazy-floating-lines", () => ({
  LazyFloatingLines: ({ variant }: { variant: string }) => <div data-floating-lines-host="" data-floating-lines-variant={variant} />,
}));
vi.mock("@/components/auth/sign-up/SignUpForm", () => ({
  SignUpForm: ({ audience, callbackUrl }: { audience: string; callbackUrl?: string }) => <form data-testid="sign-up-form" data-audience={audience} data-callback={callbackUrl ?? ""} />,
}));
vi.mock("@/components/auth/verify/VerifyForm", () => ({
  VerifyForm: ({ audience, callbackUrl }: { audience: string; callbackUrl?: string }) => <form data-testid="verify-form" data-audience={audience} data-callback={callbackUrl ?? ""} />,
}));
vi.mock("@/components/auth/forgot-password/ForgotPasswordForm", () => ({
  ForgotPasswordForm: ({ audience, callbackUrl }: { audience: string; callbackUrl?: string }) => <form data-testid="recover-form" data-audience={audience} data-callback={callbackUrl ?? ""} />,
}));
vi.mock("@/components/auth/company/CompanyStepForm", () => ({
  CompanyStepForm: () => <form data-testid="company-step-form" />,
}));

import SignUpPage, { generateMetadata as signUpMetadataFor } from "./registro/page";
import RecoverPage from "./recuperar/page";
import VerifyPage, { metadata as verifyMetadata } from "./verificar/page";
import CompanyStepPage, { metadata as companyMetadata } from "./registro/empresa/page";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";

const token = "q3Jv8tR0wXbN5eLk2sYp9uHf7aCd1gMz4iOq6TnVrWo";
const invitation = `/empresa/invitacion/${token}`;
const params = (value: Record<string, string | string[]> = {}) => ({ searchParams: Promise.resolve(value) });

beforeAll(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(cleanup);

describe("/empresa/registro (Tu cuenta · Paso 1 de 3)", () => {
  it("renders «Registra tu empresa» with the step in the eyebrow, the employer form and FloatingLines kept, not indexed", async () => {
    const { container } = render(await SignUpPage(params()));
    expect(screen.getByText("Registro de empresa · Paso 1 de 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Registra tu empresa");
    expect(screen.getByText("Primero tu cuenta; después, los datos de tu empresa.")).toBeInTheDocument();
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-audience", "employer");
    expect(container.querySelectorAll("[data-floating-lines-host]")).toHaveLength(1);
    expect(container.querySelector("[data-floating-lines-host]")).toHaveAttribute("data-floating-lines-variant", "employer");
    const signUpMetadata = await signUpMetadataFor(params());
    expect(signUpMetadata.robots).toEqual({ index: false, follow: false });
    expect(signUpMetadata.title).toBe("Registra tu empresa");
  });

  it("links back to «Ingresar», to the candidate sign-up and home", async () => {
    render(await SignUpPage(params()));
    expect(screen.getByRole("link", { name: "Ingresa" })).toHaveAttribute("href", "/empresa/login");
    expect(screen.getByRole("link", { name: "Crea tu perfil de candidato" })).toHaveAttribute("href", "/candidato/registro");
    expect(screen.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute("href", MARKETING_SITE_URL);
  });
});

describe("/empresa/verificar (Paso 2 de 3)", () => {
  it("hands the employer audience to the verify form, which owns heading and footer", async () => {
    const { container } = render(await VerifyPage(params()));
    expect(screen.getByTestId("verify-form")).toHaveAttribute("data-audience", "employer");
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(container.querySelector("[data-floating-lines-host]")).toHaveAttribute("data-floating-lines-variant", "employer");
    expect(verifyMetadata.robots).toEqual({ index: false, follow: false });
  });
});

describe("S6f: signing up from an invitation link keeps the way back to it", () => {
  it("registro hands the validated invitation to the form and to «Ingresa», with invitee copy instead of the company steps", async () => {
    render(await SignUpPage(params({ callbackUrl: invitation })));
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-callback", invitation);
    expect(screen.getByRole("link", { name: "Ingresa" })).toHaveAttribute("href", `/empresa/login?callbackUrl=${encodeURIComponent(invitation)}`);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Crea tu cuenta");
    expect(screen.getByText("Después volverás a tu invitación.")).toBeInTheDocument();
    expect(screen.queryByText(/Paso 1 de 3/)).not.toBeInTheDocument();
    expect(screen.queryByText("Registra tu empresa")).not.toBeInTheDocument();
  });

  it("registro keeps the company copy for any other employer return path", async () => {
    render(await SignUpPage(params({ callbackUrl: "/empresa/equipo" })));
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-callback", "/empresa/equipo");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Registra tu empresa");
  });

  it("verificar hands the validated invitation to the verify form", async () => {
    render(await VerifyPage(params({ callbackUrl: invitation })));
    expect(screen.getByTestId("verify-form")).toHaveAttribute("data-callback", invitation);
  });

  it.each([
    "https://evil.example/empresa", "//evil.example", `${invitation}?x=1`, "/candidato/perfil",
  ])("never echoes an unsafe callbackUrl %j", async callbackUrl => {
    const { container, unmount } = render(await SignUpPage(params({ callbackUrl })));
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-callback", "");
    expect(screen.getByRole("link", { name: "Ingresa" })).toHaveAttribute("href", "/empresa/login");
    expect(container.innerHTML).not.toContain("evil");
    unmount();
    render(await VerifyPage(params({ callbackUrl })));
    expect(screen.getByTestId("verify-form")).toHaveAttribute("data-callback", "");
  });

  it("registro names the tab «Crea tu cuenta» for an invitee, still not indexed", async () => {
    expect(await signUpMetadataFor(params({ callbackUrl: invitation }))).toEqual({ title: "Crea tu cuenta", robots: { index: false, follow: false } });
  });

  it.each<Record<string, string | string[]>>([{}, { callbackUrl: "/empresa/equipo" }, { callbackUrl: "https://evil.example/empresa" }, { callbackUrl: [invitation, invitation] }])("registro keeps «Registra tu empresa» as the tab title for %j", async value => {
    expect(await signUpMetadataFor(params(value))).toEqual({ title: "Registra tu empresa", robots: { index: false, follow: false } });
  });

  it("recuperar hands the validated invitation to the reset form and drops an unsafe one", async () => {
    const view = render(await RecoverPage(params({ callbackUrl: invitation })));
    expect(screen.getByTestId("recover-form")).toHaveAttribute("data-callback", invitation);
    expect(screen.getByTestId("recover-form")).toHaveAttribute("data-audience", "employer");
    view.unmount();
    render(await RecoverPage(params({ callbackUrl: "//evil.example" })));
    expect(screen.getByTestId("recover-form")).toHaveAttribute("data-callback", "");
  });

  it("ignores a repeated callbackUrl", async () => {
    render(await SignUpPage(params({ callbackUrl: [invitation, invitation] })));
    expect(screen.getByTestId("sign-up-form")).toHaveAttribute("data-callback", "");
  });
});

describe("/empresa/registro/empresa (Tu empresa · Paso 3 de 3)", () => {
  it("frames the company step in the employer shell, the form owning heading and footer", () => {
    const { container } = render(<CompanyStepPage />);
    expect(screen.getByTestId("company-step-form")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Volver al inicio" })).not.toBeInTheDocument();
    expect(container.querySelectorAll("[data-floating-lines-host]")).toHaveLength(1);
    expect(container.querySelector("[data-floating-lines-host]")).toHaveAttribute("data-floating-lines-variant", "employer");
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(companyMetadata.title).toBe("Tu empresa");
    expect(companyMetadata.robots).toEqual({ index: false, follow: false });
  });
});
