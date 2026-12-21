import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import "@testing-library/jest-dom/vitest";
import { legacyDetail, listItem, vacancyDetail } from "../api/public-fixtures";
import type { PublicJobItem } from "../types";
import { PublicVacancyCard } from "./PublicVacancyCard";

// odd/tasks/ui-audit-fixes.md T6 / S6 + L14: desktop card 01 «Compacta» (design/board-desktop-card/01-compacta.html) from
// 768 px up. One DOM for every width (S7: the same HTML for every viewer); every rule below is a `md:`/`lg:` class or
// content, so the S11 phone card (`max-md:`) is untouched. jsdom does no layout: geometry is checked in the e2e
// (tests/e2e/public-board-card.spec.ts).

const NOW = new Date("2026-10-18T12:00:00Z");
afterEach(() => { cleanup(); vi.useRealTimers(); });

type Vacancy = Extract<PublicJobItem, { source: "vacancy" }>;
const vacancy = (patch: Partial<Vacancy> = {}): Vacancy => ({ ...listItem(vacancyDetail), ...patch });
const tokens = (node: Element | null) => (node?.getAttribute("class") ?? "").split(/\s+/u);
const show = (job: PublicJobItem) => {
  const view = render(<ul><PublicVacancyCard job={job} /></ul>);
  const card = view.container.querySelector<HTMLElement>('[data-slot="card"]')!;
  return { ...view, card };
};

it("lays the card out as one grid from 768 px: header, content and footer step aside (display: contents) for named areas", () => {
  const { card } = show(vacancy());
  expect(tokens(card)).toEqual(expect.arrayContaining(["md:grid", "md:grid-cols-[minmax(0,1fr)_auto]"]));
  // 768–1023: the salary under the facts; from 1024: the salary column on the right (artboard 01, 768 vs 1024/1440).
  expect(card.className).toContain("md:[grid-template-areas:'head_head'_'sal_sal'_'tags_act']");
  expect(card.className).toContain("lg:[grid-template-areas:'head_sal'_'tags_act']");
  const header = card.querySelector('[data-slot="card-header"]')!;
  expect(tokens(header)).toContain("md:[grid-area:head]");
  expect(header.className).toContain("md:[grid-template-areas:'logo_title_badge_.'_'logo_co_co_co'_'._meta_meta_meta']");
  // The title track grows only to its text, so «Nueva» sits right after the title, never at the far edge.
  expect(tokens(header)).toContain("md:has-data-[slot=card-action]:grid-cols-[4rem_minmax(0,max-content)_auto_minmax(0,1fr)]");
  expect(tokens(card.querySelector('[data-slot="card-content"]'))).toContain("md:contents");
  expect(tokens(card.querySelector('[data-slot="card-footer"]'))).toContain("md:contents");
  expect(tokens(card.querySelector("[data-public-salary-slot]"))).toContain("md:[grid-area:sal]");
  expect(tokens(card.querySelector("[data-public-card-skills]"))).toContain("md:[grid-area:tags]");
  expect(tokens(card.querySelector("[data-public-card-actions]"))).toContain("md:[grid-area:act]");
});

