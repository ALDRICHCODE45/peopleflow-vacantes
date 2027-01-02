import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { usePathname } from "next/navigation";
import { loadDraftForEditAction, type DraftEditResult } from "@/features/jobs/drafts/reopen/load";
import { draftEditSeedFromRead } from "@/features/jobs/drafts/reopen/seed";
import { filledDraftRead } from "@/features/jobs/drafts/reopen/test-fixture";
import { listDraftsAction } from "@/features/jobs/drafts/list/actions";
import { VACANCY_CONFIG_SECTIONS } from "./sections";
import { VacancyConfigShell } from "./shell";
import { loadTeamAction } from "@/features/vacancy-team/actions";
vi.mock("@/features/vacancy-team/actions", () => ({ loadTeamAction: vi.fn() }));
vi.mock("./section-facts", () => ({ useSectionFactsLoader: () => ({ facts: {}, refresh: () => {} }), SectionFactsProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("./process-origin", () => ({ VacancyOriginContext: { Provider: ({ children }: { children: React.ReactNode }) => children } }));
import { loadDraftPublicationAction } from "@/features/jobs/drafts/pipeline/publication-actions";
import { forgetVacancy } from "../vacancy-frame";

beforeEach(forgetVacancy);
vi.mock("@/features/jobs/drafts/pipeline/publication-actions", () => ({ loadDraftPublicationAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/reopen/load", () => ({ loadDraftForEditAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/list/actions", () => ({ listDraftsAction: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => `/empresa/vacantes/${read.id}/configuracion/proceso`), useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn() })) }));
vi.mock("@/components/company-dashboard/site-header", () => ({ SiteHeader: ({ title, parent, status }: { title?: React.ReactNode; parent: { label: string; href: string }; status?: React.ReactNode }) => <header>{title !== null && <h1>{title}</h1>}<a href={parent.href}>{parent.label}</a>{status}</header> }));
const read = filledDraftRead();
const success = { ok: true, seed: { ...draftEditSeedFromRead(read), lifecycle: { ...read.lifecycle, publication: null, process: null } }, identity: { draftId: read.id, etag: '"etag"' } } as const;
const shell = () => <VacancyConfigShell draftId={read.id}><p>Contenido del apartado</p></VacancyConfigShell>;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/proceso`);
  vi.mocked(loadDraftForEditAction).mockResolvedValue(success);
  vi.mocked(loadDraftPublicationAction).mockResolvedValue({ ok: true, publication: { status: "draft", publishedAt: null, missing: [] } });
});
afterEach(cleanup);

it.each([read.fields.title, null])("owns one header with the «Vacantes» crumb and the vacancy frame with the draft title %s and badge", async title => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ...success, seed: { ...success.seed, model: { ...success.seed.model, fields: { ...success.seed.model.fields, title } } } });
  const { container } = render(shell());
  expect(await screen.findByRole("heading", { level: 1, name: title || "Sin título" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Vacantes" })).toHaveAttribute("href", "/empresa/vacantes");
  expect(container.querySelectorAll("header")).toHaveLength(1);
  expect(container.querySelector("header")!.querySelector("h1")).toBeNull();
  expect(screen.getByText("Borrador")).toHaveAttribute("data-variant", "info");
  expect(screen.getByText("Borrador")).toHaveAttribute("data-dot");
  expect(screen.getByText("Contenido del apartado")).toBeVisible();
});

it("S9: Configuración is the current tab of the vacancy tabs, and its section nav stays inside it", async () => {
  render(shell());
  const tabs = await screen.findByRole("navigation", { name: "Secciones de la vacante" });
  const tabLinks = within(tabs).getAllByRole("link");
  expect(tabLinks.find(link => link.textContent === "Configuración")).toHaveAttribute("aria-current", "page");
  const sections = screen.getByRole("navigation", { name: "Apartados de configuración de la vacante" });
  expect(sections).not.toContainElement(tabs);
  expect(tabs.compareDocumentPosition(sections) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("S9: shows the publication date in the identity row from the existing publication read", async () => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ...success, seed: { ...success.seed, lifecycle: { ...success.seed.lifecycle, publication: "published", process: "active", published_at: null } } });
  vi.mocked(loadDraftPublicationAction).mockResolvedValue({ ok: true, publication: { status: "published", publishedAt: "2026-10-18T12:00:00Z", missing: [] } });
  render(shell());
  expect(await screen.findByText(/Publicada el/)).toHaveTextContent("Publicada el 18 oct 2026");
  expect(loadDraftPublicationAction).toHaveBeenCalledTimes(1);
  expect(loadDraftForEditAction).toHaveBeenCalledTimes(1);
});

it.each([["paused", "Pausada", "review"], ["closed", "Cerrada · proceso en curso", "neutral"]] as const)("uses %s lifecycle in the header", async (publication, label, variant) => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ...success, seed: { ...success.seed, lifecycle: { ...success.seed.lifecycle, publication, process: "active" } } });
  render(shell());
  expect(await screen.findByText(label)).toHaveAttribute("data-variant", variant);
});

it.each([[{ covered: 1, required: 2 }, "Cubierta al cierre"], [{ covered: 2, required: 2 }, "Cubierta"]] as const)("S9: a closed «filled» vacancy words its close result with the live coverage, as the pipeline does (%j → %s)", async (coverage, label) => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ...success, seed: { ...success.seed, lifecycle: { ...success.seed.lifecycle, publication: "closed", process: "finished", close_reason: "filled", closed_at: "2026-10-30T12:00:00Z", root_process_id: read.id } } });
  vi.mocked(listDraftsAction).mockResolvedValue({ ok: true, items: [{ id: read.id, coverage }] as never, nextCursor: null });
  render(shell());
  expect(await screen.findByText(/Motivo de cierre/)).toHaveTextContent(new RegExp(`^Motivo de cierre: ${label}$`));
  expect(listDraftsAction).toHaveBeenCalledExactlyOnceWith({ limit: 50, rootProcessId: read.id });
});

it("shows the confirmed published state instead of labelling an active vacancy as a draft", async () => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ...success, seed: { ...success.seed, lifecycle: { ...success.seed.lifecycle, publication: "published", process: "active" } } });
  vi.mocked(loadDraftPublicationAction).mockResolvedValue({ ok: true, publication: { status: "published", publishedAt: "2026-10-18T12:00:00Z", missing: [] } });
  render(shell());
  expect(await screen.findByText("Activa")).toHaveAttribute("data-variant", "accent");
  expect(screen.queryByText("Borrador")).not.toBeInTheDocument();
});

it("does not invent a publication state when its read fails", async () => {
  vi.mocked(loadDraftPublicationAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} });
  render(shell());
  expect(await screen.findByText("Contenido del apartado")).toBeVisible();
  expect(screen.queryByText("Borrador")).not.toBeInTheDocument();
  expect(screen.queryByText("Activa")).not.toBeInTheDocument();
});

it("lists four section cards with active navigation, fallback descriptions and icons", async () => {
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  const links = within(nav).getAllByRole("link");
  expect(links).toHaveLength(VACANCY_CONFIG_SECTIONS.length);
  for (const [index, section] of VACANCY_CONFIG_SECTIONS.entries()) {
    expect(links[index]).toHaveTextContent(section.title);
    expect(links[index]).toHaveTextContent(section.fallback);
    expect(links[index]).toHaveAttribute("href", `/empresa/vacantes/${read.id}/configuracion/${section.slug}`);
    expect(links[index].querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    if (section.slug === "proceso") {
      expect(links[index]).toHaveAttribute("aria-current", "page");
      expect(links[index]).toHaveClass("bg-card", "shadow-sm", "ring-1", "ring-primary/40");
      expect(links[index].className).not.toContain("hover:bg-muted");
    } else {
      expect(links[index]).not.toHaveAttribute("aria-current");
      expect(links[index]).toHaveClass("hover:bg-muted");
    }
  }
});

it("marks Entrega y plazas current when on that section", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/entrega`);
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  const links = within(nav).getAllByRole("link");
  expect(links[1]).toHaveTextContent("Entrega y plazas");
  expect(links[1]).toHaveTextContent("Cuántos y para cuándo");
  expect(links[1]).toHaveAttribute("aria-current", "page");
  expect(links[0]).not.toHaveAttribute("aria-current");
});

