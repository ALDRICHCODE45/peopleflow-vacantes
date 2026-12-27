import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { OrgCandidateDetailSheet } from "./detail-sheet";
import { loadOrgCandidateDetailAction } from "./detail-actions";
import { detailFixture, id } from "./test-fixtures";
import { loadOrgCandidateHistoryAction } from "../history/history-actions";
vi.mock("../edit/edit-actions", () => ({ saveOrgCandidateEditAction: vi.fn() }));
vi.mock("../history/history-actions", () => ({ loadOrgCandidateHistoryAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
vi.mock("./detail-actions", () => ({ loadOrgCandidateDetailAction: vi.fn() }));
vi.mock("@/features/languages/use-language-catalog", () => ({ useLanguageCatalog: () => ({ data: { items: [{ code: "es", name: "Español" }] } }) }));
beforeEach(() => { vi.resetAllMocks(); vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data: detailFixture() }); vi.mocked(loadOrgCandidateHistoryAction).mockResolvedValue({ ok: true, data: { items: [], next_cursor: null } }); });
afterEach(cleanup);
const identity = { kind: "manual" as const, id: id(1) };
const open = () => render(<OrgCandidateDetailSheet candidate={identity} onOpenChange={vi.fn()} />);
async function processes() { fireEvent.click(await screen.findByRole("tab", { name: /^Procesos/ })); return screen.getByRole("region", { name: "Procesos" }); }
it.each(["manual", "organic"] as const)("shows the %s header facts, never mixing origin dates", async kind => {
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data: detailFixture(kind) });
  render(<OrgCandidateDetailSheet candidate={{ ...identity, kind }} onOpenChange={vi.fn()} />);
  const title = await screen.findByRole("heading", { name: "Lucía Ramírez Torres" });
  expect(title.closest('[data-slot="sheet-header"]')).not.toBeNull();
  expect(screen.getByText(kind === "manual" ? "Manual" : "Orgánico")).toHaveAttribute("data-slot", "badge");
  if (kind === "manual") {
    expect(screen.getByText(/Agregado por Tomás Ríos ·/)).toBeVisible();
    expect(screen.getByText("Desarrolladora Frontend · Empresa actual")).toBeVisible();
    expect(screen.queryByText(/Primera postulación/)).not.toBeInTheDocument();
  } else {
    expect(screen.getByText(/Primera postulación ·/)).toBeVisible();
    expect(screen.queryByText(/Agregado por Tomás Ríos ·/)).not.toBeInTheDocument();
  }
});
it("renders contact links and six professional profile rows", async () => {
  open();
  const contact = await screen.findByRole("region", { name: "Contacto" });
  expect(within(contact).getByRole("link", { name: "lucia@example.com" })).toHaveAttribute("href", "mailto:lucia@example.com");
  expect(within(contact).getByRole("link", { name: "+52 33 1234 5678" })).toHaveAttribute("href", "tel:+523312345678");
  const profile = screen.getByRole("region", { name: "Perfil profesional" });
  expect(Array.from(profile.querySelectorAll("dt")).map(dt => dt.textContent)).toEqual(["Ubicación", "Experiencia", "Seniority", "Estudios", "Idiomas", "Enlaces"]);
  expect(within(profile).getByText("Licenciatura o Ingeniería · Maestría en curso")).toBeVisible();
  expect(within(profile).getByText("Español Nativo")).toHaveAttribute("data-slot", "badge");
  expect(within(profile).getByText("React")).toHaveAttribute("data-slot", "badge");
  expect(within(profile).getByText("4.5 años")).toBeVisible();
});
it("uses Sin dato and honest attribution for missing facts and no processes", async () => {
  const data = detailFixture(); data.contact = { email: null, phone: null }; data.created_by = { id: id(6), name: null }; data.participations = [];
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data }); open();
  const contact = await screen.findByRole("region", { name: "Contacto" });
  expect(within(contact).getAllByText("Sin dato")).toHaveLength(2);
  expect(screen.getByText(/Agregado por Cuenta no disponible ·/)).toBeVisible();
  expect(screen.getByRole("heading", { name: "No tiene procesos activos", level: 3 })).toBeVisible();
  expect(within(screen.getByRole("region", { name: "Procesos activos" })).getByText("No hay participaciones de esta persona en las vacantes de tu organización. No puedes vincularla desde esta ficha; puedes volver a revisar su perfil.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Ver todos los procesos" }));
  const section = screen.getByRole("region", { name: "Procesos" });
  expect(within(section).getByRole("heading", { name: "Todavía no tiene procesos", level: 3 })).toBeVisible();
  expect(section.querySelector('[data-slot="empty-icon"]')).toHaveClass("bg-muted");
  fireEvent.click(within(section).getByRole("button", { name: "Ver resumen" }));
  expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
});
it("orders participations newest first and shows lifecycle, substate, discard, source and CV", async () => {
  const data = detailFixture(); const current = data.participations[0];
  data.participations = [{ ...current, id: id(7), vacancy: { id: id(8), title: "Backend", lifecycle: { publication: "closed", process: "finished" } }, state: "discarded", substate: null, source: "organic", added_by: null, cv: null, applied_at: "2026-10-20T10:00:00Z", discard: { reason: { group: "candidate", key: "unresponsive" }, comment: "No respondió\nal correo", discarded_at: data.created_at } }, current];
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data }); open();
  const section = await processes();
  expect(within(section).getAllByRole("link").filter(a => a.getAttribute("href")?.endsWith("/pipeline")).map(a => a.textContent)).toEqual(["Frontend", "Backend"]);
  expect(within(section).getByRole("link", { name: "Frontend" })).toHaveAttribute("href", `/empresa/vacantes/${id(3)}/pipeline`);
  ["Activa", "Cerrada", "Proceso finalizado", "Descartado · Sin respuesta del candidato", "No respondió al correo", "cv.pdf", "Sin CV en este proceso"].forEach(text => expect(within(section).getByText(text)).toBeVisible());
  const frontend = within(section).getByRole("link", { name: "Frontend" }).closest('[role="listitem"]')!;
  const backend = within(section).getByRole("link", { name: "Backend" }).closest('[role="listitem"]')!;
  expect(section.querySelectorAll('[data-slot="card"]')).toHaveLength(0);
  expect(frontend).toHaveTextContent("Entrevista · Esperando respuesta");
  expect(frontend).toHaveTextContent("Ingreso manual 21 oct 2026 · Agregado por Tomás Ríos");
  expect(backend).toHaveTextContent("Postulación 20 oct 2026");
  expect(backend).toHaveTextContent("CerradaProceso finalizado");
  expect(backend).toContainElement(within(section).getByText("No respondió al correo"));
  const download = within(section).getByRole("link", { name: "Descargar CV de Frontend" });
  expect(download).toHaveAttribute("href", `/api/company/candidates/manual/${id(1)}/participations/${id(2)}/cv`);
  expect(download).toHaveAttribute("download");
});
it("renders paused and never-published lifecycles", async () => {
  const data = detailFixture(); data.participations[0].vacancy.lifecycle = { publication: "paused", process: "active" };
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data }); const view = open();
  expect(within(await processes()).getByText("Pausada")).toBeVisible(); view.unmount();
  data.participations[0].vacancy.lifecycle = { publication: null, process: null }; open();
  expect(within(await processes()).getByText("Borrador")).toBeVisible();
});
it.each(["not_found", "server_error"] as const)("keeps %s inside the sheet with a retry for other failures", async reason => {
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValueOnce({ ok: false, reason, reference: {} }); open();
  expect(await screen.findByText(reason === "not_found" ? "Este candidato ya no está disponible" : "No pudimos cargar el detalle")).toBeVisible();
  if (reason !== "not_found") { fireEvent.click(screen.getByRole("button", { name: "Reintentar" })); expect(await screen.findByRole("heading", { name: "Lucía Ramírez Torres" })).toBeVisible(); expect(loadOrgCandidateDetailAction).toHaveBeenCalledTimes(2); }
});
it("shows a layout skeleton and ignores late reads after closing", async () => {
  let resolve!: (value: Awaited<ReturnType<typeof loadOrgCandidateDetailAction>>) => void;
  vi.mocked(loadOrgCandidateDetailAction).mockReturnValue(new Promise(yes => { resolve = yes; }));
  const onOpenChange = vi.fn(); const view = render(<OrgCandidateDetailSheet candidate={identity} onOpenChange={onOpenChange} />);
  expect(await screen.findByRole("status")).toHaveTextContent("Cargando detalle");
  expect(document.querySelectorAll('[data-org-detail-skeleton] section')).toHaveLength(3);
  expect(document.querySelector('[data-slot="sheet-overlay"]')).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar ficha" })); expect(onOpenChange).toHaveBeenCalledWith(false);
  view.rerender(<OrgCandidateDetailSheet candidate={null} onOpenChange={onOpenChange} />);
  await act(async () => resolve({ ok: true, data: detailFixture() }));
  expect(screen.queryByRole("heading", { name: "Lucía Ramírez Torres" })).not.toBeInTheDocument();
});
it("focuses the title and restores the opening row action after closing", async () => {
  function Harness() { const [candidate, setCandidate] = useState<typeof identity | null>(null); return <><button onClick={() => setCandidate(identity)}>Ver ficha</button><OrgCandidateDetailSheet candidate={candidate} onOpenChange={open => { if (!open) setCandidate(null); }} /></>; }
  render(<Harness />); const opener = screen.getByRole("button", { name: "Ver ficha" }); opener.focus(); fireEvent.click(opener);
  const title = await screen.findByRole("heading", { name: "Lucía Ramírez Torres" }); await waitFor(() => expect(title).toHaveFocus());
  fireEvent.click(screen.getByRole("button", { name: "Cerrar ficha" })); await waitFor(() => expect(opener).toHaveFocus());
});
it("does not request until opened and discards a stale candidate response", async () => {
  let resolve!: (value: Awaited<ReturnType<typeof loadOrgCandidateDetailAction>>) => void;
  const view = render(<OrgCandidateDetailSheet candidate={null} onOpenChange={vi.fn()} />); expect(loadOrgCandidateDetailAction).not.toHaveBeenCalled();
  vi.mocked(loadOrgCandidateDetailAction).mockReturnValueOnce(new Promise(yes => { resolve = yes; }));
  view.rerender(<OrgCandidateDetailSheet candidate={identity} onOpenChange={vi.fn()} />); view.rerender(<OrgCandidateDetailSheet candidate={{ kind: "organic", id: id(10) }} onOpenChange={vi.fn()} />);
  await screen.findByRole("heading", { name: "Lucía Ramírez Torres" }); await act(async () => resolve({ ok: true, data: { ...detailFixture(), full_name: "Viejo" } })); expect(screen.queryByText("Viejo")).not.toBeInTheDocument();
});
it("offers previous participations when none is active and returns from empty history to Resumen", async () => {
  const data = detailFixture(); data.participations[0].state = "discarded";
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data }); open();
  await screen.findByRole("heading", { name: "No tiene procesos activos", level: 3 });
  const active = screen.getByRole("region", { name: "Procesos activos" });
  expect(within(active).getByText("No hay participaciones activas en procesos en curso. Puedes consultar sus participaciones anteriores en Procesos.")).toBeVisible();
  expect(active.querySelector('[data-slot="empty-icon"]')).toHaveClass("bg-muted");
  fireEvent.click(within(active).getByRole("button", { name: "Ver todos los procesos" }));
  expect(screen.getByRole("link", { name: "Frontend" })).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "Historial" }));
  await screen.findByRole("heading", { name: "Todavía no hay cambios", level: 3 });
  fireEvent.click(within(screen.getByRole("region", { name: "Historial de cambios" })).getByRole("button", { name: "Ver resumen" }));
  expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
});
it("underlines the process vacancy link only on hover (QA L8)", async () => {
  open(); const section = await processes(); const link = within(section).getByRole("link", { name: "Frontend" }); expect(link).not.toHaveClass("underline"); expect(link).toHaveClass("hover:underline");
});
it("explains the owner's restriction when the detail is restricted mid-session", async () => {
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: false, reason: "forbidden", reference: { status: 403, code: "talent_base_restricted" } });
  open();
  expect(await screen.findByText("Base de talento restringida")).toBeVisible();
  expect(screen.getByText("El owner limitó el acceso a la Base de talento. Sigues viendo a los candidatos de tus vacantes desde su tablero.")).toBeVisible();
  expect(screen.queryByText("No pudimos cargar el detalle")).toBeNull();
});
it("says what could not be read, and does not let anybody edit over it", async () => {
  const data = detailFixture();
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data: { ...data, profile: { ...data.profile, seniority: null, languages: [] }, skills: [], education: null, summary: null, linkedin_url: null, portfolio_url: null, corrected_fields: [],
    unreadable: ["profile.seniority", "profile.languages", "skills", "education", "summary", "linkedin_url", "corrected_fields"] } });
  open();
  const profile = await screen.findByRole("region", { name: "Perfil profesional" });
  expect(within(profile).getAllByText("No disponible")).toHaveLength(4); // seniority, languages, links and skills
  expect(within(profile).getAllByText("Sin dato")).toHaveLength(1); // the place, which nobody wrote
  for (const text of ["Detalle de estudios no disponible.", "Resumen no disponible.", "No pudimos leer qué datos corrigió tu empresa."]) expect(within(profile).getByText(text)).toBeVisible();
  const edit = screen.getByRole("button", { name: "Editar datos" });
  expect(edit).toBeDisabled(); expect(edit).toHaveAccessibleDescription("No pudimos leer todos sus datos. Para no perderlos, la edición está en pausa.");
});
it("counts a process that could not be read instead of saying that there is none", async () => {
  vi.mocked(loadOrgCandidateDetailAction).mockResolvedValue({ ok: true, data: { ...detailFixture(), participations: [], unreadable_items: 1 } });
  open();
  const active = await screen.findByRole("region", { name: "Procesos activos" });
  expect(active).toHaveTextContent("Falta 1 proceso en esta lista: no pudimos leer sus datos."); expect(active).not.toHaveTextContent("No tiene procesos activos");
  expect(screen.getByRole("button", { name: "Editar datos" })).toBeEnabled();
  expect(screen.getByRole("tab", { name: "Procesos 1" })).toBeVisible();
  expect(await processes()).not.toHaveTextContent("Todavía no tiene procesos");
});
