import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { usePathname } from "next/navigation";
import { loadDraftForEditAction, type DraftEditResult } from "@/features/jobs/drafts/reopen/load";
import { draftEditSeedFromRead } from "@/features/jobs/drafts/reopen/seed";
import { filledDraftRead } from "@/features/jobs/drafts/reopen/test-fixture";
import { listDraftsAction } from "@/features/jobs/drafts/list/actions";
import { VACANCY_CONFIG_MODULES, VacancyConfigShell } from "./shell";
import { loadTeamAction } from "@/features/vacancy-team/actions";
vi.mock("@/features/vacancy-team/actions", () => ({ loadTeamAction: vi.fn() }));
import { loadDraftPublicationAction } from "@/features/jobs/drafts/pipeline/publication-actions";
vi.mock("@/features/jobs/drafts/pipeline/publication-actions", () => ({ loadDraftPublicationAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/reopen/load", () => ({ loadDraftForEditAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/list/actions", () => ({ listDraftsAction: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => `/empresa/vacantes/${read.id}/configuracion/columnas`) }));
// Like the real header: `title={null}` drops the heading (the vacancy frame owns the h1) and only the crumb remains.
vi.mock("@/components/company-dashboard/site-header", () => ({ SiteHeader: ({ title, parent, status }: { title?: React.ReactNode; parent: { label: string; href: string }; status?: React.ReactNode }) => <header>{title !== null && <h1>{title}</h1>}<a href={parent.href}>{parent.label}</a>{status}</header> }));
const read = filledDraftRead();
const success = { ok: true, seed: { ...draftEditSeedFromRead(read), lifecycle: { ...read.lifecycle, publication: null, process: null } }, identity: { draftId: read.id, etag: '"etag"' } } as const;
const shell = () => <VacancyConfigShell draftId={read.id}><p>Contenido del apartado</p></VacancyConfigShell>;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/columnas`);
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
  expect(screen.getByRole("heading", { level: 2, name: "Configuración de la vacante" })).toBeVisible();
  expect(screen.getByText("Ajusta cómo funciona esta vacante. Los cambios de cada apartado se guardan por separado.")).toBeVisible();
  expect(screen.getByText("Contenido del apartado")).toBeVisible();
});
it("S9: Configuración is the current tab of the vacancy tabs, and its module nav stays inside it", async () => {
  render(shell());
  const tabs = await screen.findByRole("navigation", { name: "Secciones de la vacante" });
  expect(within(tabs).getAllByRole("link").map(link => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")])).toEqual([
    ["Pipeline", `/empresa/vacantes/${read.id}/pipeline`, null],
    ["Mapa", `/empresa/vacantes/${read.id}/mapa`, null],
    ["Documentos", `/empresa/vacantes/${read.id}/documentos`, null],
    ["Configuración", `/empresa/vacantes/${read.id}/configuracion`, "page"],
  ]);
  const modules = screen.getByRole("navigation", { name: "Apartados de configuración de la vacante" });
  expect(modules).not.toContainElement(tabs);
  expect(tabs.compareDocumentPosition(modules) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(modules).getByRole("link", { name: /Columnas del pipeline/ })).toHaveAttribute("aria-current", "page");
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
it("lists only implemented modules with active navigation and descriptions", async () => {
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  const links = within(nav).getAllByRole("link");
  expect(VACANCY_CONFIG_MODULES.map(module => module.slug)).toEqual(["columnas", "entrega", "solicitud", "checklist", "psicometria", "automatizaciones", "cliente"]);
  expect(links).toHaveLength(VACANCY_CONFIG_MODULES.length);
  for (const [index, module] of VACANCY_CONFIG_MODULES.entries()) {
    expect(links[index]).toHaveTextContent(module.title);
    expect(links[index]).toHaveTextContent(module.description);
    expect(links[index]).toHaveAttribute("href", `/empresa/vacantes/${read.id}/configuracion/${module.slug}`);
    expect(links[index]).toHaveClass("min-h-10");
    if (module.slug === "columnas") {
      expect(links[index]).toHaveAttribute("aria-current", "page");
      expect(links[index]).toHaveClass("bg-card", "text-foreground", "ring-1", "ring-primary/40");
    } else expect(links[index]).not.toHaveAttribute("aria-current");
  }
});
it("does not expose a Subestados link on its obsolete route", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/subestados`);
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  const links = within(nav).getAllByRole("link");
  expect(links[0]).not.toHaveAttribute("aria-current");
  expect(links).toHaveLength(7);
  expect(within(nav).queryByRole("link", { name: /Subestados/ })).not.toBeInTheDocument();
});
it("marks Entrega current after the columns link", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/entrega`);
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  const links = within(nav).getAllByRole("link");
  expect(links[1]).toHaveTextContent("Entrega"); expect(links[1]).toHaveTextContent("Columna de corte, objetivo y fecha compromiso.");
  expect(links[1]).toHaveAttribute("aria-current", "page"); expect(links[0]).not.toHaveAttribute("aria-current");
});
it("marks Solicitud current after Entrega with the management description and icon", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/solicitud`);
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  const links = within(nav).getAllByRole("link");
  expect(links[2]).toHaveTextContent("Solicitud"); expect(links[2]).toHaveTextContent("Fecha de solicitud y plazas a cubrir.");
  expect(links[2]).toHaveAttribute("aria-current", "page"); expect(links[2].querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(links[1]).not.toHaveAttribute("aria-current");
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
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByText("Contenido del apartado")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("Contenido del apartado")).toBeVisible();
  expect(loadDraftForEditAction).toHaveBeenCalledTimes(2);
});
it("does not mark an unrelated pathname as the current module", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/otro`);
  render(shell());
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  for (const link of within(nav).getAllByRole("link")) {
    expect(link).not.toHaveAttribute("aria-current");
    expect(link).not.toHaveClass("bg-card");
  }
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
it("registers Equipo only when the server enables the team module, without changing existing navigation", async () => {
  vi.mocked(usePathname).mockReturnValue(`/empresa/vacantes/${read.id}/configuracion/equipo`);
  render(<VacancyConfigShell draftId={read.id} teamEnabled><p>Equipo</p></VacancyConfigShell>);
  const nav = await screen.findByRole("navigation", { name: "Apartados de configuración de la vacante" });
  expect(within(nav).getAllByRole("link")).toHaveLength(8);
  const team = within(nav).getByRole("link", { name: /Equipo/ });
  expect(team).toHaveTextContent("Personas, funciones y movimientos de la vacante.");
  expect(team).toHaveAttribute("aria-current", "page");
  expect(team).toHaveAttribute("href", `/empresa/vacantes/${read.id}/configuracion/equipo`);
  expect(team).toHaveClass("bg-card", "ring-1", "min-h-10");
});
it("recognizes ended access at the draft gate when the team module is enabled", async () => {
  vi.mocked(loadDraftForEditAction).mockResolvedValue({ ok: false, reason: "not_found" });
  vi.mocked(loadTeamAction).mockResolvedValue({ ok: false, code: "team_access_ended", status: 404 });
  render(<VacancyConfigShell draftId={read.id} teamEnabled><p>Private team</p></VacancyConfigShell>);
  expect(await screen.findByRole("heading", { name: "Ya no formas parte del equipo de esta vacante" })).toBeVisible();
  expect(screen.queryByText("Private team")).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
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
