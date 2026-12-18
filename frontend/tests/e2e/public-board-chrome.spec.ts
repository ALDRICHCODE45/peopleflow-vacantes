import { expect as baseExpect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";

// odd/tasks/public-board-chrome.md S6 (connected header + marketing footer, L12–L14) with S1's rules (no sidebar, no
// viewing-mode copy), S2, S4 against the real menus (Base UI cannot position in jsdom): the marketing site's capsule nav for
// every viewer, its disclosures and the phone menu (Escape + focus return), the account menu, no overflow at 390, the footer
// links, the empty state, and the recruiter's company-session notice and logout that keeps the vacancy. Sessions are real
// sign-ins against the mock Cognito and the fixture API (tests/fixtures/README.md «E2e stack»), as in embedded-auth.spec.ts.
//
// S2/S3 (owner verbs, list «Editar»): the fixture API's /__vacancy-ownership arms the vacancies the signed-in recruiter may
// manage (lifecycle 200 and vacancy-permissions, tests/fixtures/vacancy-ownership.mjs). PLAYWRIGHT_OWNER_VACANCY_ID points the
// detail test at another stack's vacancy instead. PLAYWRIGHT_SHOTS_DIR, when set, receives the 1440 and 390 screenshots.

const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const FIXTURE_API = process.env.JOBS_FIXTURE_ORIGIN ?? "http://127.0.0.1:4010";
const OWNED_DETAIL_ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d92";
const OWN_ID = process.env.PLAYWRIGHT_OWNER_VACANCY_ID ?? OWNED_DETAIL_ID;
const ARM_FIXTURE = !process.env.PLAYWRIGHT_OWNER_VACANCY_ID && !process.env.PLAYWRIGHT_APP_ORIGIN;
const SHOTS = process.env.PLAYWRIGHT_SHOTS_DIR;
const MARKETING = "http://127.0.0.1:4321/";
// lib/talent-site.ts: playwright.config.ts pins NEXT_PUBLIC_TALENT_* to the staging pages; another stack passes its own.
const TALENT_UPLOAD = process.env.PLAYWRIGHT_TALENT_UPLOAD_URL ?? "https://talento.staging.peopleflow.tech/sube-tu-cv/";
const TALENT_PANEL = process.env.PLAYWRIGHT_TALENT_PANEL_URL ?? "https://talento.staging.peopleflow.tech/panel/";
const OTHER_ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const PASSWORD = "Mariposa!71";
const FORBIDDEN = /Vista de candidato|Estás viendo|como las ve un candidato/i;
const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };
const ROLE_HINT = "peopleflow.role-hint";
const SITE_NAV = ["Para empresas", "Busca empleo", "Vacantes"];
const JOB_OPTIONS = [["Buscar empleo", `${MARKETING}candidatos`], ["Deja tu CV", `${MARKETING}talento`]] as const;

test.describe.configure({ mode: "serial" });
// Dev-mode first compiles of the auth and board routes are slow; the checks themselves are short.
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

let sequence = 0;
const uniqueEmail = (label: string) => `${label}.${Date.now().toString(36)}${(sequence += 1)}@e2e.peopleflow.test`;
const uniqueRfc = () => `${Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("")}200101${String(Math.floor(Math.random() * 900) + 100)}`;

async function armOwnership(request: APIRequestContext, ids: string[], delay = 0) {
  const response = await request.get(`${FIXTURE_API}/__vacancy-ownership?ids=${ids.join(",")}&delay=${delay}`);
  expect(response.status()).toBe(200);
}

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
const siteNav = (page: Page) => bar(page).getByRole("navigation", { name: "Principal", exact: true });
const slot = (page: Page) => page.locator("[data-pf-session-slot]");
const phoneMenuButton = (page: Page) => bar(page).getByRole("button", { name: "Menú", exact: true });
const phoneMenu = (page: Page) => bar(page).getByRole("navigation", { name: "Principal (móvil)" });
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const insideViewport = (locator: Locator) => locator.evaluate(node => { const box = node.getBoundingClientRect(); return box.left >= 0 && box.right <= window.innerWidth; });

