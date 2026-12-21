import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { legacyDetail, listItem, vacancyDetail } from "../api/public-fixtures";
import { PublicVacancyCard } from "./PublicVacancyCard";
import { PublicJobDetailView } from "./PublicJobDetailView";

vi.mock("@/components/ui/tooltip", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui/tooltip")>();
  return { ...actual, TooltipContent: ({ children }: { children: React.ReactNode }) => <span role="tooltip">{children}</span> };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const job = {
  ...vacancyDetail,
  company: { ...vacancyDetail.company, logo_url: "https://example.test/logo.png" },
  excerpt: "Construye servicios con Go", excerpt_truncated: true,
  skills_preview: ["Go", "SQL", "Redis", "AWS", "Docker", "Linux"], skills_total: 8,
  skills: ["Go", "SQL", "Redis", "AWS", "Docker", "Linux", "Git", "HTTP"],
  benefits_preview: { predefined: ["health_insurance", "training_budget"] as const, custom: ["Café"] }, benefits_total: 5,
  applicants: "under_10" as const, screening_questions: 0,
};
// Keep the mutable wire arrays expected by the schema-inferred model.
const detail = { ...job, benefits_preview: { ...job.benefits_preview, predefined: [...job.benefits_preview.predefined] } };

it.each(["card", "detail"])("loads a private-referrer lazy logo with a colored initials fallback in the %s", (view) => {
  const images: HTMLImageElement[] = [];
  vi.stubGlobal("Image", class { constructor() { const image = document.createElement("img"); images.push(image); return image; } });
  const { container, unmount } = render(view === "card" ? <PublicVacancyCard job={listItem(detail)} /> : <PublicJobDetailView job={detail} />);
  expect(images).toHaveLength(1);
  expect(images[0].referrerPolicy).toBe("no-referrer");
  act(() => { fireEvent.load(images[0]); });
  const image = container.querySelector('[data-slot="avatar"] img')!;
  expect(image).toHaveAttribute("src", detail.company.logo_url);
  expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
  expect(image).toHaveAttribute("loading", "lazy");
  expect(image).toHaveAttribute("alt", "");
  // The shared square tile (L11): the whole logo on a light plate, also in dark mode.
  expect(image.closest("[data-company-logo-tile]")).toHaveAttribute("data-size", view === "card" ? "list" : "detail");
  expect(image).toHaveClass("object-contain", "bg-white");
  unmount();
  const failed = render(view === "card" ? <PublicVacancyCard job={listItem(detail)} /> : <PublicJobDetailView job={detail} />);
  act(() => { fireEvent.error(images[1]); });
  const fallback = failed.container.querySelector('[data-slot="avatar-fallback"]')!;
  expect(fallback).toHaveTextContent("Ac");
  // The board card's initials take the violet tint (L19, 03-A); the detail keeps the quiet tile.
  if (view === "card") expect(fallback).toHaveClass("bg-brand-selected", "text-primary-text");
  else expect(fallback).toHaveClass("bg-background", "text-primary");
  expect(failed.container.querySelector('[data-slot="avatar"] img')).toBeNull();
});

// T6 (L14): the compact card leaves the description and the benefits to the detail; wire text stays inert text.
it("keeps the wire excerpt and the benefits off the card and renders wire skills as escaped text", () => {
  const { container } = render(<PublicVacancyCard job={{ ...listItem(detail), excerpt: "<b>Go</b>", skills_preview: ["<i>Go</i>"], skills_total: 1 }} />);
  expect(container).not.toHaveTextContent(/<b>Go<\/b>|Seguro de gastos médicos|Café|beneficios más/);
  expect(screen.getByText("<i>Go</i>")).toBeVisible();
  expect(container.querySelector("b, i")).toBeNull();
});

it("shows the first three entered skills and «+N» for the rest of the total (the detail lists them all)", () => {
  render(<PublicVacancyCard job={listItem(detail)} />);
  const skills = screen.getByRole("list", { name: "Habilidades" });
  for (const skill of ["Go", "SQL", "Redis"]) expect(within(skills).getByText(skill)).toBeVisible();
  for (const skill of ["AWS", "Docker", "Linux", "Git"]) expect(within(skills).queryByText(skill)).toBeNull();
  expect(within(skills).getByText("+5")).toBeVisible();
  expect(skills).toHaveTextContent("5 habilidades más");
});

it("omits empty lower sections and all absent legacy screening/applicant metadata", () => {
  const { container } = render(<PublicVacancyCard job={{ ...listItem(legacyDetail), excerpt: null, excerpt_truncated: false }} />);
  expect(container).not.toHaveTextContent(/Habilidades|Beneficios|postulantes|Postulación rápida|preguntas? de filtro/);
  expect(container.querySelector('[data-slot="separator"]')).toBeNull();
});

it.each([
  ["under_10", "Menos de 10 postulantes"], ["10_plus", "Más de 10 postulantes"],
  ["25_plus", "Más de 25 postulantes"], ["50_plus", "Más de 50 postulantes"],
] as const)("shows the %s range copy near the detail CTA, never on the compact card (T6)", (applicants, copy) => {
  const { container, unmount } = render(<PublicVacancyCard job={{ ...listItem(detail), applicants }} />);
  expect(container).not.toHaveTextContent(copy);
  unmount();
  render(<PublicJobDetailView job={{ ...detail, applicants }} />);
  const cta = screen.getByRole("link", { name: "Postularme" }).closest('[data-slot="card"]')!;
  expect(within(cta as HTMLElement).getByText(copy)).toBeVisible();
});

it.each([[0, "Postulación rápida"], [1, "1 pregunta de filtro"], [3, "3 preguntas de filtro"]] as const)("shows only the real screening copy for %i questions beside the detail CTA, never on the compact card (T6)", (screening_questions, copy) => {
  const { container, unmount } = render(<PublicVacancyCard job={{ ...listItem(detail), screening_questions }} />);
  expect(container).not.toHaveTextContent(copy);
  unmount();
  render(<PublicJobDetailView job={{ ...detail, screening_questions }} />);
  const cta = screen.getByRole("link", { name: "Postularme" }).closest('[data-slot="card"]')!;
  expect(within(cta as HTMLElement).getByText(copy)).toBeVisible();
});

it("uses a full skills section in entered order on detail, not just its preview, and omits empty skills", () => {
  const { rerender } = render(<PublicJobDetailView job={detail} />);
  const heading = screen.getByRole("heading", { name: "Habilidades" });
  const card = heading.closest("section")!;
  expect(card).toHaveAttribute("id", "habilidades");
  expect([...card.querySelectorAll('[data-slot="badge"]')].map(node => node.textContent)).toEqual(detail.skills);
  rerender(<PublicJobDetailView job={legacyDetail} />);
  expect(screen.queryByRole("heading", { name: "Habilidades" })).toBeNull();
  expect(screen.queryByText(/postulantes|Postulación rápida|preguntas? de filtro/)).toBeNull();
});
