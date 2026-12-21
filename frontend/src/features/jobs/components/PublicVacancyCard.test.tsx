import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import "@testing-library/jest-dom/vitest";
import { legacyDetail, listItem, vacancyDetail } from "../api/public-fixtures";
import { PublicVacancyCard } from "./PublicVacancyCard";
import { VacancyCard } from "./VacancyCard";

const NOW = new Date("2026-10-18T12:00:00Z");
afterEach(() => { cleanup(); vi.useRealTimers(); });

it.each([vacancyDetail, legacyDetail])("uses a company tile and horizontal salary footer for $source without invented data", (detail) => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  const { container } = render(<ul><VacancyCard job={listItem(detail)} /></ul>);
  const card = container.querySelector('[data-slot="card"]')!;
  expect(card).not.toHaveClass("md:grid-cols-[minmax(0,1fr)_14rem]");
  expect(card.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent("Ac");
  const footer = card.querySelector('[data-slot="card-footer"]')!;
  expect(footer).toHaveClass("border-t", "bg-muted/40", "justify-between");
  expect(within(footer as HTMLElement).getByRole("link", { name: "Ver vacante" })).toHaveClass("bg-primary", "min-h-11");
  expect(footer.querySelector('[data-public-salary]')).not.toBeNull();
  // T6 (L14): the compact card's one facts line; conditions, applicants and screening live on the detail.
  expect(screen.queryByRole("list", { name: "Condiciones principales" })).toBeNull();
  expect(card.querySelector("[data-public-card-meta] [data-public-card-where]")).toHaveTextContent(detail.source === "vacancy" ? "Ciudad de México · Híbrido" : "Ciudad de México · Remoto");
  if (detail.source === "legacy") expect(container).not.toHaveTextContent(/Indefinido|Tecnología y sistemas|Mensual/);
  expect(container).not.toHaveTextContent(/Destacada|Verificada|Responde|postulantes|Postulación rápida/);
  expect(screen.queryByRole("button", { name: /Guardar/ })).toBeNull();
});

it("keeps «place · modality» order without filling absent optional facts", () => {
  const { container, rerender } = render(<PublicVacancyCard job={{ ...listItem(vacancyDetail), seniority: "senior" }} />);
  const where = () => container.querySelector("[data-public-card-where]");
  expect(where()).toHaveTextContent(/^Ciudad de México · Híbrido$/u);
  expect(container).not.toHaveTextContent(/Senior|Indefinido/);
  rerender(<PublicVacancyCard job={listItem({ ...legacyDetail, location: null, location_label: null })} />);
  expect(where()).toHaveTextContent(/^Remoto$/u);
  expect(container.querySelector('[data-slot="card-description"]')).not.toHaveTextContent("·");
});

// L19 (03-A): the initials tile is the brand's violet tint with violet initials, the same for every company and source.
it("uses the violet initials tile consistently across company names and sources", () => {
  const job = listItem(vacancyDetail);
  const { container, rerender } = render(<PublicVacancyCard job={job} />);
  const fallback = () => container.querySelector('[data-slot="avatar-fallback"]')!;
  const first = fallback().className;
  expect(fallback()).toHaveClass("bg-brand-selected", "text-primary-text", "border", "border-transparent");
  expect(fallback()).not.toHaveClass("bg-background");
  expect(first).not.toMatch(/#[0-9a-f]|dark:/i);
  rerender(<PublicVacancyCard job={{ ...listItem(legacyDetail), company: { ...job.company, name: "Otra Empresa" } }} />);
  expect(fallback()).toHaveAttribute("class", first);
  expect(fallback()).toHaveTextContent("OE");
});

// T6 / S6: the compact card shows the date («Hace 2 h» once mounted) next to «Nueva»; no tooltip.
it("conveys freshness with Nueva and the publication date line, without a tooltip", () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  const { container } = render(<PublicVacancyCard job={{ ...listItem(vacancyDetail), published_at: "2026-10-18T10:00:00Z" }} />);
  expect(container.querySelector("time")).toHaveTextContent("Hace 2 h");
  expect(screen.queryByRole("tooltip")).toBeNull();
  expect(screen.getByText("Nueva").closest('[data-slot="card-action"]')).not.toBeNull();
});

it.each([
  ["2026-10-16T12:00:00.001Z", true],
  ["2026-10-16T12:00:00Z", false],
  ["2026-10-18T12:00:01Z", false],
])("marks Nueva only for a nonfuture publication strictly younger than 48 h: %s", (published_at, isNew) => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  render(<PublicVacancyCard job={{ ...listItem(vacancyDetail), published_at }} />);
  expect(screen.queryByText("Nueva") !== null).toBe(isNew);
});

it("hydrates without clock-dependent markup mismatches before mounting the freshness badge", async () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  const job = { ...listItem(vacancyDetail), published_at: "2026-10-18T10:00:00Z" };
  const html = renderToString(<ul><PublicVacancyCard job={job} /></ul>);
  expect(html).not.toContain("Hace 2 h");
  expect(html).not.toContain(">Nueva<");
  const element = document.createElement("div");
  const parsed = new DOMParser().parseFromString(html, "text/html");
  element.append(...Array.from(parsed.body.childNodes));
  document.body.append(element);
  const onRecoverableError = vi.fn();
  vi.setSystemTime(new Date("2026-10-18T13:00:00Z"));
  let root: ReturnType<typeof hydrateRoot>;
  try {
    await act(async () => { root = hydrateRoot(element, <ul><PublicVacancyCard job={job} /></ul>, { onRecoverableError }); });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(element).toHaveTextContent("Nueva");
  } finally {
    await act(async () => { root?.unmount(); });
    element.remove();
  }
});

