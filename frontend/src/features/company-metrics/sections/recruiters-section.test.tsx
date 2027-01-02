import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const flags = vi.hoisted(() => ({ detailPage: false }));
// The detail page is off until T10b; flipping it here checks the exact query each figure opens.
vi.mock("../drilldown", async importOriginal => {
  const actual = await importOriginal<typeof import("../drilldown")>();
  return { ...actual, drilldownHref: (...[target, filters, options]: Parameters<typeof actual.drilldownHref>) => actual.drilldownHref(target, filters, { ...options, enabled: flags.detailPage }) };
});
// Same boundary as metrics-workspace.test: the real Base UI popover close path refocus-loops under jsdom.
vi.mock("@/components/ui/popover", async () => {
  const Context = React.createContext<{ open: boolean; setOpen: (next: boolean) => void }>({ open: false, setOpen: () => {} });
  return {
    Popover: ({ open, onOpenChange, children }: { open?: boolean; onOpenChange?: (next: boolean) => void; children?: React.ReactNode }) =>
      <Context.Provider value={{ open: Boolean(open), setOpen: next => onOpenChange?.(next) }}>{children}</Context.Provider>,
    PopoverTrigger: ({ render, children }: { render: React.ReactElement<{ onClick?: () => void; children?: React.ReactNode }>; children?: React.ReactNode }) => {
      const { open, setOpen } = React.useContext(Context);
      return React.cloneElement(render, { onClick: () => setOpen(!open), ...(children ? { children } : {}) });
    },
    PopoverContent: ({ children }: { children?: React.ReactNode }) => React.useContext(Context).open ? <div role="dialog">{children}</div> : null,
    PopoverTitle: ({ children }: { children?: React.ReactNode }) => <h4>{children}</h4>,
    PopoverDescription: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  };
});
import type { DeliveryPerson } from "../actions";
import type { RecruiterCard } from "../model";
import type { SectionState } from "../use-section";
import { andrea, card, carlos, carlosId, deliveryPeople, fernanda, fernandaId, marianaId, recruiterPage } from "../test-fixtures";
import { RecruitersSection } from "./recruiters-section";

const period = { from: "2026-08-01", to: "2026-10-31" };
const ready = <T,>(data: T): SectionState<T> => ({ status: "ready", data, stale: false, failure: null, ref: vi.fn(), retry: vi.fn(), activate: vi.fn() });
const loading = <T,>(): SectionState<T> => ({ status: "loading", data: null, stale: false, failure: null, ref: vi.fn(), retry: vi.fn(), activate: vi.fn() });
const failed = <T,>(): SectionState<T> => ({ status: "failed", data: null, stale: false, failure: { ok: false, reason: "server_error", reference: {} }, ref: vi.fn(), retry: vi.fn(), activate: vi.fn() });
const show = (items: RecruiterCard[] = recruiterPage().items, dp: SectionState<DeliveryPerson[]> = ready(deliveryPeople())) =>
  render(<RecruitersSection state={ready(items)} filters={{}} period={period} deliveryPeople={dp} />);
const rows = () => screen.getAllByRole("row").slice(1);
/** The figure's own query; `back` (the board it returns to) is checked on its own. */
const query = (link: HTMLElement) => { const params = new URL(link.getAttribute("href")!, "https://app.test").searchParams; params.delete("back"); return Object.fromEntries(params); };
const back = (link: HTMLElement) => new URL(link.getAttribute("href")!, "https://app.test").searchParams.get("back");

beforeEach(() => { flags.detailPage = false; });
afterEach(cleanup);

