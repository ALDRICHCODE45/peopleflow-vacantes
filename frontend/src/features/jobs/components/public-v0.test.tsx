import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { legacyDetail, listItem, vacancyDetail } from "../api/public-fixtures";
import { PublicVacancyCard } from "./PublicVacancyCard";
import { PublicJobDetailView } from "./PublicJobDetailView";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// T6 (odd/tasks/ui-audit-fixes.md, L14): the v0 header and footer stay; from 768 px the card is the compact 01 artboard.
it("composes the listing header, the compact facts line, three skills and the horizontal footer", () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-18T12:00:00Z"));
  const job = { ...listItem(vacancyDetail), published_at: "2026-10-18T10:00:00Z", benefits_total: 5, skills_total: 8, skills_preview: ["Go", "SQL", "Git", "HTTP", "Linux", "Docker"] };
  const { container } = render(<PublicVacancyCard job={job} />);
  expect(container.querySelector('[data-slot="card"]')).toHaveClass("[--card-spacing:--spacing(6)]");
  expect(container.querySelector('[data-slot="avatar"]')).toHaveClass("size-12", "rounded-xl");
  expect(screen.getByRole("heading", { name: job.title })).toHaveClass("text-lg", "font-semibold");
  expect(screen.getByText("Nueva").closest('[data-slot="card-action"]')).not.toBeNull();
  expect(container.querySelector("[data-public-card-meta]")).toHaveTextContent("Ciudad de México · Híbrido");
  expect(container.querySelector("[data-public-card-meta] time")).toHaveAttribute("datetime", job.published_at);
  expect(screen.queryByRole("list", { name: "Condiciones principales" })).toBeNull();
  expect(screen.getByRole("list", { name: "Habilidades" })).toHaveTextContent("GoSQLGit");
  expect(screen.getByText("+5")).toBeVisible();
  expect(screen.queryByRole("link", { name: /beneficios más/ })).toBeNull();
  expect(container.querySelector("details")).toBeNull();
  expect(container).not.toHaveTextContent(/Tiempo completo|Indefinido|Tecnología y sistemas|postulantes|Postulación rápida/);
  const footer = container.querySelector('[data-slot="card-footer"]')!;
  expect(footer).toHaveClass("bg-muted/40", "max-[480px]:flex-col");
  expect(footer.querySelector("[data-public-salary] > span:first-child")).toHaveTextContent("$30,000 – $40,000");
  expect(footer.querySelector("[data-public-salary] > span:first-child")).toHaveClass("tabular-nums");
  expect(within(footer as HTMLElement).getByText("Mensual · Bruto")).toBeVisible();
  expect(within(footer as HTMLElement).getByRole("link", { name: "Ver vacante" })).toHaveClass("min-h-11", "bg-primary");
});