it.each([vacancyDetail, legacyDetail])("uses a quiet honest salary absence for $source", (detail) => {
  const job = detail.source === "vacancy" ? { ...listItem(detail), compensation: null } : { ...listItem(detail), legacy_salary: null };
  const { container } = render(<PublicVacancyCard job={job} />);
  expect(screen.getByText("Salario no publicado")).toHaveClass("text-muted-foreground");
  expect(container.querySelector('[data-public-salary]')).toBeNull();
  expect(container).not.toHaveTextContent(/A convenir|Salario a convenir/);
});

it("renders projection content through VacancyCard safely as text; the description stays on the detail (T6)", () => {
  const { container } = render(<VacancyCard job={{ ...listItem(vacancyDetail), title: "<b>Backend</b> Go", excerpt: "<b>Construye servicios</b>" }} />);
  expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("<b>Backend</b> Go");
  expect(container.querySelector("b")).toBeNull();
  expect(container).not.toHaveTextContent("Construye servicios");
  expect(screen.getByRole("list", { name: "Habilidades" })).toBeVisible();
  expect(screen.queryByLabelText("Beneficios")).toBeNull();
});

it("leaves no enrichment placeholders for absent legacy content", () => {
  const { container } = render(<PublicVacancyCard job={{ ...listItem(legacyDetail), excerpt: null }} />);
  expect(container.querySelector('[data-slot="separator"]')).toBeNull();
  expect(container).not.toHaveTextContent(/Habilidades|Beneficios|Postulación rápida/);
});

it("stretches «Ver vacante» across the footer below sm", () => {
  const job = { ...listItem(vacancyDetail), benefits_total: 5 };
  const { container } = render(<ul><PublicVacancyCard job={job} /></ul>);
  const cta = screen.getByRole("link", { name: "Ver vacante" });
  expect(cta).toHaveClass("min-h-11", "max-sm:flex-1");
  // The save/status bar yields the whole row to the CTA on phones; an empty status slot takes no room.
  const group = container.querySelector('[data-slot="card-footer"] > div:last-child')!;
  expect(group.className).toContain("max-sm:[&_[data-pf-action-bar-actions]]:basis-full");
  expect(group.className).toContain("max-sm:[&_[data-pf-action-bar-actions]>a]:flex-1");
  // An idle status slot collapses its height and the row gap but is never display:none (its live region stays in the accessibility tree).
  expect(group.className).toContain("[&_[data-pf-action-status-slot]:empty]:min-h-0");
  expect(group.className).toContain("max-sm:[&_[data-pf-action-bar:has([data-pf-action-status-slot]:empty)]]:gap-y-0");
  expect(group.className).not.toMatch(/\):hidden|:empty\]:hidden/u);
});

// odd/tasks/public-board-chrome.md S11 + L27 «Tarjeta móvil: Sí, compacta en celular»: below 768 px the same card (same
// HTML, S7) shows only title, company, «location · modality», salary and «Ver vacante» (44 px) with the save/owner actions;
// from 768 px up nothing changes (the classes below are `max-md:` / `md:hidden` only).
it("S11 phone card: title, company, «location · modality», salary and the 44 px actions; the rest steps aside below 768 px", () => {
  const job = { ...listItem(vacancyDetail), seniority: "senior" as const };
  const { container } = render(<PublicVacancyCard job={job} />);
  const card = container.querySelector<HTMLElement>('[data-slot="card"]')!;
  const tokens = (node: Element | null) => node!.className.split(/\s+/);
  expect(tokens(card)).toContain("max-md:[--card-spacing:--spacing(4)]");
  expect(tokens(card.querySelector('[data-slot="avatar-fallback"]')!.closest('[data-slot="card-header"] > div'))).toContain("max-md:hidden");
  const meta = card.querySelector("[data-public-phone-meta]")!;
  expect(tokens(meta)).toContain("md:hidden");
  expect(meta).toHaveTextContent(/^Ciudad de México · (Presencial|Híbrido|Remoto)$/u);
  // The desktop-only parts (T6: facts/date line and skills) step aside; description, conditions and benefits are not on the card.
  for (const node of [card.querySelector("[data-public-card-meta]"), card.querySelector('[aria-label="Habilidades"]')])
    expect(tokens(node), node?.outerHTML.slice(0, 80)).toContain("max-md:hidden");
  for (const gone of ["[data-public-job-chips]", "[data-public-secondary-facts]", '[aria-label="Beneficios"]', "p.line-clamp-2"]) expect(card.querySelector(gone)).toBeNull();
  // Title and company stay; salary and «Ver vacante» stay in the footer.
  expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(job.title);
  expect(within(card.querySelector('[data-slot="card-footer"]') as HTMLElement).getByRole("link", { name: "Ver vacante" })).toHaveClass("min-h-11");
  expect(card.querySelector("[data-public-salary]")).not.toBeNull();
});