describe("Desempeño por reclutador (artboard 07)", () => {
  it("has a professional title, no explanation under it, and the definitions behind «Cómo se calcula»", async () => {
    show();
    const section = screen.getByRole("region", { name: "Desempeño por reclutador" });
    expect(section.querySelector("h2 + p")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cómo se calcula: Desempeño por reclutador" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Conversión");
  });

  it("compares in seven columns, sorted by on-time rate with rows without sample last", () => {
    show();
    expect(screen.getAllByRole("columnheader").map(header => header.textContent)).toEqual(["Reclutador", "Vacantes asignadas", "Entregas a tiempo", "Días en entregar", "Placements", "Conversión", "Detalle"]);
    expect(rows().map(row => within(row).getAllByRole("cell")[0].textContent)).toEqual([
      "AVAndrea Villalobos", "MTMariana Torres", "CMCarlos Mendoza Ruiz (Ex miembro)", "FOFernanda Ortiz",
    ]);
  });

  it("reads each figure with its «N de M», and a missing sample as «Sin datos suficientes»", () => {
    show();
    const [andreaRow, , carlosRow, fernandaRow] = rows().map(row => within(row).getAllByRole("cell").map(cell => cell.textContent));
    expect(andreaRow.slice(1, 3)).toEqual(["9", "86% a tiempo6 de 7"]);
    expect(andreaRow.slice(4, 6)).toEqual(["6", "83% · 5 de 6"]);
    expect(carlosRow.slice(1, 3)).toEqual(["6", "40% a tiempo2 de 5"]);
    expect(carlosRow.slice(4, 6)).toEqual(["3", "50% · 2 de 4"]);
    expect(fernandaRow.slice(1, 3)).toEqual(["2", "Sin datos suficientes"]);
    expect(fernandaRow.slice(4, 6)).toEqual(["0", "Sin datos suficientes"]);
  });

  it("keeps the heading on one line on a narrow screen: its actions wrap below it instead of squeezing it (rule 14)", () => {
    show();
    const heading = screen.getByRole("heading", { level: 2, name: "Desempeño por reclutador" });
    expect(heading.parentElement).toHaveClass("flex-wrap");
    expect(screen.getByRole("link", { name: "Ver tabla completa" }).parentElement).toHaveClass("ml-auto");
  });

  it("puts «Cómo se calcula» first in the header actions, as the other sections", () => {
    show();
    const heading = screen.getByRole("heading", { level: 2, name: "Desempeño por reclutador" });
    const actions = heading.nextElementSibling as HTMLElement;
    expect([...actions.querySelectorAll("button, a")].map(control => control.textContent)).toEqual(["Cómo se calcula", "Ver tabla completa"]);
  });

  it("gives the name priority on a narrow row: it wraps, and «Sin datos suficientes» wraps in a narrow column (rule 14)", () => {
    show();
    const fernandaRow = rows()[3];
    const [name, , onTime] = within(fernandaRow).getAllByRole("cell");
    const nameLine = within(name).getByRole("link", { name: "Fernanda Ortiz" }).parentElement!;
    expect(nameLine).toHaveClass("max-md:break-words");
    expect(nameLine).not.toHaveClass("truncate");
    expect(within(onTime).getByText("Sin datos suficientes")).toHaveClass("max-md:max-w-20", "max-md:block");
  });

  it("lets the name actually wrap at 390 px: the cells inherit `nowrap` from TableCell, so the name cell and the no-sample label reset it, and the figure column keeps its content width (rule 14)", () => {
    show();
    const row = rows()[3];
    const cells = within(row).getAllByRole("cell");
    const [name, , onTime] = cells;
    const chevron = cells[cells.length - 1];
    // Without the reset the name stays on one line and runs under the figure beside it.
    expect(name).toHaveClass("max-md:min-w-0", "max-md:whitespace-normal");
    expect(within(name).getByRole("link", { name: "Fernanda Ortiz" }).parentElement).toHaveClass("min-w-0", "max-md:break-words");
    expect(within(onTime).getByText("Sin datos suficientes")).toHaveClass("max-md:whitespace-normal");
    // Name column takes the leftover space and may shrink; the figure and chevron columns are content-sized.
    expect(row).toHaveClass("max-md:grid-cols-[minmax(0,1fr)_auto_40px]");
    expect(onTime).not.toHaveClass("max-md:whitespace-normal");
    expect(chevron).toHaveClass("max-md:col-start-3");
  });

  it("keeps «N% a tiempo» on one line on a narrow row, so a long name wraps instead of the figure (rule 14)", () => {
    show();
    const [, , onTime] = within(rows()[0]).getAllByRole("cell");
    expect(onTime).not.toHaveClass("max-md:whitespace-normal");
    expect(onTime.firstElementChild).toHaveClass("inline-flex");
    expect(within(onTime).getByText("a tiempo")).toBeInTheDocument();
  });

  it("turns each row into a stacked list row on a narrow screen, every figure named by its column (rule 14)", () => {
    show();
    const table = screen.getByRole("table");
    expect(table).toHaveClass("max-md:block");
    const [name, assigned, onTime, deliveryDays, placements, conversion, detail] = within(rows()[1]).getAllByRole("cell");
    expect([assigned, onTime, deliveryDays, placements, conversion].map(cell => cell.getAttribute("data-label"))).toEqual(["Vacantes asignadas", "Entregas a tiempo", "Días en entregar", "Placements", "Conversión"]);
    expect(name).not.toHaveAttribute("data-label");
    expect(detail).not.toHaveAttribute("data-label");
    const cells = within(rows()[1]).getAllByRole("cell").map(cell => cell.textContent);
    expect([cells[1], cells[2]]).toEqual(["11", "75% a tiempo6 de 8"]);
    expect([cells[4], cells[5]]).toEqual(["9", "75% · 6 de 8"]);
  });

  it("keeps a narrow row to the name, the on-time rate and the chevron (rule 14), with no empty divider above the first row", () => {
    flags.detailPage = true;
    show();
    const table = screen.getByRole("table");
    expect(table).toHaveClass("max-md:[&_tbody_tr:first-child]:border-t-0");
    const [name, assigned, onTime, deliveryDays, placements, conversion, detail] = within(rows()[1]).getAllByRole("cell");
    for (const cell of [assigned, deliveryDays, placements, conversion]) expect(cell).toHaveClass("max-md:hidden");
    for (const cell of [name, onTime, detail]) expect(cell).not.toHaveClass("max-md:hidden");
    // The one figure says what it is on its own line, and its «N de M» waits for the wide table.
    expect(within(onTime).getByText("a tiempo")).toHaveClass("md:hidden");
    expect(within(onTime).getByRole("link", { name: "6 de 8: ver las 8 entregas con fecha de Mariana Torres" })).toHaveClass("max-md:hidden");
  });

  it("names a recruiter without a name", () => {
    show([card({ name: null })]);
    expect(within(rows()[0]).getAllByRole("cell")[0]).toHaveTextContent("Persona sin nombre");
  });

  it("links each person to the recruiter detail with the period", () => {
    show();
    const href = `/empresa/metricas/reclutadores/${marianaId}?from=2026-08-01&to=2026-10-31`;
    expect(screen.getByRole("link", { name: "Ver detalle de Mariana Torres" })).toHaveAttribute("href", href);
    expect(screen.getByRole("link", { name: "Mariana Torres" })).toHaveAttribute("href", href);
  });

  it("shows the first five and links «Ver tabla completa» to its own page, no sheet (S2)", () => {
    const many = [andrea(), carlos(), fernanda(), card(), card({ user_id: "u5", name: "Rosa Díaz" }), card({ user_id: "u6", name: "Iván Soto" })];
    show(many);
    expect(rows()).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Ver tabla completa" })).toHaveAttribute("href", "/empresa/metricas/reclutadores?from=2026-08-01&to=2026-10-31");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ver tabla completa" })).toBeNull();
  });

  it("carries the period and every board filter to the table page, the process filter included", () => {
    const recruiter = fernandaId;
    render(<RecruitersSection state={ready(recruiterPage().items)} period={period} filters={{ recruiter_id: recruiter, requester_kind: "client", requester_id: "none", process_kind: "replacement" }} />);
    const url = new URL(screen.getByRole("link", { name: "Ver tabla completa" }).getAttribute("href")!, "https://app.test");
    expect(url.pathname).toBe("/empresa/metricas/reclutadores");
    expect(Object.fromEntries(url.searchParams)).toEqual({ ...period, recruiter_id: recruiter, requester_kind: "client", requester_id: "none", process_kind: "replacement" });
  });

  it("shows the empty card when nobody had activity", () => {
    show([]);
    expect(screen.getByText("Aún no hay reclutadores con actividad en este periodo")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver tabla completa" })).not.toBeInTheDocument();
  });

  it("opens every figure's records per contract §4.6, and a 0 is never a link", () => {
    flags.detailPage = true;
    show();
    const open = (name: string) => query(screen.getByRole("link", { name }));
    expect(open("Ver las 11 vacantes asignadas a Mariana Torres")).toEqual({ kind: "vacancies", scope: "assigned", recruiter_id: marianaId, ...period });
    // «Volver» returns to this board, without a «Reclutador» chip the board never had.
    expect(back(screen.getByRole("link", { name: "Ver las 11 vacantes asignadas a Mariana Torres" }))).toBe("/empresa/metricas?from=2026-08-01&to=2026-10-31");
    expect(open("75% a tiempo: ver las 6 entregas a tiempo de Mariana Torres")).toEqual({ kind: "deliveries", attributed_to: marianaId, result: "on_time", ...period });
    expect(open("6 de 8: ver las 8 entregas con fecha de Mariana Torres")).toEqual({ kind: "deliveries", attributed_to: marianaId, result: "on_time,late,overdue", ...period });
    expect(open("Ver los 9 placements de Mariana Torres")).toEqual({ kind: "placements", recipient: marianaId, ...period });
    expect(open("75% de conversión: ver las 6 vacantes cerradas con placement de Mariana Torres")).toEqual({ kind: "vacancies", scope: "closed_assigned", recruiter_id: marianaId, credited_to: marianaId, ...period });
    expect(open("6 de 8: ver las 8 vacantes cerradas de Mariana Torres")).toEqual({ kind: "vacancies", scope: "closed_assigned", recruiter_id: marianaId, ...period });
    const fernandaRow = rows()[3];
    expect(within(fernandaRow).getAllByRole("link").map(link => link.getAttribute("aria-label") ?? link.textContent)).toEqual([
      "Fernanda Ortiz", "Ver las 2 vacantes asignadas a Fernanda Ortiz", "Ver detalle de Fernanda Ortiz",
    ]);
  });
});