/** One bar, no sidebar, no viewing-mode copy, nothing wider than the viewport; the logo goes to the site for everyone. */
async function expectBoardChrome(page: Page) {
  await expect(page.locator("header[data-pf-board-header]")).toHaveCount(1);
  await expect(page.locator("[data-slot=sidebar], [data-slot=sidebar-wrapper]")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(FORBIDDEN);
  await expect(bar(page)).not.toContainText(/Busco empleo|Quiero contratar|Crear cuenta/);
  await expect(logo(page)).toHaveAttribute("href", MARKETING);
  expect(await noOverflow(page)).toBe(true);
}

/** Desktop: the site's nav in its order, «Vacantes» current, «Busca empleo ▾» with its two options; Escape returns focus. */
async function expectSiteNav(page: Page, shot?: string) {
  const nav = siteNav(page);
  await expect(nav.locator(":scope > a, :scope > div > button")).toHaveText(SITE_NAV);
  await expect(nav.getByRole("link", { name: "Vacantes" })).toHaveAttribute("aria-current", /page|true/);
  await expect(nav.getByRole("link", { name: "Para empresas" })).toHaveAttribute("href", MARKETING);
  await expect(phoneMenuButton(page)).toBeHidden();
  const jobs = nav.getByRole("button", { name: "Busca empleo" });
  await jobs.click();
  const panel = page.locator(`#${await jobs.getAttribute("aria-controls")}`);
  await expect(panel).toBeVisible();
  for (const [title, href] of JOB_OPTIONS) await expect(panel.getByRole("link", { name: new RegExp(`^${title}`) })).toHaveAttribute("href", href);
  if (shot) await screenshot(page, shot);
  await panel.getByRole("link", { name: /^Deja tu CV/ }).focus();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(jobs).toBeFocused();
}

/** Opens a Base UI account menu, checks its items, then Escape closes it and focus returns to the trigger. */
async function expectMenu(page: Page, trigger: string, items: string[], shot?: string) {
  const button = slot(page).getByRole("button", { name: trigger, exact: true });
  await button.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText(items.map(item => new RegExp(`^${item}`)));
  expect(await insideViewport(menu)).toBe(true);
  if (shot) await screenshot(page, shot);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
}

/** Phone: logo · theme · menu; the menu holds the site's items then `group` (Ingresar / Tu cuenta); Escape returns focus. */
async function expectPhoneMenu(page: Page, group: "Ingresar" | "Tu cuenta", groupItems: string[], shot?: string) {
  await expect(siteNav(page)).toBeHidden();
  await expect(slot(page)).toBeHidden();
  const button = phoneMenuButton(page);
  await button.click();
  const panel = phoneMenu(page);
  await expect(panel).toBeVisible();
  await expect(panel.locator(":scope > a b, :scope > ul > li > a b")).toHaveText(["Para empresas", "Buscar empleo", "Deja tu CV", "Vacantes"]);
  await expect(panel.locator(":scope > a[href=\"/vacantes\"]")).toHaveAttribute("aria-current", /page|true/);
  await expect(panel.getByRole("list", { name: group })).toBeVisible();
  await expect(panel.getByRole("list", { name: group }).locator("a, button")).toHaveText(groupItems);
  expect(await insideViewport(panel)).toBe(true);
  expect(await noOverflow(page)).toBe(true);
  if (shot) await screenshot(page, shot);
  await panel.getByRole("link", { name: /^Para empresas/ }).focus();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
}

async function screenshot(page: Page, name: string, fullPage = false) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage, animations: "disabled" });
}

/** The session slot has resolved (its busy placeholder is gone; the slot is in the DOM at every width). */
async function sessionResolved(page: Page) {
  await expect(page.locator("[data-pf-session-slot] [aria-busy=true]")).toHaveCount(0);
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await sessionResolved(page);
}