it("keeps only title, company, «place · modality», date, salary, 3 skills and the actions: description, benefits and the rest live on the detail", () => {
  const job = vacancy({ seniority: "senior", excerpt: "Construye servicios seguros.", benefits_total: 5, screening_questions: 0, applicants: "under_10" });
  const { container } = show(job);
  for (const gone of [/Construye servicios/, /Seguro de gastos médicos|Apoyo de transporte|beneficios más/, /Tiempo completo|Indefinido|Tecnología y sistemas|Senior/, /postulantes/, /Postulación rápida|preguntas? de filtro/])
    expect(container).not.toHaveTextContent(gone);
  expect(screen.queryByRole("list", { name: "Condiciones principales" })).toBeNull();
  expect(screen.queryByLabelText("Beneficios")).toBeNull();
  expect(screen.getByRole("heading", { level: 3, name: job.title })).toBeVisible();
  expect(container).toHaveTextContent("Acme");
  expect(container).toHaveTextContent("$30,000 – $40,000 MXN");
  expect(screen.getByRole("list", { name: "Habilidades" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Ver vacante" })).toHaveAttribute("href", `/vacantes/${job.id}`);
});

it("very long title: two lines at most from 768 px (line clamp on the link, never on the heading's focus ring), full text in the DOM and accessible name", () => {
  const title = "Desarrollador(a) Backend Senior para la plataforma de pagos y conciliación bancaria en tiempo real con equipos distribuidos en tres países";
  show(vacancy({ title }));
  const link = screen.getByRole("link", { name: title });
  expect(screen.getByRole("heading", { level: 3 })).toHaveAccessibleName(title);
  expect(tokens(link)).toContain("md:line-clamp-2");
  expect(link).toHaveAttribute("title", title);
  expect(tokens(link.closest("h3"))).not.toContain("md:line-clamp-2");
});

it("very long company: one line with «…» from 768 px, full name in the DOM and in a tooltip", () => {
  const name = "Soluciones Financieras Integrales del Bajío para la Banca de Desarrollo, S.A.P.I. de C.V.";
  const { card } = show(vacancy({ company: { ...vacancyDetail.company, name } }));
  const company = card.querySelector('[data-slot="card-description"]')!;
  expect(company).toHaveTextContent(name);
  expect(company).toHaveAttribute("title", name);
  expect(tokens(company)).toEqual(expect.arrayContaining(["md:truncate", "md:[grid-area:co]"]));
});

it("«place · modality» line: pin icon, one line with «…» for a long place, the date never truncated; hidden on phones", () => {
  const place = "San Nicolás de los Garza, Nuevo León, Zona Metropolitana Extendida Noreste";
  const { card } = show(vacancy({ location_label: place }));
  const meta = card.querySelector<HTMLElement>("[data-public-card-meta]")!;
  expect(tokens(meta)).toEqual(expect.arrayContaining(["max-md:hidden", "md:[grid-area:meta]"]));
  const where = meta.querySelector("[data-public-card-where]")!;
  expect(where).toHaveTextContent(`${place} · Híbrido`);
  expect(where).toHaveAttribute("title", `${place} · Híbrido`);
  expect(tokens(where)).toContain("truncate");
  expect(meta.querySelector(".lucide-map-pin")).not.toBeNull();
  expect(tokens(meta.querySelector("time")!.parentElement)).toEqual(expect.arrayContaining(["shrink-0", "whitespace-nowrap"]));
  // The phone keeps its own S11 line, untouched.
  expect(card.querySelector("[data-public-phone-meta]")).toHaveTextContent(/^San Nicolás .* · Híbrido$/u);
});

it("remote without a place: globe icon and «Remoto · Solo desde …» (country list shortened, full list in the tooltip)", () => {
  const countries = [{ id: "MX", name: "México" }, { id: "CO", name: "Colombia" }, { id: "AR", name: "Argentina" }, { id: "CL", name: "Chile" }];
  const { card } = show(vacancy({ work_mode: "remote", location_label: null, location: null, remote_scope: { kind: "countries", countries } }));
  const where = card.querySelector("[data-public-card-meta] [data-public-card-where]")!;
  expect(where).toHaveTextContent("Remoto · Solo desde México, Colombia y 2 más");
  expect(where).toHaveAttribute("title", "Remoto · Solo desde México, Colombia, Argentina y Chile");
  expect(card.querySelector("[data-public-card-meta] .lucide-globe")).not.toBeNull();
});

it("date: the server HTML shows the absolute UTC date (same bytes for every viewer and clock), the browser then says «Hace 2 h»", async () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  const job = vacancy({ published_at: "2026-10-18T10:00:00Z" });
  const html = renderToString(<ul><PublicVacancyCard job={job} /></ul>);
  expect(html).toContain('dateTime="2026-10-18T10:00:00Z"');
  expect(html).toContain("18 de octubre de 2026");
  expect(html).not.toContain("Hace 2 h");
  const { card } = show(job);
  await act(async () => {});
  const time = card.querySelector("[data-public-card-meta] time")!;
  expect(time).toHaveTextContent("Hace 2 h");
  expect(time.parentElement).toHaveTextContent("Publicada: Hace 2 h");
});

it.each([
  ["no salary", { compensation: null }, "Salario no publicado", null],
  ["a range", {}, "$30,000 – $40,000", "Mensual · Bruto"],
  ["an hourly amount", { compensation: { mode: "fixed", amount: "185.50", min: null, max: null, currency: "MXN", pay_period: "hourly", basis: "net" } }, "$185.50", "Por hora · Neto"],
  ["a very large range in USD", { compensation: { mode: "range", amount: null, min: "1234567.00", max: "98765432.00", currency: "USD", pay_period: "yearly", basis: "gross" } }, "$1,234,567 – $98,765,432", "Anual · Bruto"],
] as const)("salary with %s: right column from 1024 px, under the facts at 768–1023", (_, patch, amount, cadence) => {
  const { card } = show(vacancy(patch as Partial<Vacancy>));
  const slot = card.querySelector<HTMLElement>("[data-public-salary-slot]")!;
  expect(slot).toHaveTextContent(amount);
  expect(tokens(slot)).toEqual(expect.arrayContaining(["md:[grid-area:sal]", "lg:text-right"]));
  if (cadence === null) {
    expect(slot).toHaveClass("text-muted-foreground");
    expect(slot.querySelector("[data-public-salary]")).toBeNull();
    return;
  }
  expect(slot).toHaveTextContent(cadence);
  // Each end of a range stays on one line; the range may break only after the dash.
  const parts = [...slot.querySelectorAll("[data-public-salary] [data-salary-part]")];
  expect(parts.map(part => part.textContent)).toEqual(amount.includes(" – ") ? [amount.split(" – ")[0], `– ${amount.split(" – ")[1]}`] : [amount]);
  for (const part of parts) expect(tokens(part)).toContain("md:whitespace-nowrap");
});

it("legacy salary has no cadence and no «·» separator", () => {
  const { card } = show(listItem(legacyDetail));
  const slot = card.querySelector("[data-public-salary-slot]")!;
  expect(slot).toHaveTextContent("$30,000 – $45,000 MXN");
  expect(slot).not.toHaveTextContent("·");
});

it.each([
  ["no skills", [], 0, [], null],
  ["two skills", ["Go", "SQL"], 2, ["Go", "SQL"], null],
  ["three skills", ["Go", "SQL", "Git"], 3, ["Go", "SQL", "Git"], null],
  ["six of eight skills", ["Go", "SQL", "Git", "HTTP", "Linux", "Docker"], 8, ["Go", "SQL", "Git"], 5],
  ["one of four skills", ["Go"], 4, ["Go"], 3],
] as const)("skills with %s: at most 3 chips, then «+N» naming the rest", (_, preview, total, visible, more) => {
  const { card } = show(vacancy({ skills_preview: [...preview], skills_total: total }));
  const list = card.querySelector<HTMLElement>("[data-public-card-skills]");
  if (visible.length === 0) { expect(list).toBeNull(); expect(screen.queryByRole("list", { name: "Habilidades" })).toBeNull(); return; }
  expect(screen.getByRole("list", { name: "Habilidades" })).toBe(list);
  // One line, always: one grid row of fit-content(10rem) tracks. Chips clip (their tracks start at 0 and grow equally), so
  // short skills stay whole and long ones share the rest with «…»; «+N» does not clip, so it always shows whole.
  expect(tokens(list)).toEqual(expect.arrayContaining(["max-md:hidden", "md:self-start", "md:min-h-11", "grid", "grid-flow-col", "auto-cols-[fit-content(10rem)]", "overflow-hidden"]));
  expect(tokens(list)).not.toContain("flex-wrap");
  const chips = [...list!.querySelectorAll("[data-skill]")];
  expect(chips.map(chip => chip.textContent)).toEqual(visible);
  for (const chip of chips) expect(tokens(chip)).toEqual(expect.arrayContaining(["min-w-0", "overflow-hidden"]));
  const extra = list!.querySelector("[data-skills-more]");
  if (more === null) return expect(extra).toBeNull();
  expect(tokens(extra)).not.toContain("overflow-hidden");
  expect(within(extra as HTMLElement).getByText(`+${more}`)).toHaveAttribute("aria-hidden", "true");
  expect(extra).toHaveTextContent(Number(more) === 1 ? "1 habilidad más" : `${more} habilidades más`);
});

it("a very long skill is cut with «…» inside a bounded chip; its full text stays in the DOM and the tooltip", () => {
  const long = "Conciliación bancaria multimoneda con normativa CNBV y SAT";
  const { card } = show(vacancy({ skills_preview: [long, "SQL"], skills_total: 2 }));
  const chip = card.querySelector("[data-skill]")!;
  expect(chip).toHaveTextContent(long);
  expect(chip).toHaveAttribute("title", long);
  expect(tokens(chip.parentElement)).toContain("auto-cols-[fit-content(10rem)]");
  expect(tokens(chip.firstElementChild)).toContain("truncate");
});

it("«Ver vacante» stays solid on phones and becomes the outlined action from 768 px (only «Buscar» is solid)", () => {
  show(vacancy());
  const view = screen.getByRole("link", { name: "Ver vacante" });
  expect(tokens(view)).toEqual(expect.arrayContaining(["bg-primary", "min-h-11", "md:border-border", "md:bg-card", "md:text-foreground", "md:hover:bg-muted"]));
});

it("a save result line wraps under the actions from 768 px and never widens the action column", () => {
  const { card } = show(vacancy());
  const actions = card.querySelector("[data-public-card-actions]")!;
  for (const token of ["md:[&_[data-pf-action-bar]]:flex-wrap", "md:[&_[data-pf-action-bar]]:gap-y-0", "md:[&_[data-pf-action-bar]>div:not([data-pf-action-bar-actions])]:order-last",
    "md:[&_[data-pf-action-bar]>div:not([data-pf-action-bar-actions])]:basis-full", "md:[&_[data-pf-action-bar]>div:not([data-pf-action-bar-actions])]:[contain:inline-size]",
    "md:[&_[data-pf-action-status-slot]]:-ml-48", "md:self-start"])
    expect(tokens(actions)).toContain(token);
});

it("«Nueva» sits right after the title from 768 px, baseline-aligned; on phones it keeps its S11 place", () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  show(vacancy({ published_at: "2026-10-18T09:00:00Z" }));
  const action = screen.getByText("Nueva").closest('[data-slot="card-action"]')!;
  expect(tokens(action)).toEqual(expect.arrayContaining(["max-md:col-start-2", "md:[grid-area:badge]", "md:self-baseline"]));
  expect(tokens(screen.getByRole("heading", { level: 3 }).closest('[data-slot="card-title"]'))).toEqual(expect.arrayContaining(["md:[grid-area:title]", "md:self-baseline"]));
});

it("legacy vacancy with the fewest fields: no location, no skills, no salary — no empty rows or separators left behind", () => {
  const { card } = show(listItem({ ...legacyDetail, location: null, location_label: null, legacy_salary: null }));
  expect(card.querySelector("[data-public-card-where]")).toHaveTextContent(/^Remoto$/u);
  expect(card.querySelector("[data-public-card-skills]")).toBeNull();
  expect(card.querySelector("[data-public-salary-slot]")).toHaveTextContent(/^Salario no publicado$/u);
});

// L19 (03-A without the violet salary): brand violet (`--primary-text`, `--brand-selected-bg`, tokens only) on the initials
// tile, the place/date icons and the title's hover; the salary stays neutral; «Nueva» reads apart from the neutral skill chips.
it("violet accents from 768 px: initials tile tinted, place and date icons violet, title violet on hover; the salary stays neutral", () => {
  const { card } = show(vacancy({ company: { ...vacancyDetail.company, logo_url: null } }));
  const initials = card.querySelector('[data-company-logo-tile] [data-slot="avatar-fallback"]')!;
  expect(tokens(initials)).toEqual(expect.arrayContaining(["bg-brand-selected", "text-primary-text", "border-transparent"]));
  // The unlayered `.pf-public-accent` colour would override the token; the neutral border and background are gone too.
  expect(tokens(initials)).not.toEqual(expect.arrayContaining(["pf-public-accent"]));
  expect(tokens(initials)).not.toContain("bg-background");
  const meta = card.querySelector("[data-public-card-meta]")!;
  const icons = [...meta.querySelectorAll("svg")];
  expect(icons).toHaveLength(2);
  for (const icon of icons) expect(tokens(icon)).toContain("text-primary-text");
  const link = screen.getByRole("heading", { level: 3 }).querySelector("a")!;
  expect(tokens(link)).toEqual(expect.arrayContaining(["md:hover:text-primary-text", "transition-colors"]));
  // The unlayered `.pf-public-title:hover` rule would win over the utility, so the link no longer carries it.
  expect(tokens(link)).not.toContain("pf-public-title");
  const salary = card.querySelector("[data-public-salary-slot]")!;
  for (const node of [salary, ...salary.querySelectorAll("*")]) expect(tokens(node).some(token => /primary|brand/u.test(token))).toBe(false);
});

it("«Nueva» from 768 px is a violet tint with violet text and a dot, apart from the neutral grey skill chips", () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  const { card } = show(vacancy({ published_at: "2026-10-18T09:00:00Z" }));
  const badge = screen.getByText("Nueva");
  expect(tokens(badge)).toEqual(expect.arrayContaining(["md:bg-brand-selected", "md:text-primary-text", "md:before:size-1.5", "md:before:rounded-full", "md:before:bg-current", "md:before:content-['']"]));
  // Phones keep the S11 badge (secondary), the dot is desktop only.
  expect(tokens(badge)).toContain("bg-secondary");
  expect(tokens(badge)).not.toContain("before:content-['']");
  const chip = card.querySelector("[data-skill]")!;
  expect(tokens(chip)).toEqual(expect.arrayContaining(["bg-secondary", "text-foreground"]));
  expect(tokens(chip).some(token => /primary|brand/u.test(token))).toBe(false);
});

