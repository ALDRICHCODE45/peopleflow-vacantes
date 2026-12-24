import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { GiftIcon } from "lucide-react";
import { isValidElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vacancyDetail } from "../api/public-fixtures";
import { BenefitsList } from "./benefits-list";
import { PublicJobDetailView } from "./PublicJobDetailView";
import { publicPhoneFacts } from "./public-job-facts";
import { SectionTab, SectionTabs } from "./section-tabs";
import { VacancyReadingHeader } from "./vacancy-reading-header";

/** odd/tasks/vacancy-phone.md S3: the vacancy below `lg`, design/vacancy-phone/01. */
let compact = true;
let observed: ((entries: { isIntersecting: boolean }[]) => void) | null = null;

beforeEach(() => {
  compact = true;
  observed = null;
  vi.stubGlobal("matchMedia", () => ({ matches: compact, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { observed = callback; }
    observe() {}
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const place = (element: Element, top: number) => { element.getBoundingClientRect = () => ({ top, bottom: top + 48, left: 0, right: 0, width: 0, height: 48, x: 0, y: top, toJSON: () => ({}) }); };

describe("section tabs", () => {
  function setup() {
    render(<><SectionTabs><SectionTab id="uno" label="Uno" /><SectionTab id="dos" label="Dos" /></SectionTabs><section id="uno" /><section id="dos" /></>);
    place(screen.getByRole("navigation"), 56);
    place(document.getElementById("uno")!, 104);
    place(document.getElementById("dos")!, 900);
  }
  const scroll = async () => { await act(async () => { fireEvent.scroll(window); await new Promise(resolve => requestAnimationFrame(() => resolve(null))); }); };

  it("marks the section under the tabs while the page scrolls", async () => {
    setup();
    await scroll();
    expect(screen.getByRole("link", { name: "Uno" })).toHaveAttribute("aria-current", "true");
    place(document.getElementById("uno")!, -700);
    place(document.getElementById("dos")!, 104);
    await scroll();
    expect(screen.getByRole("link", { name: "Dos" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Uno" })).not.toHaveAttribute("aria-current");
  });

  it("marks nothing on desktop, where the tabs do not follow the page", async () => {
    compact = false;
    setup();
    await scroll();
    expect(document.querySelector("[aria-current]")).toBeNull();
  });
});

describe("vacancy title and share in the board header", () => {
  const slots = '<span data-pf-board-title=""></span><div data-pf-board-share=""></div>';
  function setup() {
    const header = document.createElement("header");
    header.innerHTML = slots;
    document.body.append(header);
    render(<article><h1>Gerente</h1><VacancyReadingHeader title="Gerente" company="Acme" /></article>);
    return header;
  }

  it("shows the title only once the h1 has scrolled away, and never announces it twice", () => {
    const header = setup();
    const title = header.querySelector("[data-shown]")!;
    expect(title).toHaveTextContent("Gerente");
    expect(title).toHaveAttribute("data-shown", "false");
    act(() => observed!([{ isIntersecting: false }]));
    expect(title).toHaveAttribute("data-shown", "true");
    act(() => observed!([{ isIntersecting: true }]));
    expect(title).toHaveAttribute("data-shown", "false");
    expect(within(header).getByRole("button", { name: "Compartir vacante" })).toHaveClass("size-11");
  });

  it("adds nothing to the desktop header", () => {
    compact = false;
    expect(setup().innerHTML).toBe(slots);
  });
});

describe("benefits", () => {
  const benefits = (count: number) => Array.from({ length: count }, (_, index) => ({ label: `Beneficio ${index + 1}`, Icon: GiftIcon }));

  it("folds a long list on a phone and opens it on request", () => {
    render(<BenefitsList benefits={benefits(11)} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(11);
    expect(items.map(item => item.classList.contains("max-lg:hidden"))).toEqual([...Array(5).fill(false), ...Array(6).fill(true)]);
    const more = screen.getByRole("button", { name: "Ver los 11 beneficios" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(screen.getAllByRole("listitem").some(item => item.classList.contains("max-lg:hidden"))).toBe(false);
    expect(screen.getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
  });

  it("shows a short list whole: never a button for one or two more", () => {
    render(<BenefitsList benefits={benefits(7)} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("listitem").some(item => item.classList.contains("max-lg:hidden"))).toBe(false);
  });

  // The page renders on the server, which cannot hand a component to the interactive half: it answered 500.
  it("hands the interactive half rendered icons, never components", () => {
    const handed = BenefitsList({ benefits: benefits(2) }).props.benefits;
    expect(handed).toHaveLength(2);
    for (const benefit of handed) {
      expect(isValidElement(benefit.icon)).toBe(true);
      expect(Object.values(benefit).some(value => typeof value === "function")).toBe(false);
    }
  });
});

describe("phone facts", () => {
  const facts = (job: Parameters<typeof publicPhoneFacts>[0]) => publicPhoneFacts(job).map(fact => fact.value);

  it("joins what is read together and leaves out what is missing", () => {
    if (vacancyDetail.source !== "vacancy") throw new Error("fixture");
    const job = { ...vacancyDetail, location_label: "Monterrey, Nuevo León", work_mode: "hybrid", remote_scope: null, work_schedule: "full_time", contract_type: "indefinite", seniority: "senior", professional_area: "logistics_transport" } as unknown as typeof vacancyDetail;
    expect(facts(job)).toEqual(["Monterrey, Nuevo León", "Híbrido", "Tiempo completo, contrato indefinido", "Senior, logística y transporte"]);
    expect(facts({ ...job, location_label: null, seniority: null, contract_type: "professional_services" } as unknown as typeof job)).toEqual(["Híbrido", "Tiempo completo, servicios profesionales", "Logística y transporte"]);
    expect(facts({ ...job, work_mode: "remote", remote_scope: { kind: "anywhere" } } as unknown as typeof job)[1]).toBe("Remoto, desde cualquier lugar");
  });
});

it("reads without cards below lg and keeps them on desktop", () => {
  render(<PublicJobDetailView job={vacancyDetail} />);
  const nav = screen.getByRole("navigation", { name: "Secciones de la vacante" });
  expect(nav.closest('[data-slot="card-header"]')).toHaveClass("max-lg:sticky", "max-lg:top-14");
  for (const card of document.querySelectorAll('[data-slot="public-job-detail"] [data-slot="card"]')) {
    expect(/max-lg:(contents|hidden|bg-transparent)/u.test(card.className), card.className).toBe(true);
  }
});
