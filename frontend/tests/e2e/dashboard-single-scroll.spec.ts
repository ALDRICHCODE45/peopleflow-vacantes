import { expect as baseExpect, test, type APIRequestContext, type Page } from "@playwright/test";

// From 768 px the dashboard card is viewport-tall and its content region is the only vertical scroller. Text hidden for
// screen readers (`sr-only` is position: absolute) resolves against the card, not the region, so in a long list it used to
// hang below the card and make the whole page scroll too (staging, /empresa/auditoria). Each route is checked as it loads
// and again with a long list ending in hidden text, so the result does not depend on how much data the fixture serves.

const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const PASSWORD = "Mariposa!71";

test.describe.configure({ mode: "serial" });
// Dev-mode first compiles of the auth and panel routes are slow; the checks themselves are short.
test.setTimeout(600_000);
const expect = baseExpect.configure({ timeout: 30_000 });

const EMPLOYER_ROUTES = [
  "/empresa/dashboard", "/empresa/vacantes", "/empresa/vacantes/borradores/nuevo", "/empresa/talento", "/empresa/equipo",
  "/empresa/sitio", "/empresa/configuracion", "/empresa/configuracion/notificaciones", "/empresa/metricas",
  "/empresa/metricas/reclutadores", "/empresa/mi-historial", "/empresa/auditoria",
];
const CANDIDATE_ROUTES = [
  "/candidato/dashboard", "/candidato/postulaciones", "/candidato/perfil", "/candidato/guardadas", "/candidato/cvs",
  "/candidato/configuracion", "/candidato/configuracion/notificaciones",
];

let sequence = 0;
const uniqueEmail = (label: string) => `${label}.${Date.now().toString(36)}${(sequence += 1)}@e2e.peopleflow.test`;
const uniqueRfc = () => `${Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("")}200101${String(Math.floor(Math.random() * 900) + 100)}`;

async function signIn(page: Page, request: APIRequestContext, label: string, name: string, login: string, emailLabel: string) {
  const email = uniqueEmail(label);
  expect((await request.post(`${COGNITO}/__cognito/users`, { data: { email, password: PASSWORD, name } })).status()).toBe(201);
  await page.goto(login);
  await page.getByLabel(emailLabel, { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}

async function signInCandidate(page: Page, request: APIRequestContext) {
  await signIn(page, request, "diego", "Diego Ramírez Soto", "/candidato/login", "Correo");
  await page.waitForURL("**/candidato/ingresar**");
  await page.getByRole("button", { name: "Crear mi cuenta de candidato" }).click();
  await page.waitForURL("**/candidato/dashboard**");
}

async function signInOwner(page: Page, request: APIRequestContext) {
  await signIn(page, request, "mariana", "Mariana Ortiz", "/empresa/login", "Correo corporativo");
  await page.waitForURL("**/empresa/registro/empresa**");
  await page.getByLabel("Nombre comercial").fill("Grupo Altavista");
  await page.getByLabel("RFC").fill(uniqueRfc());
  await page.getByRole("combobox", { name: "Industria", exact: true }).click();
  await page.getByRole("option", { name: "Tecnología", exact: true }).click();
  await page.getByRole("button", { name: "Crear empresa" }).click();
  await page.waitForURL("**/empresa/dashboard**");
}

/** How far the page itself can scroll, as loaded (down and sideways) and with a long list ending in hidden text; and the region's own scroll. */
const measure = (page: Page, slot: string) => page.evaluate(name => {
  const region = document.querySelector<HTMLElement>(`[data-slot="${name}"]`);
  if (!region) return null;
  const pageScroll = () => document.documentElement.scrollHeight - document.documentElement.clientHeight;
  const loaded = pageScroll();
  const sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  const list = document.createElement("div");
  list.style.cssText = "flex: none; height: 3000px; display: flex; align-items: flex-end";
  list.innerHTML = '<span class="sr-only">Ir a la página siguiente</span>';
  region.append(list);
  const long = pageScroll();
  region.scrollTop = region.scrollHeight;
  const reachesEnd = region.scrollTop > 0 && Math.abs(list.getBoundingClientRect().bottom - region.getBoundingClientRect().bottom) <= 1;
  list.remove();
  return { loaded, long, sideways, reachesEnd };
}, slot);

async function expectSingleScroll(page: Page, routes: string[], slot: string) {
  const found: Record<string, unknown> = {};
  for (const route of routes) {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(route);
    await page.locator(`[data-slot="${slot}"]`).waitFor();
    await page.waitForLoadState("networkidle");
    for (const viewport of [{ width: 1440, height: 800 }, { width: 768, height: 600 }]) {
      await page.setViewportSize(viewport);
      found[`${new URL(page.url()).pathname} ${viewport.width}`] = await measure(page, slot);
    }
  }
  const single = { loaded: 0, long: 0, sideways: 0, reachesEnd: true };
  expect(found).toEqual(Object.fromEntries(routes.flatMap(route => [[`${route} 1440`, single], [`${route} 768`, single]])));
}

test("the employer panel scrolls only inside its card", async ({ page, request }) => {
  await signInOwner(page, request);
  await expectSingleScroll(page, EMPLOYER_ROUTES, "employer-scroll-area");
});

test("the candidate panel scrolls only inside its card", async ({ page, request }) => {
  await signInCandidate(page, request);
  await expectSingleScroll(page, CANDIDATE_ROUTES, "candidate-scroll-area");
});
