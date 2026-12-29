import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { INTERVIEW_LINK, PORTAL_LINK } from "../fixtures/client-portal.mjs";

// The pages that somebody opens from an email without an account, through the real routes of the app: the cookies, the
// relay and the redirects are the ones of production. Only the API is invented (tests/fixtures/client-portal.mjs).
const API = "http://127.0.0.1:4010";
test.skip(Boolean(process.env.PLAYWRIGHT_APP_ORIGIN), "Needs the fixture API of the local stack");
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test.beforeEach(async ({ request }) => { await request.get(`${API}/__reset`); });

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const accessible = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);

test("a client enters from the email, answers for a candidate and confirms an interview", async ({ page, context }) => {
  await page.goto(`/portal/${PORTAL_LINK}`);
  // The secret leaves the address at once.
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole("heading", { name: "Hola, Laura" })).toBeVisible();
  await page.getByRole("button", { name: "Ver a los candidatos" }).click();
  await expect(page).toHaveURL(/\/portal\/envios\/[0-9a-f-]+$/);
  const cookies = await context.cookies();
  expect(cookies.filter(cookie => cookie.name.startsWith("pf_portal")).every(cookie => cookie.httpOnly)).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("pf_portal");

  const interviews = page.getByRole("region", { name: "Tus entrevistas" });
  await expect(interviews.getByText("Mariana Torres Vega")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await accessible(page);
  await interviews.getByRole("button", { name: "Confirmo" }).click();
  await expect(interviews.getByText("Confirmaste")).toBeVisible();

  await page.getByRole("button", { name: "Empezar con Mariana" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mariana Torres Vega" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tu entrevista con Mariana" }).getByText("Confirmaste")).toBeVisible();
  await page.getByRole("button", { name: "Me interesa" }).click();
  await expect(page.getByText("Puedes cambiarla hasta las")).toBeVisible();

  // What was answered is what a reload shows, and going back is the group and not the email.
  await page.reload();
  await expect(page.getByText("Puedes cambiarla hasta las")).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Respondiste 1 de 2")).toBeVisible();
});

test("a client sees how their vacancy goes, and it changes with what they answer", async ({ page }) => {
  // Contrast is measured on what stays, not on something halfway in.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/portal/${PORTAL_LINK}`);
  await page.getByRole("button", { name: "Ver a los candidatos" }).click();
  await page.getByRole("link", { name: "Tus vacantes" }).click();
  await expect(page).toHaveURL(/\/portal\/vacantes$/);
  await expect(page.getByRole("heading", { name: "Te esperan 2 personas" })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await accessible(page);

  await page.getByRole("region", { name: "Tu vacante" }).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Coordinador de Logística" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "2 personas esperan tu respuesta" })).toBeVisible();
  await page.getByRole("button", { name: /Buscando/ }).click();
  await expect(page.getByRole("heading", { name: "24 personas que encontramos" })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await accessible(page);

  await page.getByRole("button", { name: /Contigo/ }).click();
  await page.getByRole("link", { name: /Mariana Torres Vega/ }).click();
  await page.getByRole("button", { name: "Me interesa" }).click();
  await expect(page.getByText("Puedes cambiarla hasta las")).toBeVisible();
  // Somebody already inside who opens the portal again comes to their vacancies, not to an email that was used.
  await page.goto("/portal");
  await expect(page).toHaveURL(/\/portal\/vacantes$/);
  await expect(page.getByRole("heading", { name: "Te espera 1 persona" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tu vacante" }).getByRole("list", { name: "Cómo va" }).getByRole("listitem")).toHaveText(["24Buscando", "2Revisando", "1Contigo", "1Entrevista", "0Contratado"]);
});

test("an interview that moved is not confirmed: the client sees the new hour", async ({ page, request }) => {
  await page.goto(`/portal/${PORTAL_LINK}`);
  await page.getByRole("button", { name: "Ver a los candidatos" }).click();
  const interviews = page.getByRole("region", { name: "Tus entrevistas" });
  await expect(interviews.getByRole("button", { name: "Confirmo" })).toBeVisible();
  await request.get(`${API}/__client-portal/move`);
  await interviews.getByRole("button", { name: "Confirmo" }).click();
  await expect(interviews.getByText("Cambió hace un momento. Esta es la nueva.")).toBeVisible();
  await expect(interviews.getByText("Confirmaste")).toHaveCount(0);
  await interviews.getByRole("button", { name: "Confirmo" }).click();
  await expect(interviews.getByText("Confirmaste")).toBeVisible();
});

test("a used link and one that never existed say what to do, and show nobody", async ({ page, context }) => {
  await page.goto(`/portal/${PORTAL_LINK}`);
  await page.getByRole("button", { name: "Ver a los candidatos" }).click();
  await expect(page).toHaveURL(/envios/);
  await context.clearCookies();
  for (const link of [PORTAL_LINK, "x".repeat(43)]) {
    await page.goto(`/portal/${link}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ver a los candidatos" })).toHaveCount(0);
    await expect(page.getByText("Mariana")).toHaveCount(0);
  }
  for (const path of ["/portal/envios", "/portal/vacantes", "/portal/vacantes/66666666-6666-4666-8666-666666666666"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/portal$/);
  }
});

test("somebody invited answers from the email, and opening it answers nothing", async ({ page }) => {
  await page.goto(`/entrevista/${INTERVIEW_LINK}?respuesta=si`);
  await expect(page).toHaveURL(/\/entrevista\?enlace=/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Renata, ¿puedes");
  expect(page.url()).not.toContain(INTERVIEW_LINK);
  await accessible(page);
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "Confirmo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Renata, te esperan");

  await page.getByRole("button", { name: "Algo cambió, ya no puedo" }).click();
  await page.getByRole("button", { name: "Avisarle a Daniela" }).click();
  await expect(page.getByRole("heading", { name: "Daniela ya sabe que no puedes" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Daniela ya sabe que no puedes" })).toBeVisible();
});