/** Every frame from the first paint: the session slot's box and the theme toggle's, at desktop width. */
async function sampleSlot(page: Page) {
  await page.addInitScript(() => {
    const samples: string[] = [];
    (window as unknown as { __slot: string[] }).__slot = samples;
    const tick = () => {
      const slot = document.querySelector("[data-pf-session-slot]");
      const theme = document.querySelector("[data-pf-board-header] [data-pf-theme-toggle]");
      if (slot && theme) samples.push([slot.getBoundingClientRect(), theme.getBoundingClientRect()].flatMap(box => [box.x, box.y, box.width, box.height]).map(Math.round).join(","));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
async function expectSlotStable(page: Page) {
  const rows = [...new Set(await page.evaluate(() => (window as unknown as { __slot: string[] }).__slot))];
  expect(rows, `session slot / theme boxes ${rows.join(" → ")}`).toHaveLength(1);
}

test("visitor: the site's nav, «Ingresar ▾» = Candidato / Empresa, theme; phone menu in the site's order (1440, 390)", async ({ page }) => {
  // The static header must hydrate as the server rendered it (no viewer-dependent markup before the session resolves).
  const hydration: string[] = [];
  page.on("console", message => { if (message.type() === "error" && /hydrat|did not match/i.test(message.text())) hydration.push(message.text()); });
  page.on("pageerror", error => { if (/hydrat/i.test(error.message)) hydration.push(error.message); });
  await page.setViewportSize(DESKTOP);
  await sampleSlot(page);
  await open(page, "/vacantes");
  await expectSlotStable(page);
  await expectBoardChrome(page);
  await screenshot(page, "1440-visitor-board");
  await expectSiteNav(page, "1440-visitor-busca-empleo");
  await expect(bar(page).getByRole("button", { name: "Cambiar tema" })).toBeVisible();
  const signIn = slot(page).getByRole("button", { name: "Ingresar", exact: true });
  await signIn.click();
  const panel = page.locator(`#${await signIn.getAttribute("aria-controls")}`);
  await expect(panel.getByRole("link")).toHaveText(["Candidato", "Empresa"]);
  await expect(panel.getByRole("link", { name: "Candidato" })).toHaveAttribute("href", "/candidato/login?next=%2Fvacantes");
  await expect(panel.getByRole("link", { name: "Empresa" })).toHaveAttribute("href", "/empresa/login");
  await screenshot(page, "1440-visitor-ingresar");
  // A click outside closes it, as on the site.
  await page.getByRole("heading", { level: 1 }).click();
  await expect(panel).toBeHidden();
  await signIn.click();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(signIn).toBeFocused();
  await open(page, `/vacantes/${OTHER_ID}`);
  await expectBoardChrome(page);
  await expect(siteNav(page).getByRole("link", { name: "Vacantes" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("complementary", { name: "Compensación y postulación" }).getByRole("link", { name: /Postularme/ })).toBeVisible();
  await screenshot(page, "1440-visitor-detail");

  await page.setViewportSize(PHONE);
  await open(page, "/vacantes");
  await expectBoardChrome(page);
  await screenshot(page, "390-visitor-board");
  await expectPhoneMenu(page, "Ingresar", ["Candidato", "Empresa"], "390-visitor-menu");
  await open(page, `/vacantes/${OTHER_ID}`);
  await expectBoardChrome(page);
  await screenshot(page, "390-visitor-detail");
  expect(hydration).toEqual([]);
});

test("candidate: the same site nav; «DR Diego ▾» replaces «Ingresar» with their account (1440, 390)", async ({ page, request }) => {
  await signInCandidate(page, request);
  await page.setViewportSize(DESKTOP);
  await sampleSlot(page);
  await open(page, "/vacantes");
  await expectSlotStable(page);
  await expectBoardChrome(page);
  await expect(slot(page).getByRole("button", { name: "Ingresar", exact: true })).toHaveCount(0);
  await screenshot(page, "1440-candidate-board");
  await expectSiteNav(page);
  await expectMenu(page, "Cuenta de Diego Ramírez Soto", ["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Configuración", "Cerrar sesión"], "1440-candidate-menu");
  // L11: «Configuración» opens the candidate settings.
  await slot(page).getByRole("button", { name: "Cuenta de Diego Ramírez Soto", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Configuración" })).toHaveAttribute("href", "/candidato/configuracion");
  await page.keyboard.press("Escape");

  await page.setViewportSize(PHONE);
  await open(page, "/vacantes");
  await expectBoardChrome(page);
  await screenshot(page, "390-candidate-board");
  await expectPhoneMenu(page, "Tu cuenta", ["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Configuración", "Cerrar sesión"], "390-candidate-menu");
  // The layout-only role hint (L11): only the role, SameSite=Lax, Path=/ (Secure only on https, this stack is http).
  const hint = (await page.context().cookies()).find(cookie => cookie.name === ROLE_HINT);
  expect(hint).toMatchObject({ value: "candidate", path: "/", sameSite: "Lax", secure: false });
  // The candidate area keeps its sidebar.
  await page.setViewportSize(DESKTOP);
  await page.goto("/candidato/dashboard");
  await expect(page.locator("[data-slot=sidebar-wrapper]")).toHaveCount(1);
});

test("recruiter: account menu with their panel; on another company's vacancy the S4 notice, whose logout keeps the vacancy", async ({ page, request }) => {
  await signInRecruiter(page, request);
  for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
    await page.setViewportSize(viewport);
    await open(page, "/vacantes");
    await expectBoardChrome(page);
    await screenshot(page, `${size}-recruiter-board`);
    if (size === "1440") {
      await expectMenu(page, "Cuenta de Mariana Ortiz", ["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Configuración", "Cerrar sesión"], `${size}-recruiter-menu`);
      await slot(page).getByRole("button", { name: "Cuenta de Mariana Ortiz", exact: true }).click();
      await expect(page.getByRole("menuitem", { name: "Configuración" })).toHaveAttribute("href", "/empresa/configuracion");
      await page.keyboard.press("Escape");
    } else {
      await expectPhoneMenu(page, "Tu cuenta", ["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Configuración", "Cerrar sesión"], `${size}-recruiter-menu`);
    }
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
  // Same logout as /postular (T5): through /api/auth/cognito/logout (a hosted session ends too); the candidate login puts the
  // carried vacancy back as its `next`.
  const logout = page.waitForRequest(request => new URL(request.url()).pathname === "/api/auth/cognito/logout");
  await page.getByRole("button", { name: "Cerrar sesión y postularme como candidato" }).click();
  expect(new URL((await logout).url()).searchParams.get("to")).toBe("candidato");
  await page.waitForURL(url => url.pathname === "/candidato/login" && url.searchParams.get("next") === `/vacantes/${OTHER_ID}/postular`);
  const session = await (await page.request.get("/api/auth/session")).json() as { user?: unknown };
  expect(session.user ?? null).toBeNull();
  // The company-session logout drops the layout-only role hint with the session (L11).
  expect((await page.context().cookies()).filter(cookie => cookie.name === ROLE_HINT && cookie.value)).toEqual([]);
});

test("footer: the site's columns and legal row under the board and the vacancy, not under the application form (1440, 390)", async ({ page }) => {
  for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
    await page.setViewportSize(viewport);
    for (const path of ["/vacantes", `/vacantes/${OTHER_ID}`]) {
      await open(page, path);
      const footer = page.getByRole("contentinfo");
      await expect(footer).toHaveCount(1);
      await expect(footer.getByRole("link", { name: "PeopleFlow, inicio" })).toHaveAttribute("href", MARKETING);
      await expect(footer.getByRole("heading", { level: 2 })).toHaveText(["Para empresas", "Buscar empleo", "Talento PeopleFlow"]);
      const hrefs = await footer.getByRole("link").evaluateAll(links => links.map(link => [link.textContent, link.getAttribute("href")]));
      expect(hrefs).toEqual([
        ["", MARKETING],
        ["Bolsa de trabajo", `${MARKETING}#bolsa-de-trabajo`], ["Pipeline", `${MARKETING}#pipeline`],
        ["Registrar empresa", "/empresa/registro"], ["Ingresar como empresa", "/empresa/login"],
        ["Acceso a la base de talentoPara reclutadores", TALENT_PANEL],
        ["Cómo funcionaCon registro", `${MARKETING}candidatos`], ["Vacantes", "/vacantes"], ["Ingresar a mi perfil", "/candidato/login"],
        ["Cómo funcionaSin registro", `${MARKETING}talento`], ["Subir mi CV", TALENT_UPLOAD],
        ["Aviso de privacidad", "/aviso-de-privacidad"], ["Términos", "/terminos"],
      ]);
      await footer.scrollIntoViewIfNeeded();
      expect(await noOverflow(page)).toBe(true);
      if (path === "/vacantes") await screenshot(page, `${size}-footer`);
    }
    // The app's own footer links resolve.
    for (const href of ["/aviso-de-privacidad", "/terminos"]) expect((await page.request.get(href)).status()).toBe(200);
    await page.goto(`/vacantes/${OTHER_ID}/postular`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("header[data-pf-board-header]")).toHaveCount(1);
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
  }
});

// S8 (L18): one content width with the marketing site (marketing/src/styles/tokens.css: 1216 px inside 32 px gutters, 20 below
// 640). The capsule's outer edges are the content's edges at every breakpoint, and the bar → first content gap is the site's
// hero rhythm (88 px, 36 below 768; the detail's breadcrumb box starts 8 px higher, its -my-2 touch target).
test("S8: the capsule is exactly as wide as the content, and the gap under it is the site's (1440, 1280, 1024, 390)", async ({ page }) => {
  const rows: string[] = [];
  for (const width of [1440, 1280, 1024, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const content = Math.min(1216, width - (width < 640 ? 40 : 64));
    const gutter = (width - content) / 2;
    for (const path of ["/vacantes", `/vacantes/${OTHER_ID}`, `/vacantes/${OTHER_ID}/postular`]) {
      await open(page, path);
      const box = await page.evaluate(() => {
        const capsule = document.querySelector("[data-pf-board-capsule]")!.getBoundingClientRect();
        const main = document.querySelector("main")!;
        const style = getComputedStyle(main);
        const rect = main.getBoundingClientRect();
        const first = [...main.children].find(child => child.getBoundingClientRect().height > 0)!.getBoundingClientRect();
        return {
          capsule: [capsule.left, capsule.right], content: [rect.left + parseFloat(style.paddingLeft), rect.right - parseFloat(style.paddingRight)],
          gap: first.top - capsule.bottom, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      rows.push(`${width} ${path} capsule ${box.capsule.join("–")} content ${box.content.join("–")} gap ${box.gap}`);
      expect(Math.abs(box.capsule[0] - gutter), `${width} ${path} capsule left`).toBeLessThanOrEqual(1);
      expect(Math.abs(box.capsule[1] - (width - gutter)), `${width} ${path} capsule right`).toBeLessThanOrEqual(1);
      expect(Math.abs(box.content[0] - box.capsule[0]), `${width} ${path} content left`).toBeLessThanOrEqual(1);
      expect(Math.abs(box.content[1] - box.capsule[1]), `${width} ${path} content right`).toBeLessThanOrEqual(1);
      const gap = (width < 768 ? 36 : 88) - (path === "/vacantes" ? 0 : 8);
      expect(Math.abs(box.gap - gap), `${width} ${path} gap`).toBeLessThanOrEqual(1);
      expect(box.overflow, `${width} ${path} overflow`).toBe(0);
      if (path === "/vacantes" && width < 1024) {
        // The sticky search strip below lg bleeds to the screen edges through the shared gutter.
        const strip = await page.locator('form[role="search"]').locator("xpath=..").boundingBox();
        expect(strip, `${width} search strip`).not.toBeNull();
        expect(Math.abs(strip!.x), `${width} search strip left`).toBeLessThanOrEqual(1);
        expect(Math.abs(strip!.x + strip!.width - width), `${width} search strip right`).toBeLessThanOrEqual(1);
      }
      if (path === "/vacantes") await screenshot(page, `s8-${width}-board`);
    }
  }
  console.log(`[S8 geometry]\n${rows.join("\n")}`);
});

test("empty board: «Ir al inicio» and the outlined «Deja tu CV» (1440, 390)", async ({ page, request }) => {
  test.skip(!ARM_FIXTURE, "Needs the fixture stack's /__visibility");
  // Hide every published vacancy of the fixture catalog, then restore them.
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const listed = await (await request.get(`${FIXTURE_API}/v2/jobs${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`)).json() as { items: Array<{ id: string }>; next_cursor: string | null };
    ids.push(...listed.items.map(item => item.id));
    cursor = listed.next_cursor;
  } while (cursor && ids.length < 500);
  expect(ids.length).toBeGreaterThan(0);
  try {
    for (const id of ids) expect((await request.get(`${FIXTURE_API}/__visibility?id=${id}&visible=false`)).status()).toBe(200);
    for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
      await page.setViewportSize(viewport);
      await page.goto("/vacantes");
      await expect(page.getByRole("heading", { name: "Todavía no hay vacantes publicadas" })).toBeVisible();
      await sessionResolved(page);
      await expect(page.getByRole("link", { name: "Ir al inicio" })).toHaveAttribute("href", MARKETING);
      const cv = page.getByRole("main").getByRole("link", { name: "Deja tu CV" });
      await expect(cv).toHaveAttribute("href", TALENT_UPLOAD);
      await expect(cv).toHaveClass(/border-border/);
      expect(await noOverflow(page)).toBe(true);
      await screenshot(page, `${size}-empty-state`);
    }
  } finally {
    for (const id of ids) await request.get(`${FIXTURE_API}/__visibility?id=${id}&visible=true`);
  }
});

test("recruiter on their own vacancy: «Editar vacante», «⋯» from allowed_actions and «Ver postulantes» (1440, 390)", async ({ page, request }) => {
  if (ARM_FIXTURE) await armOwnership(request, [OWN_ID]);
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
    // L11: the panel's configuration of this vacancy, not its pipeline.
    await expect(menu.getByRole("menuitem", { name: "Abrir en mi panel" })).toHaveAttribute("href", `/empresa/vacantes/${OWN_ID}/configuracion`);
    await expect(menu).not.toContainText("Duplicar");
    await screenshot(page, `${size}-recruiter-own-actions`);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
  }
  if (ARM_FIXTURE) await armOwnership(request, []);
});

test("recruiter list: «Editar» only on the cards they manage, in the bookmark's place, without moving «Ver vacante» (1440, 390)", async ({ page, request }) => {
  test.skip(!ARM_FIXTURE, "Needs the fixture stack's /__vacancy-ownership");
  const own = "0198f5a2-7c1b-7ddd-9c2e-000000000001";
  const other = "0198f5a2-7c1b-7ddd-9c2e-000000000002";
  // The owner shortcut and the link both come from the server card: React must never see them as an unkeyed list.
  const keyWarnings: string[] = [];
  page.on("console", message => { if (message.type() === "error" && /unique "key" prop/.test(message.text())) keyWarnings.push(message.text()); });
  await signInRecruiter(page, request);
  // A slow answer makes the reserved footprint observable.
  await armOwnership(request, [own], 800);
  const cardOf = (id: string) => page.locator("li").filter({ has: page.locator(`a[href="/vacantes/${id}"]`) }).first();
  try {
    for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
      await page.setViewportSize(viewport);
      await page.goto("/vacantes?q=catalogo-paginado");
      // The recruiter is resolved and the permission read is in flight: its footprint is already reserved.
      await expect(cardOf(own).locator("[data-owner-edit-pending]")).toBeAttached();
      const view = cardOf(own).getByRole("link", { name: /^Ver vacante/ });
      const before = await view.boundingBox();
      const edit = page.getByRole("link", { name: "Editar vacante \"Vacante de catálogo 1\"" });
      await expect(edit).toHaveAttribute("href", `/empresa/vacantes/borradores/${own}`);
      await expect(edit).toHaveText("Editar");
      expect(await view.boundingBox()).toEqual(before);
      await expect(cardOf(other).getByRole("link", { name: /^Editar vacante/ })).toHaveCount(0);
      await expect(cardOf(other).getByRole("link", { name: /^Ver vacante/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Guardar/ })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await cardOf(own).scrollIntoViewIfNeeded();
      await screenshot(page, `${size}-recruiter-list-editar`);
    }
    expect(keyWarnings).toEqual([]);
  } finally {
    await armOwnership(request, []);
  }
});

test("a recruiter sign-in that answers after the 10 s timeout still continues once the page shows «Sesión iniciada»", async ({ page, request }) => {
  // A slow first answer (a dev recompile, a cold start) used to leave the person on /empresa/login: the late session swapped the
  // form for «Sesión iniciada» and the unmounted form dropped its navigation. The credentials callback is held until the
  // timeout alert shows, then released.
  const email = uniqueEmail("mariana");
  await seedUser(request, email, "Mariana Ortiz");
  await page.goto("/empresa/login");
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  await page.route("**/api/auth/callback/password", async route => { await held; await route.continue(); });
  await signIn(page, email, "Correo corporativo");
  await expect(page.getByRole("alert").filter({ hasText: "No pudimos conectarnos." })).toBeVisible();
  release();
  await page.waitForURL("**/empresa/registro/empresa**");
});

// ---- Layout stability of the detail's title row (S2 «reserved while it resolves») ----

/**
 * Records, every frame from the first paint of the title (the parser is past the h1, so its text has arrived), the title's
 * box; and, from the frame the hero card is completely parsed, the title's box plus the bottom of the hero that holds the
 * title row. While the document still streams (dev mode flushes it in chunks) a frame can paint an h1 whose text has not
 * arrived, or the hero before its last row («Publicada el…»): that is content arriving, not a shift, so the first is not
 * sampled and the second checks the title's box only (`__titleEarly`).
 */
async function sampleTitleRow(page: Page) {
  await page.addInitScript(() => {
    const samples: string[] = [];
    const early: string[] = [];
    // Diagnostics only (printed when a row moves): what the hero held the first frame each distinct row was seen.
    const details: Record<string, string> = {};
    (window as unknown as { __titleRow: string[]; __titleEarly: string[]; __titleRowDetails: Record<string, string> }).__titleRow = samples;
    (window as unknown as { __titleEarly: string[] }).__titleEarly = early;
    (window as unknown as { __titleRowDetails: Record<string, string> }).__titleRowDetails = details;
    const describe = (hero: Element, parsed: boolean) => [
      `hint=${document.documentElement.getAttribute("data-pf-role-hint")} fonts=${document.fonts.status} ready=${document.readyState} heroParsed=${parsed}`,
      ...[...hero.querySelectorAll(":scope > *, :scope > [data-slot=card-header] > *")].map(node => {
        const box = node.getBoundingClientRect();
        const name = `${node.getAttribute("data-slot") ?? node.nodeName.toLowerCase()}${node.hasAttribute("data-owner-actions") ? `[owner=${node.getAttribute("data-owner-actions")}]` : ""}`;
        return `${name}@${Math.round(box.top)}+${Math.round(box.height)}`;
      }),
    ].join(" ");
    const tick = () => {
      const h1 = document.querySelector("article[data-slot=public-job-detail] h1");
      const hero = h1?.closest("[data-slot=card]");
      if (h1 && hero) {
        const a = h1.getBoundingClientRect(); const b = hero.getBoundingClientRect();
        // The parser has moved past the hero (its next sibling exists) or the whole document is parsed.
        const parsed = hero.nextElementSibling !== null || document.readyState !== "loading";
        // Likewise the title is painted only once its text has arrived: the parser has moved past the h1's title box.
        const titleParsed = parsed || h1.parentElement?.nextElementSibling != null;
        const title = [a.x, a.y, a.width, a.height].map(value => Math.round(value)).join(",");
        const row = parsed ? `${title},${Math.round(b.bottom)}` : `${title},(streaming)`;
        if (titleParsed && !(row in details)) details[row] = describe(hero, parsed);
        if (titleParsed) (parsed ? samples : early).push(parsed ? row : title);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function distinctTitleRows(page: Page) {
  return [...new Set(await page.evaluate(() => (window as unknown as { __titleRow: string[] }).__titleRow))];
}

/** The title's boxes painted before the hero was completely parsed. */
async function distinctEarlyTitles(page: Page) {
  return [...new Set(await page.evaluate(() => (window as unknown as { __titleEarly: string[] }).__titleEarly))];
}

test("the detail's title row never moves while the session and the owner read resolve (visitor, candidate, recruiter other/own; 1440, 390)", async ({ browser, request }) => {
  await armOwnership(request, [OWNED_DETAIL_ID], 800);
  const visitor = await browser.newContext();
  const candidate = await browser.newContext();
  const recruiter = await browser.newContext();
  await signInCandidate(await candidate.newPage(), request);
  await signInRecruiter(await recruiter.newPage(), request);
  const cases = [["visitor", visitor, OTHER_ID], ["candidate", candidate, OTHER_ID], ["recruiter-other", recruiter, OTHER_ID], ["recruiter-own", recruiter, OWNED_DETAIL_ID]] as const;
  const moved: string[] = [];
  const finals: Record<string, string> = {};
  try {
    for (const [size, viewport] of [["1440", DESKTOP], ["390", PHONE]] as const) {
      for (const [who, context, id] of cases) {
        const page = await context.newPage();
        await page.setViewportSize(viewport);
        await sampleTitleRow(page);
        await page.goto(`/vacantes/${id}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await sessionResolved(page);
        if (who === "recruiter-own") await expect(page.getByRole("link", { name: /^Editar vacante/ })).toBeVisible();
        if (who === "recruiter-other") await expect(page.getByRole("heading", { name: "Tu sesión es de empresa" })).toBeVisible();
        await page.waitForTimeout(400);
        const rows = await distinctTitleRows(page);
        finals[`${size} ${who}`] = rows.at(-1)!;
        // L11 «Hueco 390: Achicarlo en celular»: on a phone, another company's vacancy drops the reserved band once the
        // lifecycle answers (the own vacancy keeps it while pending, so its pair lands in place). The title itself never moves
        // there either; only the hero's bottom closes, once, to the visitor's height (checked below).
        const titles = new Set(rows.map(row => row.split(",").slice(0, 4).join(",")));
        const tolerated = size === "390" && who === "recruiter-other" && titles.size === 1 && rows.length <= 2;
        if (rows.length !== 1 && !tolerated) moved.push(`${size} ${who}: ${rows.join(" → ")}`);
        // Frames painted while the hero was still streaming in: the title already sits where it stays.
        const early = await distinctEarlyTitles(page);
        if (early.some(title => !titles.has(title))) moved.push(`${size} ${who} while streaming: ${early.join(" → ")} then ${[...titles].join(" → ")}`);
        if (rows.length !== 1 || early.length > 0) {
          const details = await page.evaluate(() => (window as unknown as { __titleRowDetails: Record<string, string> }).__titleRowDetails);
          const streaming = early.map(title => `${title},(streaming)`);
          console.log(`[title row] ${size} ${who}: ${[...streaming, ...rows].map(row => `${row} {${details[row]}}`).join(" → ")}`);
        }
        if (size === "390" && who === "recruiter-other") await screenshot(page, "390-recruiter-other-detail-hero");
        if (size === "390" && who === "candidate") await screenshot(page, "390-candidate-detail-after");
        await page.close();
      }
    }
  } finally {
    await armOwnership(request, []);
    await visitor.close(); await candidate.close(); await recruiter.close();
  }
  console.log(`[title row] finals x,y,width,height,heroBottom ${JSON.stringify(finals)}`);
  expect(moved).toEqual([]);
  // Same vacancy, no owner verbs: a candidate and (on phones) a recruiter of another company get exactly the visitor's hero.
  for (const size of ["1440", "390"]) expect(finals[`${size} candidate`]).toBe(finals[`${size} visitor`]);
  expect(finals["390 recruiter-other"]).toBe(finals["390 visitor"]);
});

test("first paint (server HTML + pre-paint hint, before hydration): a recruiter hint reserves the slot, a known candidate gets the visitor's hero (390)", async ({ browser, request }) => {
  // What the person sees before React hydrates and the session resolves, i.e. the state that used to shift (L11 «Salto
  // candidato»). S7: the HTML is the same for everyone and carries the hint-pending slot; the inline pre-paint script reads
  // the role hint and marks <html>, and CSS hides the slot for a visitor or a known candidate. The app's bundles are blocked,
  // so nothing hydrates (inline scripts still run).
  const signedIn = await browser.newContext();
  await signInCandidate(await signedIn.newPage(), request);
  const state = await signedIn.storageState();
  await signedIn.close();
  const withHint = (value: string | null) => state.cookies.flatMap(cookie => cookie.name !== ROLE_HINT ? [cookie] : value ? [{ ...cookie, value }] : []);
  const cases: [label: string, storageState: typeof state, hint: string][] = [
    ["visitor", { cookies: [], origins: [] }, "none"],
    // Layout only: a recruiter's hint (never an authorization input) keeps the slot reserved, as before the session resolves.
    ["reserved", { ...state, cookies: withHint("recruiter") }, "recruiter"],
    ["candidate", state, "candidate"],
    // S7: no role hint is a visitor's layout, also with a session cookie.
    ["no-hint", { ...state, cookies: withHint(null) }, "none"],
  ];
  const bottoms: Record<string, number> = {};
  for (const [label, storageState, hint] of cases) {
    const context = await browser.newContext({ viewport: PHONE, storageState });
    await context.route("**/_next/static/chunks/**", route => route.abort());
    const page = await context.newPage();
    await page.goto(`/vacantes/${OTHER_ID}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-pf-role-hint")), label).toBe(hint);
    bottoms[label] = await page.evaluate(() => Math.round(document.querySelector("article[data-slot=public-job-detail] h1")!.closest("[data-slot=card]")!.getBoundingClientRect().bottom));
    // Still the server's markup (not hydrated): the slot is in the DOM for everyone, shown only for a possible recruiter.
    await expect(page.locator("[data-owner-actions][data-role-hint-pending]"), label).toHaveCount(1);
    if (label === "reserved") await expect(page.locator("[data-owner-actions]")).toBeVisible();
    else await expect(page.locator("[data-owner-actions]"), label).toBeHidden();
    await screenshot(page, `390-candidate-detail-first-paint-${label}`);
    await context.close();
  }
  console.log(`[first paint] 390 hero bottom ${JSON.stringify(bottoms)}`);
  expect(bottoms.candidate).toBeLessThan(bottoms.reserved);
  expect(bottoms.candidate).toBe(bottoms.visitor);
  expect(bottoms["no-hint"]).toBe(bottoms.visitor);
});
