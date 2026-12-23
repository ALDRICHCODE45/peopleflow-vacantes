/**
 * Navigation between the public list and a vacancy's detail. The list itself is covered by
 * vacantes.spec.ts and the detail by vacante-detalle.spec.ts; this file only covers going from
 * one to the other and the browser's Back and Forward.
 */
import { expect, test, type Page } from "@playwright/test";

const FIXTURE_ORIGIN = process.env.PLAYWRIGHT_FIXTURE_ORIGIN ?? "http://127.0.0.1:4010";
const TITLE = "Ingeniera Frontend";
const DETAIL_URL = /\/vacantes\/[a-f0-9-]+$/;
// The first visit to a detail compiles its route on a dev server.
const COMPILE = { timeout: 60_000 };

const vacancies = (page: Page) => page.getByRole("list", { name: "Listado de vacantes" });
const searchField = (page: Page) => page.getByLabel("Buscar vacantes");

async function openFirstVacancy(page: Page) {
  await vacancies(page).getByRole("link", { name: TITLE }).first().click();
  await expect(page).toHaveURL(DETAIL_URL, COMPILE);
  await expect(page.getByRole("article").getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
}

test.beforeEach(async ({ request }) => {
  test.setTimeout(120_000);
  await request.get(`${FIXTURE_ORIGIN}/__reset`);
});

test("the list opens a vacancy, and its breadcrumb goes back to the list", async ({ page }) => {
  await page.goto("/vacantes");
  await openFirstVacancy(page);
  await page.getByRole("navigation", { name: "Ruta de navegación" }).getByRole("link", { name: "Vacantes", exact: true }).click();
  await expect(page).toHaveURL(/\/vacantes$/);
  await expect(vacancies(page)).toContainText(TITLE);
});

test("browser Back and Forward restore the search and its results", async ({ page }) => {
  const noResults = page.getByRole("heading", { level: 2, name: "Sin resultados" });
  const search = async (text: string) => {
    await searchField(page).fill(text);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/vacantes\\?q=${text}$`));
  };
  await page.goto("/vacantes");
  await search("frontend");
  await expect(vacancies(page)).toContainText(TITLE);
  await search("empty");
  await expect(noResults).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/vacantes\?q=frontend$/);
  await expect(searchField(page)).toHaveValue("frontend");
  await expect(vacancies(page)).toContainText(TITLE);

  await page.goForward();
  await expect(page).toHaveURL(/\/vacantes\?q=empty$/);
  await expect(searchField(page)).toHaveValue("empty");
  await expect(noResults).toBeVisible();
});

test("Back from a vacancy keeps every filter of the list", async ({ page }) => {
  const filtered = "/vacantes?q=frontend&work_mode=remote";
  await page.goto(filtered);
  await openFirstVacancy(page);
  await page.goBack();
  await expect(page).toHaveURL(filtered);
  await expect(searchField(page)).toHaveValue("frontend");
  await expect(page.getByRole("radiogroup", { name: "Modalidad" }).getByRole("radio", { name: "Remoto" })).toHaveAttribute("aria-checked", "true");
  await expect(vacancies(page)).toContainText(TITLE);
});
