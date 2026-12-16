import { expect as baseExpect, test, type APIRequestContext, type Page } from "@playwright/test";

// odd/tasks/public-board-chrome.md S1, S2, S4 against the real menus (Base UI cannot position in jsdom): the «Marca mínima»
// bar for every viewer, Escape + focus return, no sidebar or viewing-mode copy, no overflow at 390, the recruiter's
// company-session notice and the logout that keeps the vacancy. Sessions are real sign-ins against the mock Cognito and the
// fixture API (tests/fixtures/README.md «E2e stack»), as in embedded-auth.spec.ts.
//
// S2 (owner verbs) needs a backend whose `GET /v2/me/company/job-drafts/{id}/lifecycle` answers 200 for one public vacancy;
// the fixture API answers 404 for every id, so that test runs only when PLAYWRIGHT_OWNER_VACANCY_ID names such a vacancy.
// PLAYWRIGHT_SHOTS_DIR, when set, receives the 1440 and 390 screenshots compared with design 03.

const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const OWN_ID = process.env.PLAYWRIGHT_OWNER_VACANCY_ID;
const SHOTS = process.env.PLAYWRIGHT_SHOTS_DIR;
const MARKETING = "http://127.0.0.1:4321/";
const OTHER_ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const PASSWORD = "Mariposa!71";
const FORBIDDEN = /Vista de candidato|Estás viendo|como las ve un candidato/i;
const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };

test.describe.configure({ mode: "serial" });
// Dev-mode first compiles of the auth and board routes are slow; the checks themselves are short.
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

let sequence = 0;
const uniqueEmail = (label: string) => `${label}.${Date.now().toString(36)}${(sequence += 1)}@e2e.peopleflow.test`;
const uniqueRfc = () => `${Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("")}200101${String(Math.floor(Math.random() * 900) + 100)}`;

async function seedUser(request: APIRequestContext, email: string, name: string) {
  const response = await request.post(`${COGNITO}/__cognito/users`, { data: { email, password: PASSWORD, name } });
  expect(response.status()).toBe(201);
}

async function signIn(page: Page, email: string, emailLabel: string) {
  await page.getByLabel(emailLabel, { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}

async function signInCandidate(page: Page, request: APIRequestContext) {
  const email = uniqueEmail("diego");
  await seedUser(request, email, "Diego Ramírez Soto");
  await page.goto("/candidato/login");
  await signIn(page, email, "Correo");
  await page.waitForURL("**/candidato/ingresar**");
  await page.getByRole("button", { name: "Crear mi cuenta de candidato" }).click();
  await page.waitForURL("**/candidato/dashboard**");
}

async function signInRecruiter(page: Page, request: APIRequestContext) {
  const email = uniqueEmail("mariana");
  await seedUser(request, email, "Mariana Ortiz");
  await page.goto("/empresa/login");
  await signIn(page, email, "Correo corporativo");
  await page.waitForURL("**/empresa/registro/empresa**");
  await page.getByLabel("Nombre comercial").fill("Grupo Altavista");
  await page.getByLabel("RFC").fill(uniqueRfc());
  await page.getByRole("combobox", { name: "Industria", exact: true }).click();
  await page.getByRole("option", { name: "Tecnología", exact: true }).click();
  await page.getByRole("button", { name: "Crear empresa" }).click();
  await page.waitForURL("**/empresa/dashboard**");
}

const bar = (page: Page) => page.getByRole("banner");
const logo = (page: Page) => bar(page).getByRole("link", { name: /^PeopleFlow/ });

/** One bar, no sidebar, no viewing-mode copy, nothing wider than the viewport. */
async function expectBoardChrome(page: Page) {
  await expect(page.locator("header[data-pf-board-header]")).toHaveCount(1);
  await expect(page.locator("[data-slot=sidebar], [data-slot=sidebar-wrapper]")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(FORBIDDEN);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** Opens the bar's single control, checks its items, then Escape closes it and focus returns to the trigger. */
async function expectMenu(page: Page, trigger: string, items: string[], shot?: string) {
  const button = bar(page).getByRole("button", { name: trigger, exact: true });
  await button.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText(items.map(item => new RegExp(`^${item}`)));
  expect(await page.evaluate(() => {
    const box = document.querySelector("[role=menu]")!.getBoundingClientRect();
    return box.left >= 0 && box.right <= window.innerWidth;
  })).toBe(true);
  if (shot) await screenshot(page, shot);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
}

async function screenshot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false, animations: "disabled" });
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The session control has resolved once the busy placeholder is gone.
  await expect(bar(page).getByRole("status")).toHaveCount(0);
}

test("visitor: logo → marketing site, «Ingresar ▾» with sign-in, sign-up, companies and theme (1440, 390)", async ({ page }) => {
  for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
    await page.setViewportSize(viewport);
    await open(page, "/vacantes");
    await expectBoardChrome(page);
    await expect(logo(page)).toHaveAttribute("href", MARKETING);
    await screenshot(page, `${size}-visitor-board`);
    await expectMenu(page, "Ingresar", ["Ingresar", "Crear cuenta", "Para empresas", "Tema (oscuro|claro)"], `${size}-visitor-menu`);
    await open(page, `/vacantes/${OTHER_ID}`);
    await expectBoardChrome(page);
    await expect(page.getByRole("complementary", { name: "Compensación y postulación" }).getByRole("link", { name: /Postularme/ })).toBeVisible();
    await screenshot(page, `${size}-visitor-detail`);
  }
});