it("renders the detail hero, glance facts, data-only anchors and benefits icons", () => {
  const { container } = render(<PublicJobDetailView job={vacancyDetail} />);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 })).toHaveClass("sm:text-4xl", "text-balance");
  expect(container.querySelector('[data-slot="avatar"]')).toHaveClass("size-16");
  expect(screen.queryByRole("navigation", { name: "Ruta de navegación" })).toBeNull();
  expect(container.querySelector('[data-slot="public-job-detail"]')?.firstElementChild).toHaveAttribute("data-slot", "card");
  expect(screen.getByText("16 de octubre de 2026", { selector: "time" }).parentElement).toHaveTextContent("Publicada el 16 de octubre de 2026");
  const glance = screen.getByRole("heading", { name: "La vacante de un vistazo" }).closest('[data-slot="card"]')!;
  expect(glance.querySelectorAll("dt")).toHaveLength(5);
  expect(glance).not.toHaveTextContent("Nivel");
  expect(glance.querySelector("dl")).toHaveClass("grid-cols-2", "sm:grid-cols-3");
  const nav = screen.getByRole("navigation", { name: "Secciones de la vacante" });
  for (const [label, id] of [["Descripción", "descripcion"], ["Requisitos", "requisitos"], ["Beneficios", "beneficios"], ["Habilidades", "habilidades"]]) {
    expect(within(nav).getByRole("link", { name: label })).toHaveAttribute("href", `#${id}`);
    expect(container.querySelector(`#${id}`)).not.toBeNull();
  }
  expect(screen.getByRole("heading", { name: "Lo que buscamos" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Requisitos indispensables" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "También valoramos" })).toBeVisible();
  expect(screen.getByText("Experiencia con Go").tagName).toBe("P");
  expect(container.querySelector("#beneficios .lucide-shield-plus")).not.toBeNull();
  expect(container.querySelector("#beneficios .lucide-gift")).not.toBeNull();
  expect(container.querySelector("#habilidades")).toHaveTextContent("GoSQL");
  expect(container.querySelector("aside")).toHaveClass("row-start-1", "lg:col-start-2", "lg:sticky");
  const aside = container.querySelector("aside")!;
  expect(within(aside).getByRole("heading", { name: "¿Te ves en este equipo?" })).toBeVisible();
  expect(aside).toHaveTextContent("Da el siguiente paso en tu carrera con Acme.");
  expect(within(aside).getByRole("link", { name: "Postularme" })).toHaveClass("h-12");
  expect(aside.querySelector('[data-slot="card-footer"]')).toHaveTextContent("Ciudad de México · Híbrido");
});

it("omits unavailable sections and facts for legacy, without inventing payment cadence", () => {
  const { container } = render(<PublicJobDetailView job={{ ...legacyDetail, location: null, location_label: null, description_plain: "" }} />);
  expect(screen.queryByRole("navigation", { name: "Secciones de la vacante" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "Sobre la vacante" })).toBeNull();
  const glance = screen.getByRole("heading", { name: "La vacante de un vistazo" }).closest('[data-slot="card"]')!;
  expect(glance).not.toHaveTextContent(/Ubicación|Jornada|Contrato|Área profesional/);
  expect(container).not.toHaveTextContent(/Mensual|Bruto|Neto|preguntas de filtro/);
  // No endpoint accepts a legacy row: no apply link, the same quiet note as the recruiter case.
  expect(screen.queryByRole("link", { name: "Postularme" })).toBeNull();
  const note = within(container.querySelector("aside")!).getByText("Esta vacante no recibe postulaciones en línea.");
  expect(note).toHaveClass("text-sm", "text-muted-foreground");
  // The "next step" pitch would contradict the note, so a legacy row omits it.
  expect(screen.queryByRole("heading", { name: "¿Te ves en este equipo?" })).toBeNull();
  expect(container).not.toHaveTextContent("Da el siguiente paso en tu carrera");
});

it("preserves authored rich lists, ordered starts and paragraph-only requirements", () => {
  const description = { schema_version: 1 as const, document: { type: "doc" as const, content: [
    { type: "bulletList" as const, content: [{ type: "listItem" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "Construir servicios" }] }] }] },
    { type: "orderedList" as const, attrs: { start: 3, type: null }, content: [{ type: "listItem" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "Revisar el código" }] }] }] },
  ] } };
  const job = { ...vacancyDetail, description, requirements: { required: "Primera línea\nSegunda línea", preferred: null } };
  const view = render(<PublicJobDetailView job={job} />);
  const content = view.container.querySelector(".pf-job-description")!;
  expect(content.querySelector("ul > li")).toHaveTextContent("Construir servicios");
  expect(content.querySelector("ol")).toHaveAttribute("start", "3");
  expect(screen.getByText(/Primera línea/)).toHaveClass("whitespace-pre-wrap");
  expect(screen.queryByRole("heading", { name: "También valoramos" })).toBeNull();
  view.unmount();
});

it("offers the share menu in the detail card (its options are covered by share-menu.test.tsx)", () => {
  render(<PublicJobDetailView job={vacancyDetail} />);
  expect(screen.getByRole("button", { name: "Compartir vacante" })).toHaveAttribute("aria-haspopup", "menu");
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
