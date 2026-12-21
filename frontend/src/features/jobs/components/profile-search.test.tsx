import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { JobsNavigationIsland } from "./JobsNavigationIsland";
vi.mock("@/components/ui/combobox", async importOriginal => ({ ...await importOriginal<typeof import("@/components/ui/combobox")>(), ComboboxContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("../../geo/use-geo-catalog", () => ({ useGeoCatalog: () => ({ countries: { status: "success", data: { items: [] } }, states: { status: "success", data: { items: [] } } }) }));
vi.mock("../../languages/use-language-catalog", () => ({ useLanguageCatalog: () => ({ status: "success", data: { items: [{ code: "en", name: "Inglés" }, { code: "nah", name: "Náhuatl" }] }, retry: vi.fn() }) }));
afterEach(() => { cleanup(); push.mockReset(); });
const live = { scroll: false };
/** The phone sheet's «Tu perfil» tab: the same fields as the desktop panel, applied by «Ver vacantes». */
async function openProfile(trigger: string | RegExp = /^Filtros/) {
  // The sticky strip's trigger (S11 adds a phone-only twin in the chips row; jsdom applies no CSS).
  fireEvent.click(within(document.querySelector<HTMLElement>("[data-jobs-search-strip]")!).getByRole("button", { name: trigger }));
  const sheet = within(await screen.findByRole("dialog", { name: "Filtros" }));
  fireEvent.click(sheet.getByRole("tab", { name: /Tu perfil/ }));
  await sheet.findByLabelText("Tus años de experiencia");
  return sheet;
}
it("renders searchable OR selections, seniority chips, candidate help and commits decimal years", async () => {
  render(<JobsNavigationIsland routeKey="/vacantes?cursor=old" query={{}}><p>Results</p></JobsNavigationIsland>);
  const sheet = await openProfile();
  expect(sheet.getByLabelText("Idiomas")).toBeTruthy();
  expect(sheet.getByLabelText("Buscar idiomas")).toBeTruthy();
  expect(sheet.getByText("Vacantes que piden alguno de estos idiomas.")).toBeTruthy();
  fireEvent.click(sheet.getByRole("option", { name: "Inglés" }));
  fireEvent.click(sheet.getByRole("option", { name: "Náhuatl" }));
  const seniority = within(sheet.getByRole("group", { name: "Seniority" }));
  fireEvent.click(seniority.getByRole("button", { name: "Junior" }));
  fireEvent.click(seniority.getByRole("button", { name: "Semi-senior" }));
  expect(seniority.getByRole("button", { name: "Junior" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.change(sheet.getByLabelText("Tus años de experiencia"), { target: { value: "1.5" } });
  fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
  const params = new URLSearchParams(push.mock.calls[0][0].split("?")[1]);
  expect(params.getAll("language")).toEqual(["en", "nah"]);
  expect(params.getAll("seniority")).toEqual(["junior", "semi_senior"]);
  expect(params.get("years_of_experience")).toBe("1.5");
  expect(params.has("cursor")).toBe(false);
  expect(push.mock.calls[0][1]).toEqual(live);
});
it("blocks invalid years inline and focuses the field without sending a request", async () => {
  render(<JobsNavigationIsland routeKey="/vacantes" query={{}}><p>Results</p></JobsNavigationIsland>);
  const sheet = await openProfile();
  const field = sheet.getByLabelText("Tus años de experiencia");
  fireEvent.change(field, { target: { value: "60.1" } });
  fireEvent.click(sheet.getByRole("tab", { name: /Ubicación/ }));
  fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
  // The sheet returns to the tab holding the invalid value and focuses it.
  const again = await sheet.findByLabelText("Tus años de experiencia");
  expect(again.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(again);
  expect(sheet.getByText("Escribe de 0 a 60 años, con hasta un decimal y sin signos ni ceros iniciales.")).toBeTruthy();
  expect(push).not.toHaveBeenCalled();
});
it("shows named profile chips, removes one selection and clears all with «Limpiar todo»", () => {
  const routeKey = "/vacantes?language=en&language=nah&seniority=junior&years_of_experience=2&education_level=bachelor&cursor=old";
  render(<JobsNavigationIsland routeKey={routeKey} query={{ language: ["en", "nah"], seniority: ["junior"], years_of_experience: "2", education_level: "bachelor" }}><p>Results</p></JobsNavigationIsland>);
  // Short chip names keep the value visible instead of truncating it («Tu nivel de estudios: Licenciatur…»).
  expect(screen.getByRole("button", { name: "Quitar filtro Estudios: Licenciatura o Ingeniería" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Quitar filtro Experiencia: 2 años" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Quitar filtro Seniority: Junior" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Quitar filtro Idiomas: Inglés" }));
  const params = new URLSearchParams(push.mock.calls[0][0].split("?")[1]);
  expect(params.getAll("language")).toEqual(["nah"]);
  expect(params.has("cursor")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Limpiar todo" }));
  expect(push).toHaveBeenLastCalledWith("/vacantes", live);
});
it("shares the four controls and the group count with the mobile sheet", async () => {
  render(<JobsNavigationIsland routeKey="/vacantes?language=nah&seniority=director&years_of_experience=60&education_level=phd" query={{ language: ["nah"], seniority: ["director"], years_of_experience: "60", education_level: "phd" }}><p>Results</p></JobsNavigationIsland>);
  expect(screen.getByRole("button", { name: "Tu perfil, 4 activos" })).toBeTruthy();
  const sheet = await openProfile("Filtros (4)");
  expect(sheet.getByRole("tab", { name: /Tu perfil/ }).textContent).toContain("4");
  expect(sheet.getByLabelText("Idiomas")).toBeTruthy();
  expect(sheet.getByRole("group", { name: "Seniority" })).toBeTruthy();
  expect(sheet.getByLabelText("Tu nivel de estudios").textContent).toContain("Doctorado");
  expect(sheet.getByText(/^4 aplicados/u)).toBeTruthy();
  fireEvent.change(sheet.getByLabelText("Tus años de experiencia"), { target: { value: "59.9" } });
  fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
  const params = new URLSearchParams(push.mock.calls[0][0].split("?")[1]);
  expect(params.get("years_of_experience")).toBe("59.9");
  expect(params.get("education_level")).toBe("phd");
});
