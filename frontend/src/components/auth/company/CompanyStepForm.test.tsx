import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Session = { status: string; data: { user?: { email?: string | null; name?: string | null }; error?: string } | null };
const deps = vi.hoisted(() => ({
  load: vi.fn(), complete: vi.fn(), assign: vi.fn(), signOut: vi.fn(),
  session: { status: "authenticated", data: { user: { email: "andrea@altavista.mx", name: "Andrea Salinas" } } } as Session,
}));
vi.mock("next-auth/react", () => ({ SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, useSession: () => deps.session }));
vi.mock("@/features/employer-company/company-step-actions", () => ({ loadCompanyStepAction: deps.load, completeCompanyStepAction: deps.complete }));
vi.mock("@/lib/audit/sign-out", () => ({ signOutWithAudit: deps.signOut }));
vi.mock("../sign-in/navigate", () => ({ navigateTo: deps.assign }));
// Same as the geo/language field tests: jsdom's anchored portal repositions in a loop, so only
// positioning is replaced; real input, filtering, items, keyboard and selection stay.
vi.mock("@/components/ui/combobox", async importOriginal => ({
  ...await importOriginal<typeof import("@/components/ui/combobox")>(),
  ComboboxContent: ({ children }: { children: React.ReactNode }) => <div data-slot="combobox-content">{children}</div>,
}));

import { CompanyStepForm } from "./CompanyStepForm";

// Server order (GET /industries, sort_order): never re-sorted on the client, «Otro» last.
const industries = [
  { id: "i1", label_es: "Tecnología", label_en: "Technology", sort_order: 1 },
  { id: "i2", label_es: "Manufactura", label_en: "Manufacturing", sort_order: 2 },
  { id: "edu", label_es: "Educación", label_en: "Education", sort_order: 3 },
  { id: "other", label_es: "Otro", label_en: "Other", sort_order: 4 },
];
const LABELS: Record<string, string> = Object.fromEntries(industries.map(item => [item.id, item.label_es]));