it("«Nueva» is still client-rendered: not in the server HTML", () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  expect(renderToString(<ul><PublicVacancyCard job={vacancy({ published_at: "2026-10-18T09:00:00Z" })} /></ul>)).not.toContain("Nueva");
});

it("a card without skills drops the empty row: from 1024 the buttons sit on the «place · date» line, at 768–1023 salary and buttons share the last row", () => {
  const { card } = show(vacancy({ skills_preview: [], skills_total: 0 }));
  expect(card).toHaveAttribute("data-public-card-no-skills");
  expect(card.className).toContain("md:[grid-template-areas:'head_head'_'sal_act']");
  expect(card.className).toContain("lg:[grid-template-areas:'head_sal'_'head_sal'_'head_act'_'._act']");
  expect(tokens(card)).toContain("lg:grid-rows-[auto_auto_auto_1fr]");
  expect(card.className).not.toContain("'tags_act'");
  // The header lends its title / company / meta rows to the card (subgrid), so the buttons centre on the meta line and a save
  // result line only grows the last row: nothing moves.
  const header = card.querySelector('[data-slot="card-header"]')!;
  // CardHeader's `@container` is layout containment, which would turn the subgrid back into `none`.
  expect(tokens(header)).toEqual(expect.arrayContaining(["lg:[container-type:normal]", "lg:grid-rows-subgrid", "lg:has-data-[slot=card-description]:grid-rows-subgrid"]));
  const actions = card.querySelector("[data-public-card-actions]")!;
  expect(tokens(actions)).toEqual(expect.arrayContaining(["lg:-mt-1", "md:[&_[data-pf-action-status-slot]]:ml-0", "lg:[&_[data-pf-action-status-slot]]:-ml-48"]));
  expect(tokens(actions)).not.toContain("md:[&_[data-pf-action-status-slot]]:-ml-48");
  const salary = card.querySelector("[data-public-salary-slot]")!;
  expect(tokens(salary)).toEqual(expect.arrayContaining(["md:self-start", "md:mt-[1.4375rem]", "lg:mt-0", "lg:mb-3"]));
  expect(tokens(salary)).not.toContain("md:mt-2");
});

it("a card with skills keeps the T6 grid untouched", () => {
  const { card } = show(vacancy());
  expect(card).not.toHaveAttribute("data-public-card-no-skills");
  expect(tokens(card)).not.toContain("lg:grid-rows-[auto_auto_auto_1fr]");
  expect(tokens(card.querySelector('[data-slot="card-header"]'))).not.toContain("lg:grid-rows-subgrid");
  expect(tokens(card.querySelector("[data-public-card-actions]"))).toContain("md:[&_[data-pf-action-status-slot]]:-ml-48");
  expect(tokens(card.querySelector("[data-public-salary-slot]"))).toContain("md:mt-2");
});

it("renders the same server HTML for any viewer: no viewer data in the card, the save island renders its neutral placeholder", () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  const html = renderToString(<ul><PublicVacancyCard job={vacancy()} /></ul>);
  vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
  expect(renderToString(<ul><PublicVacancyCard job={vacancy()} /></ul>)).toBe(html);
  expect(html).not.toMatch(/Editar|Quitar|guardadas/u);
});