test("candidate: logo → /vacantes, their space first in «DR Diego ▾» (1440, 390)", async ({ page, request }) => {
  await signInCandidate(page, request);
  for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
    await page.setViewportSize(viewport);
    await open(page, "/vacantes");
    await expectBoardChrome(page);
    await expect(logo(page)).toHaveAttribute("href", "/vacantes");
    await screenshot(page, `${size}-candidate-board`);
    await expectMenu(page, "Cuenta de Diego Ramírez Soto", ["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Tema (oscuro|claro)", "Cerrar sesión"], `${size}-candidate-menu`);
  }
  // The candidate area keeps its sidebar.
  await page.setViewportSize(DESKTOP);
  await page.goto("/candidato/dashboard");
  await expect(page.locator("[data-slot=sidebar-wrapper]")).toHaveCount(1);
});

test("recruiter: menu with their panel; on another company's vacancy the S4 notice, whose logout keeps the vacancy", async ({ page, request }) => {
  await signInRecruiter(page, request);
  for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
    await page.setViewportSize(viewport);
    await open(page, "/vacantes");
    await expectBoardChrome(page);
    await expect(logo(page)).toHaveAttribute("href", "/vacantes");
    await screenshot(page, `${size}-recruiter-board`);
    await expectMenu(page, "Cuenta de Mariana Ortiz", ["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Tema (oscuro|claro)", "Cerrar sesión"], `${size}-recruiter-menu`);
    await open(page, `/vacantes/${OTHER_ID}`);
    await expectBoardChrome(page);
    const aside = page.getByRole("complementary", { name: "Compensación y postulación" });
    await expect(aside.getByRole("heading", { name: "Tu sesión es de empresa" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Postularme/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Editar vacante/ })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Postulación móvil" })).toHaveCount(0);
    await aside.scrollIntoViewIfNeeded();
    await screenshot(page, `${size}-recruiter-other-detail`);
  }
  await page.setViewportSize(DESKTOP);
  await page.getByRole("button", { name: "Cerrar sesión y postularme como candidato" }).click();
  await page.waitForURL(url => url.pathname === "/candidato/login");
  expect(new URL(page.url()).searchParams.get("next")).toBe(`/vacantes/${OTHER_ID}/postular`);
  const session = await (await page.request.get("/api/auth/session")).json() as { user?: unknown };
  expect(session.user ?? null).toBeNull();
});

test("recruiter on their own vacancy: «Editar vacante», «⋯» from allowed_actions and «Ver postulantes» (1440, 390)", async ({ page, request }) => {
  test.skip(!OWN_ID, "Needs PLAYWRIGHT_OWNER_VACANCY_ID: a stack whose lifecycle read answers 200 for that vacancy");
  await signInRecruiter(page, request);
  for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
    await page.setViewportSize(viewport);
    await open(page, `/vacantes/${OWN_ID}`);
    await expectBoardChrome(page);
    const title = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
    await expect(page.getByRole("link", { name: `Editar vacante ${title}` })).toHaveAttribute("href", `/empresa/vacantes/borradores/${OWN_ID}`);
    const aside = page.getByRole("complementary", { name: "Compensación y postulación" });
    await expect(aside.getByRole("link", { name: "Ver postulantes" })).toHaveAttribute("href", `/empresa/vacantes/${OWN_ID}/pipeline`);
    await expect(page.getByRole("link", { name: /Postularme/ })).toHaveCount(0);
    await screenshot(page, `${size}-recruiter-own-detail`);
    const more = page.getByRole("button", { name: `Más acciones para ${title}` });
    await more.click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText([/Pausar publicación|Reanudar publicación/, "Abrir en mi panel"]);
    await expect(menu).not.toContainText("Duplicar");
    await screenshot(page, `${size}-recruiter-own-actions`);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
  }
});