async function mount() {
  render(<CompanyStepForm />);
  await act(async () => {});
}
const industryInput = () => screen.getByRole("combobox", { name: "Industria" });
async function chooseIndustry(label: string) {
  const user = userEvent.setup();
  await user.click(industryInput());
  await user.clear(industryInput());
  await user.type(industryInput(), label.slice(0, 4));
  await user.click(await screen.findByRole("option", { name: label }));
}
async function fill({ name = "Grupo Altavista", rfc = "GAL010101AB1", industry = "i1", website = "grupoaltavista.mx" } = {}) {
  fireEvent.change(screen.getByLabelText("Nombre comercial"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("RFC"), { target: { value: rfc } });
  if (industry) await chooseIndustry(LABELS[industry]);
  fireEvent.change(screen.getByLabelText(/Sitio web/), { target: { value: website } });
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Crear empresa" }));

beforeEach(() => {
  deps.load.mockReset().mockResolvedValue({ kind: "ready", industries });
  deps.complete.mockReset().mockResolvedValue({ kind: "created" });
  deps.assign.mockReset();
  deps.signOut.mockReset().mockResolvedValue(undefined);
  deps.session = { status: "authenticated", data: { user: { email: "andrea@altavista.mx", name: "Andrea Salinas" } } };
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("«Tu empresa» (artboard 01 · company, Paso 3 de 3)", () => {
  it("renders the step heading, the company fields, the verification line and who is signed in", async () => {
    await mount();
    expect(screen.getByText("Registro de empresa · Paso 3 de 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tu empresa");
    expect(screen.getByText("Así te verán los candidatos.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre comercial")).toHaveAttribute("autocomplete", "organization");
    expect(screen.getByText("El nombre que verán los candidatos.")).toBeInTheDocument();
    expect(screen.getByLabelText("RFC")).toBeInTheDocument();
    // The design-system combobox, not the native select (S4).
    const industry = industryInput();
    expect(industry.tagName).toBe("INPUT");
    expect(document.querySelector("select")).toBeNull();
    expect(industry).toHaveAttribute("aria-required", "true");
    expect(industry).toHaveAttribute("placeholder", "Selecciona una industria");
    const website = screen.getByLabelText(/Sitio web/);
    expect(website).toHaveAttribute("placeholder", "tuempresa.com");
    expect(website).toHaveAttribute("inputmode", "url");
    expect(screen.getByText("En cuanto la crees, ya puedes preparar y publicar tus vacantes.")).toBeInTheDocument();
    expect(screen.getByText(/Ingresaste como/)).toHaveTextContent("Ingresaste como andrea@altavista.mx");
    expect(screen.getByRole("button", { name: "Salir" })).toBeInTheDocument();
    // The session name was given at «Tu cuenta»: not asked again.
    expect(screen.queryByLabelText("Nombre completo")).not.toBeInTheDocument();
  });

  it("validates before calling the server, with the artboard copy, and focuses the first error", async () => {
    await mount();
    await fill({ name: " ", rfc: "GAL", industry: "", website: "grupoaltavista" });
    submit();
    expect(await screen.findByText("Escribe el nombre de tu empresa.")).toBeInTheDocument();
    expect(screen.getByText("El RFC debe tener exactamente 12 caracteres.")).toBeInTheDocument();
    expect(screen.getByText("Selecciona una industria.")).toBeInTheDocument();
    expect(screen.getByText("Escribe un sitio válido, como grupoaltavista.mx.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre comercial")).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(screen.getByLabelText("Nombre comercial")).toHaveFocus());
    expect(deps.complete).not.toHaveBeenCalled();
  });

  it("submits once with the session name, guards a double submit and goes to the dashboard", async () => {
    let finish: (value: unknown) => void = () => {};
    deps.complete.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await mount();
    await fill();
    submit();
    const busy = screen.getByRole("button", { name: /Creando empresa/ });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(busy);
    fireEvent.submit(busy.closest("form")!);
    expect(deps.complete).toHaveBeenCalledTimes(1);
    expect(deps.complete).toHaveBeenCalledWith({ fullName: "Andrea Salinas", name: "Grupo Altavista", rfc: "GAL010101AB1", industryId: "i1", website: "grupoaltavista.mx" });
    await act(async () => { finish({ kind: "created" }); });
    await waitFor(() => expect(deps.assign).toHaveBeenCalledWith("/empresa/dashboard"));
  });

  it("lists the industries in server order and filters ignoring accents and case", async () => {
    await mount();
    const user = userEvent.setup();
    await user.click(industryInput());
    await user.keyboard("{ArrowDown}");
    const list = await screen.findByRole("listbox");
    expect(within(list).getAllByRole("option").map(option => option.textContent)).toEqual(["Tecnología", "Manufactura", "Educación", "Otro"]);
    await user.type(industryInput(), "EDUCACION");
    await waitFor(() => expect(within(screen.getByRole("listbox")).getAllByRole("option").map(option => option.textContent)).toEqual(["Educación"]));
    await user.clear(industryInput());
    await user.type(industryInput(), "xyz");
    expect(await screen.findByText("Ninguna industria coincide con «xyz».")).toBeVisible();
  });

  it("works from the keyboard: Enter or ArrowDown opens, typing filters, Enter selects, Escape closes", async () => {
    await mount();
    const user = userEvent.setup();
    industryInput().focus();
    expect(industryInput()).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(industryInput()).toHaveAttribute("aria-expanded", "true"));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(industryInput()).toHaveAttribute("aria-expanded", "false"));
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(industryInput()).toHaveAttribute("aria-expanded", "true"));
    await user.keyboard("manu{Enter}");
    await waitFor(() => expect(industryInput()).toHaveValue("Manufactura"));
    await waitFor(() => expect(industryInput()).toHaveAttribute("aria-expanded", "false"));
    // Escape on the closed field keeps the choice (Base UI would clear it otherwise).
    await user.keyboard("{Escape}");
    expect(industryInput()).toHaveValue("Manufactura");
    fireEvent.change(screen.getByLabelText("Nombre comercial"), { target: { value: "Grupo Altavista" } });
    fireEvent.change(screen.getByLabelText("RFC"), { target: { value: "GAL010101AB1" } });
    submit();
    await waitFor(() => expect(deps.complete).toHaveBeenCalledWith(expect.objectContaining({ industryId: "i2" })));
  });

  it("ties the industry error to the field and focuses it", async () => {
    await mount();
    await fill({ industry: "" });
    submit();
    expect(await screen.findByText("Selecciona una industria.")).toBeInTheDocument();
    expect(industryInput()).toHaveAttribute("aria-invalid", "true");
    const describedBy = industryInput().getAttribute("aria-describedby")!.split(" ");
    expect(describedBy.map(id => document.getElementById(id)?.textContent)).toContain("Selecciona una industria.");
    await waitFor(() => expect(industryInput()).toHaveFocus());
  });

  it("reloads the catalog and clears the choice when the industry is no longer available", async () => {
    const refreshed = industries.filter(item => item.id !== "i1");
    deps.load.mockResolvedValueOnce({ kind: "ready", industries }).mockResolvedValueOnce({ kind: "ready", industries: refreshed });
    deps.complete.mockResolvedValueOnce({ kind: "industry_unavailable" });
    await mount();
    await fill();
    submit();
    expect(await screen.findByText("Esta industria ya no está disponible. Selecciona otra.")).toBeInTheDocument();
    await waitFor(() => expect(deps.load).toHaveBeenCalledTimes(2));
    expect(industryInput()).toHaveValue("");
    expect(industryInput()).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(industryInput()).toHaveFocus());
    const user = userEvent.setup();
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(industryInput()).toHaveAttribute("aria-expanded", "true"));
    await waitFor(() => expect(within(screen.getByRole("listbox")).getAllByRole("option").map(option => option.textContent)).toEqual(["Manufactura", "Educación", "Otro"]));
    await user.keyboard("{Escape}");
    // A retry cannot resend the rejected id.
    submit();
    expect(await screen.findByText("Selecciona una industria.")).toBeInTheDocument();
    expect(deps.complete).toHaveBeenCalledTimes(1);
    await chooseIndustry("Educación");
    submit();
    await waitFor(() => expect(deps.complete).toHaveBeenLastCalledWith(expect.objectContaining({ industryId: "edu" })));
  });

  it("still clears the rejected industry when the catalog cannot reload", async () => {
    deps.load.mockResolvedValueOnce({ kind: "ready", industries }).mockResolvedValueOnce({ kind: "unavailable" });
    deps.complete.mockResolvedValueOnce({ kind: "industry_unavailable" });
    await mount();
    await fill();
    submit();
    expect(await screen.findByText("Esta industria ya no está disponible. Selecciona otra.")).toBeInTheDocument();
    await waitFor(() => expect(deps.load).toHaveBeenCalledTimes(2));
    expect(industryInput()).toHaveValue("");
    expect(screen.getByLabelText("Nombre comercial")).toHaveValue("Grupo Altavista");
    submit();
    expect(await screen.findByText("Selecciona una industria.")).toBeInTheDocument();
    expect(deps.complete).toHaveBeenCalledTimes(1);
  });

  it("asks for the name only when the session has none usable", async () => {
    deps.session = { status: "authenticated", data: { user: { email: "andrea@altavista.mx", name: null } } };
    await mount();
    await fill();
    fireEvent.change(screen.getByLabelText("Nombre completo"), { target: { value: "A" } });
    submit();
    expect(await screen.findByText("Escribe un nombre de 2 a 120 caracteres.")).toBeInTheDocument();
    expect(deps.complete).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Nombre completo"), { target: { value: "Andrea Salinas" } });
    submit();
    await waitFor(() => expect(deps.complete).toHaveBeenCalledWith(expect.objectContaining({ fullName: "Andrea Salinas" })));
  });

  it("shows server field errors (duplicate RFC) and lets the person retry", async () => {
    deps.complete.mockResolvedValueOnce({ kind: "invalid", fields: { rfc: "Ese RFC ya está registrado." } });
    await mount();
    await fill();
    submit();
    expect(await screen.findByText("Ese RFC ya está registrado.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("RFC")).toHaveFocus());
    submit();
    await waitFor(() => expect(deps.assign).toHaveBeenCalledWith("/empresa/dashboard"));
  });

  it("keeps what was typed after a network failure; retrying is safe", async () => {
    deps.complete.mockResolvedValueOnce({ kind: "unavailable" });
    await mount();
    await fill();
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos conectarnos.");
    expect(alert).toHaveTextContent("Lo que escribiste sigue aquí.");
    expect(screen.getByLabelText("Nombre comercial")).toHaveValue("Grupo Altavista");
    submit();
    await waitFor(() => expect(deps.complete).toHaveBeenCalledTimes(2));
  });

  it.each([
    ["candidate_account", "Esta cuenta es de candidato."],
    ["email_in_use", "Ese correo ya tiene cuenta. Entra con tu contraseña."],
    ["email_not_verified", "Tu correo aún no está verificado."],
  ])("explains %s with a way out (Salir) and hides the form", async (kind, title) => {
    deps.complete.mockResolvedValueOnce({ kind });
    await mount();
    await fill();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByRole("button", { name: "Crear empresa" })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Salir|Cerrar sesión/ })[0]);
    await waitFor(() => expect(deps.signOut).toHaveBeenCalledWith("/api/auth/cognito/logout"));
  });

  it("refuses a candidate account on arrival, never offering the form", async () => {
    deps.load.mockResolvedValue({ kind: "candidate_account" });
    await mount();
    expect(screen.getByRole("alert")).toHaveTextContent("Esta cuenta es de candidato.");
    expect(screen.queryByLabelText("Nombre comercial")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a mi área de candidato" })).toHaveAttribute("href", "/candidato/dashboard");
  });

  it("sends an account that already has a company to the dashboard", async () => {
    deps.load.mockResolvedValue({ kind: "done" });
    await mount();
    expect(deps.assign).toHaveBeenCalledWith("/empresa/dashboard");
    expect(screen.queryByLabelText("Nombre comercial")).not.toBeInTheDocument();
  });

  it("requires a session: a visitor goes to the employer login and back here", async () => {
    deps.session = { status: "unauthenticated", data: null };
    await mount();
    expect(deps.assign).toHaveBeenCalledWith("/empresa/login?callbackUrl=%2Fempresa%2Fregistro%2Fempresa");
    expect(deps.load).not.toHaveBeenCalled();
  });

  it("sends an expired session from the server to the login too", async () => {
    deps.load.mockResolvedValue({ kind: "unauthenticated" });
    await mount();
    expect(deps.assign).toHaveBeenCalledWith("/empresa/login?callbackUrl=%2Fempresa%2Fregistro%2Fempresa");
  });

  it("offers a retry when the step cannot load", async () => {
    deps.load.mockResolvedValueOnce({ kind: "unavailable" });
    await mount();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos conectarnos.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByLabelText("Nombre comercial")).toBeInTheDocument();
    expect(deps.load).toHaveBeenCalledTimes(2);
  });

  it("shows only a quiet status while the session and the step load", () => {
    deps.load.mockReturnValue(new Promise(() => {}));
    render(<CompanyStepForm />);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    expect(screen.queryByLabelText("Nombre comercial")).not.toBeInTheDocument();
  });
});