it("does not mark an unrelated pathname as the current section", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/otro`);
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  for (const link of within(nav).getAllByRole("link")) {
    expect(link).not.toHaveAttribute("aria-current");
    expect(link).not.toHaveClass("bg-card");
  }
});



it("applies the tab-hiding class to the wrapper when inside a section", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/proceso`);
  const { container } = render(shell());
  await screen.findByText("Contenido del apartado");
  expect(container.firstElementChild!.className).toContain("max-md:");
  expect(container.firstElementChild!.className).toContain("data-pf-vacancy-tabs");
});



it("reserves loading content and withholds the module until the draft is authorized", async () => {
  let resolve!: (value: DraftEditResult) => void;
  vi.mocked(loadDraftForEditAction).mockReturnValueOnce(new Promise(yes => { resolve = yes; }));
  const { container } = render(shell());
  expect(screen.getByRole("heading", { level: 1, name: "Configuración" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Cargando configuración");
  expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
  expect(screen.queryByText("Contenido del apartado")).not.toBeInTheDocument();
  await act(async () => resolve(success));
  expect(screen.getByText("Contenido del apartado")).toBeVisible();
});

it("replaces the whole area with the draft error, then retries", async () => {
  vi.mocked(loadDraftForEditAction).mockResolvedValueOnce({ ok: false, reason: "not_found" });
  render(shell());
  expect(await screen.findByRole("heading", { name: "No encontramos esta vacante" })).toBeVisible();
  expect(screen.queryByText("Contenido del apartado")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("Contenido del apartado")).toBeVisible();
  expect(loadDraftForEditAction).toHaveBeenCalledTimes(2);
});

it("ignores the previous vacancy's late draft result", async () => {
  let resolve!: (value: DraftEditResult) => void;
  vi.mocked(loadDraftForEditAction).mockReturnValueOnce(new Promise(yes => { resolve = yes; })).mockResolvedValueOnce({ ok: false, reason: "not_found" });
  const { rerender } = render(shell());
  rerender(<VacancyConfigShell draftId="223e4567-e89b-42d3-a456-426614174000"><p>Contenido del apartado</p></VacancyConfigShell>);
  await screen.findByRole("heading", { name: "No encontramos esta vacante" });
  await act(async () => resolve(success));
  expect(screen.queryByText("Contenido del apartado")).not.toBeInTheDocument();
  expect(screen.queryByText("Borrador")).not.toBeInTheDocument();
});

it("recognizes ended access at the draft gate when the team module is enabled", async () => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ok: false, reason: "not_found" });
  vi.mocked(loadTeamAction).mockResolvedValue({ ok: false, code: "team_access_ended", status: 404 });
  render(<VacancyConfigShell draftId={read.id} teamEnabled><p>Private team</p></VacancyConfigShell>);
  expect(await screen.findByRole("heading", { name: "Ya no formas parte del equipo de esta vacante" })).toBeVisible();
  expect(screen.queryByText("Private team")).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Apartados de configuración de la vacante" })).not.toBeInTheDocument();
});

it("preserves generic configuration not-found in api mode", async () => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ok: false, reason: "not_found" });
  vi.mocked(loadTeamAction).mockResolvedValue({ ok: false, code: "not_found", status: 404 });
  render(<VacancyConfigShell draftId={read.id} teamEnabled><p>Private team</p></VacancyConfigShell>);
  expect(await screen.findByRole("heading", { name: "No encontramos esta vacante" })).toBeVisible();
});

it("handles rejected draft reads safely", async () => {
  vi.mocked(loadDraftForEditAction).mockRejectedValueOnce(new Error("network"));
  render(shell());
  expect(await screen.findByRole("heading", { name: "No hubo respuesta del servidor" })).toBeVisible();
});
