import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { JobsNavigationIsland } from "./JobsNavigationIsland";
// Keep real selection semantics; jsdom cannot position anchored portals reliably.
vi.mock("@/components/ui/combobox", async importOriginal => ({
  ...await importOriginal<typeof import("@/components/ui/combobox")>(),
  ComboboxContent: ({ children }: { children: React.ReactNode }) => <div data-slot="combobox-content">{children}</div>,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("../../geo/use-geo-catalog", () => ({
  useGeoCatalog: () => ({ countries: { status: "success", data: { items: [{ id: "MX", name: "México" }, { id: "US", name: "Estados Unidos" }] } }, states: { status: "success", data: { items: [{ id: "09", name: "Ciudad de México" }, { id: "14", name: "Jalisco" }] } } }),
  useGeoResource: (key: string) => ({ status: "success", data: key.includes("/09/") ? mx : jal }),
}));
const mx = { items: [{ id: "09002", name: "Azcapotzalco" }] };
const jal = { items: [{ id: "14039", name: "Guadalajara" }] };
const live = { scroll: false };
afterEach(() => { cleanup(); push.mockReset(); });
/** The phone sheet's «Ubicación» tab holds the same fields as the desktop panel (draft, applied by «Ver vacantes»). */
async function openLocation() {
  // The sticky strip's trigger (S11 adds a phone-only twin in the chips row; jsdom applies no CSS).
  fireEvent.click(within(document.querySelector<HTMLElement>("[data-jobs-search-strip]")!).getByRole("button", { name: /^Filtros/ }));
  return within(await screen.findByRole("dialog", { name: "Filtros" }));
}
it("disables municipality until states are selected and provides a single country control", async () => {
  render(<JobsNavigationIsland routeKey="/vacantes" query={{}}><p>Results</p></JobsNavigationIsland>);
  const sheet = await openLocation();
  expect(sheet.getByLabelText("Municipio").hasAttribute("disabled")).toBe(true);
  expect(sheet.getByText("Elige uno o más estados primero.")).toBeTruthy();
  expect(sheet.getAllByRole("combobox", { name: "Postulo desde" })).toHaveLength(1);
  // Modality is the segmented control of the bar, never a field of the Ubicación group.
  expect(sheet.queryByLabelText("Modalidad")).toBeNull();
});
it("uses names in removable chips and removes a state's municipalities, dropping cursor", async () => {
  render(<JobsNavigationIsland routeKey="/vacantes?state=09&state=14&municipality=09002&municipality=14039&cursor=old" query={{ state: ["09", "14"], municipality: ["09002", "14039"], applicant_country: "MX" }}><p>Results</p></JobsNavigationIsland>);
  expect(await screen.findByRole("button", { name: "Quitar filtro Ubicación: Azcapotzalco" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Quitar filtro Postulo desde: México" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Quitar filtro Ubicación: Ciudad de México" }));
  expect(push).toHaveBeenCalledWith("/vacantes?state=14&municipality=14039", live);
});
it("loads municipality options only for selected states and applies the draft with «Ver vacantes»", async () => {
  render(<JobsNavigationIsland routeKey="/vacantes?state=09" query={{ state: ["09"] }}><p>Results</p></JobsNavigationIsland>);
  const sheet = await openLocation();
  fireEvent.click(sheet.getByLabelText("Municipio"));
  await waitFor(() => expect(sheet.getByRole("option", { name: "Azcapotzalco" })).toBeTruthy());
  expect(sheet.queryByRole("option", { name: "Guadalajara" })).toBeNull();
  fireEvent.click(sheet.getByRole("option", { name: "Jalisco" }));
  expect(await sheet.findByRole("option", { name: "Guadalajara" })).toBeTruthy();
  fireEvent.click(sheet.getByRole("option", { name: "Azcapotzalco" }));
  fireEvent.click(sheet.getByRole("option", { name: "Guadalajara" }));
  fireEvent.click(sheet.getByRole("option", { name: "Ciudad de México" }));
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
  expect(push).toHaveBeenLastCalledWith("/vacantes?state=14&municipality=14039", live);
});
it("keeps one applicant country", async () => {
  render(<JobsNavigationIsland routeKey="/vacantes?cursor=old" query={{}}><p>Results</p></JobsNavigationIsland>);
  const sheet = await openLocation();
  fireEvent.click(sheet.getByRole("option", { name: "México" }));
  fireEvent.click(sheet.getByRole("option", { name: "Estados Unidos" }));
  fireEvent.click(sheet.getByRole("button", { name: "Ver vacantes" }));
  expect(push).toHaveBeenCalledWith("/vacantes?applicant_country=US", live);
});
it("lists the states and the chosen states' municipalities in the header's location field and applies live", () => {
  render(<JobsNavigationIsland routeKey="/vacantes?state=09" query={{ state: ["09"] }}><p>Results</p></JobsNavigationIsland>);
  const field = screen.getByLabelText("Estado o municipio");
  expect(field.textContent).toContain("Ciudad de México");
  fireEvent.click(field);
  const list = screen.getAllByRole("listbox").at(-1)!;
  expect(within(list).getAllByRole("option").map(option => option.textContent)).toEqual(["Ciudad de México", "Jalisco", "Azcapotzalco, Ciudad de México"]);
  fireEvent.click(within(list).getByRole("option", { name: "Azcapotzalco, Ciudad de México" }));
  expect(push).toHaveBeenCalledWith("/vacantes?state=09&municipality=09002", live);
});