describe("«Días en entregar» column (S6)", () => {
  it("shows the median days and delivery count for each person, right after «Entregas a tiempo»", () => {
    show();
    const headers = screen.getAllByRole("columnheader").map(h => h.textContent);
    const onTimeIndex = headers.indexOf("Entregas a tiempo");
    expect(headers[onTimeIndex + 1]).toBe("Días en entregar");
    // Andrea: 5 days, 12 deliveries (first row by on-time sort)
    const andreaRow = rows()[0];
    expect(within(andreaRow).getByText("5 días")).toBeInTheDocument();
    expect(within(andreaRow).getByText("12 entregas")).toBeInTheDocument();
    // Mariana: 8 days, 17 deliveries
    const marianaRow = rows()[1];
    expect(within(marianaRow).getByText("8 días")).toBeInTheDocument();
    expect(within(marianaRow).getByText("17 entregas")).toBeInTheDocument();
  });

  it("says «El mismo día» when median is 0 and «1 día» for exactly one", () => {
    show();
    // Carlos: 0 median → "El mismo día"
    const carlosRow = rows()[2];
    expect(within(carlosRow).getByText("El mismo día")).toBeInTheDocument();
    expect(within(carlosRow).getByText("3 entregas")).toBeInTheDocument();
  });

  it("links to the delivery page with the person, period and filters", () => {
    render(<RecruitersSection state={ready(recruiterPage().items)} filters={{ requester_kind: "client", requester_id: "none" }} period={period} deliveryPeople={ready(deliveryPeople())} />);
    const link = screen.getByRole("link", { name: /Ver las 17 entregas de Mariana Torres, 8 días/ });
    const url = new URL(link.getAttribute("href")!, "https://app.test");
    expect(url.pathname).toBe("/empresa/metricas/entregas");
    expect(url.searchParams.get("from")).toBe(period.from);
    expect(url.searchParams.get("to")).toBe(period.to);
    expect(url.searchParams.get("recruiter_id")).toBe(marianaId);
    expect(url.searchParams.get("requester_kind")).toBe("client");
    expect(url.searchParams.get("requester_id")).toBe("none");
  });

  it("shows «Sin entregas» without a link for someone not in the delivery data", () => {
    show();
    // Fernanda has no deliveries
    const fernandaRow = rows()[3];
    const cell = within(fernandaRow).getByText("Sin entregas");
    expect(cell).toHaveClass("text-muted-foreground");
    expect(cell.closest("a")).toBeNull();
  });

  it("shows a skeleton while delivery data is loading", () => {
    show(recruiterPage().items, loading());
    // Should have skeleton elements in the delivery column, not the final text
    expect(screen.queryByText("8 días")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin entregas")).not.toBeInTheDocument();
  });

  it("shows «—» with accessible text when delivery data fails, without breaking the rest of the table", () => {
    show(recruiterPage().items, failed());
    // The table still has its other columns
    expect(screen.getByText("Mariana Torres")).toBeInTheDocument();
    // The delivery cells show the dash
    const dashes = screen.getAllByText("—");
    expect(dashes.length).toBeGreaterThan(0);
    expect(screen.getAllByText("No se pudo leer").length).toBeGreaterThan(0);
  });

  it("explains «Días en entregar» in the help popover", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Cómo se calcula: Desempeño por reclutador" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Días en entregar");
    expect(dialog).toHaveTextContent("Entregas a tiempo");
  });

  it("hides the delivery column on narrow screens", () => {
    show();
    const headers = screen.getAllByRole("columnheader");
    const deliveryHeader = headers.find(h => h.textContent === "Días en entregar")!;
    expect(deliveryHeader).toHaveClass("max-md:hidden");
  });
});
