// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SizeOverrideContext } from "../map/use-container-size";
import { withColumnInterview } from "../testing";
import { VacancyMap } from "./vacancy-map";

const { map, board } = vi.hoisted(() => ({ map: vi.fn(), board: vi.fn() }));
vi.mock("../actions", () => ({ loadAsTemplateAction: map }));
vi.mock("@/features/pipeline-movement/actions", () => ({ loadBoardAction: board }));

const show = async (width = 1200) => { render(<SizeOverrideContext.Provider value={{ width, height: 620 }}><VacancyMap vacancyId="v" /></SizeOverrideContext.Provider>); await act(async () => {}); };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
beforeEach(() => {
  map.mockReset().mockResolvedValue({ ok: true, data: { definition: withColumnInterview } });
  board.mockReset().mockResolvedValue({ ok: true, data: { stages: [0, 2, 1, 0, 0].map(count => ({ count })) } });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("draws the vacancy with how many people are in each column, and nothing to change", async () => {
  await show();
  expect(screen.getByRole("heading", { name: "Así avanza esta vacante" })).toBeInTheDocument();
  expect(screen.getByText("2").textContent).toBe("2 personas ahora");
  expect(screen.getByText("1").textContent).toBe("1 persona ahora");
  expect(screen.queryByText("0")).toBeNull();
  expect(screen.getByRole("button", { name: "Editar en esta vacante" })).toHaveAttribute("href", "/empresa/vacantes/v/configuracion/automatizaciones");
  expect(screen.queryByRole("button", { name: /Agregar|Guardar/ })).toBeNull();
});
it("tells what is touched, closes with Escape, and leaves the focus where it was", async () => {
  await show();
  fireEvent.click(button(/^Entrevista .*en Screening$/));
  const panel = screen.getByRole("complementary", { name: "Lo que estás viendo" });
  expect(within(panel).getByRole("heading", { name: "Entrevista en «Screening»" })).toBeInTheDocument();
  expect(within(panel).getByText("El reclutador")).toBeInTheDocument();
  expect(within(panel).queryByRole("button", { name: /Quitar/ })).toBeNull();
  fireEvent.keyDown(window, { key: "Escape" });
  await act(async () => { await new Promise(done => requestAnimationFrame(done)); });
  expect(screen.queryByRole("heading", { name: "Entrevista en «Screening»" })).toBeNull();
  expect(button(/^Entrevista .*en Screening$/)).toHaveFocus();
});
it("is the same map when nobody knows how many there are, and offers to try again without it", async () => {
  board.mockRejectedValue(new Error("offline"));
  await show();
  expect(button("Screening")).toBeInTheDocument();
  cleanup();
  map.mockResolvedValue({ ok: false, code: "uncertain", reference: {} });
  await show();
  map.mockResolvedValue({ ok: true, data: { definition: withColumnInterview } });
  fireEvent.click(button("Reintentar"));
  await act(async () => {});
  expect(button("Screening")).toBeInTheDocument();
});
it("goes down on a phone", async () => {
  await show(360);
  expect(screen.getByRole("list", { name: "El camino de un candidato" })).toHaveTextContent("2 personas ahora");
});
