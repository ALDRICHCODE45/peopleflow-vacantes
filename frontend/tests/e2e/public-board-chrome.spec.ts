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

// Not serial: every test signs in and restores the fixture by itself, so a failure retries that test and not the whole file.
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
// Below 768 px (S11) «Menú» opens the full-screen modal menu; S6's panel ("Principal (móvil)") stays for 768–1279.
const phoneMenu = (page: Page) => page.getByRole("dialog", { name: "Menú" });
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const insideViewport = (locator: Locator) => locator.evaluate(node => { const box = node.getBoundingClientRect(); return box.left >= 0 && box.right <= window.innerWidth; });

/** A vacancy below `lg` (odd/tasks/vacancy-phone.md S3): the bar carries the way back instead of the logo. */
const readingVacancy = (page: Page) => page.viewportSize()!.width < 1024 && /^\/vacantes\/[^/]+$/u.test(new URL(page.url()).pathname);

/** One bar, no sidebar, no viewing-mode copy, nothing wider than the viewport; the logo goes to the site for everyone. */
async function expectBoardChrome(page: Page) {
  await expect(page.locator("header[data-pf-board-header]")).toHaveCount(1);
  await expect(page.locator("[data-slot=sidebar], [data-slot=sidebar-wrapper]")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(FORBIDDEN);
  await expect(bar(page)).not.toContainText(/Busco empleo|Quiero contratar|Crear cuenta/);
  if (readingVacancy(page)) {
    await expect(bar(page).getByRole("link", { name: "Volver a vacantes", exact: true })).toHaveAttribute("href", "/vacantes");
    await expect(logo(page)).toHaveCount(0);
  } else {
    await expect(logo(page)).toHaveAttribute("href", MARKETING);
  }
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

/**
 * Phone (S11, below 768 px): logo · «Menú» (the theme lives in the menu). The menu is a full-screen modal dialog with the
 * site's 48 px rows Vacantes · Buscar empleo · Deja tu CV · Para empresas (L28), then «Ingresar: Candidato / Empresa» (`group`) or the account
 * rows (`Tu cuenta` + «Cerrar sesión»), and the theme; Escape returns focus to «Menú».
 */
async function expectPhoneMenu(page: Page, group: "Ingresar" | "Tu cuenta", groupItems: string[], shot?: string) {
  await expect(siteNav(page)).toBeHidden();
  await expect(slot(page)).toBeHidden();
  await expect(bar(page).getByRole("button", { name: "Cambiar tema" })).toBeHidden();
  const button = phoneMenuButton(page);
  await button.click();
  const panel = phoneMenu(page);
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("aria-modal", "true");
  const site = panel.getByRole("navigation", { name: "Sitio" });
  await expect(site.getByRole("link")).toHaveText(group === "Ingresar" ? ["Vacantes", /^Buscar empleo/, /^Deja tu CV/, "Para empresas"] : ["Vacantes", "Para empresas"]);
  await expect(site.getByRole("link", { name: "Vacantes" })).toHaveAttribute("aria-current", /page|true/);
  if (group === "Ingresar") await expect(panel.getByRole("group", { name: "Ingresar" }).getByRole("link")).toHaveText(groupItems);
  else {
    await expect(panel.getByRole("navigation", { name: "Tu cuenta" }).getByRole("link")).toHaveText(groupItems.filter(item => item !== "Cerrar sesión"));
    await expect(panel.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  }
  await expect(panel.getByRole("button", { name: "Cambiar tema" })).toBeVisible();
  expect(await insideViewport(panel)).toBe(true);
  expect(await noOverflow(page)).toBe(true);
  if (shot) await screenshot(page, shot);
  await site.getByRole("link", { name: "Para empresas" }).focus();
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
    const bar = page.getByRole("region", { name: "Postulación móvil" });
    // Phones say it in the fixed bar, in short, so nothing is pushed down when the session arrives.
    if (size === "390") await expect(bar.getByRole("button", { name: "Cambiar de cuenta" })).toBeVisible();
    else await expect(bar).toHaveCount(0);
    await expect(aside.getByRole("heading", { name: "Tu sesión es de empresa" })).toBeVisible({ visible: size !== "390" });
    await expect(page.getByRole("link", { name: /Postularme/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Editar vacante/ })).toHaveCount(0);
    if (size !== "390") await aside.scrollIntoViewIfNeeded();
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
      // A vacancy below lg starts 12 px under its flat bar (vacancy-phone S3).
      const gap = readingVacancy(page) ? 12 : (width < 768 ? 36 : 88) - (path === "/vacantes" ? 0 : 8);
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

/** Hides every published vacancy of the fixture catalog (restore each id with `visible=true`); returns the ids. */
async function hideFixtureCatalog(request: import("@playwright/test").APIRequestContext) {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const listed = await (await request.get(`${FIXTURE_API}/v2/jobs${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`)).json() as { items: Array<{ id: string }>; next_cursor: string | null };
    ids.push(...listed.items.map(item => item.id));
    cursor = listed.next_cursor;
  } while (cursor && ids.length < 500);
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) expect((await request.get(`${FIXTURE_API}/__visibility?id=${id}&visible=false`)).status()).toBe(200);
  return ids;
}

// Audit M7 / P7 (design/ui-audit/README.md #4): «con tu búsqueda» only when there is a query or a filter; an empty catalog
// nobody searched shows no count at all (the empty card says it). The fixture's /__catalog-total sends the backend's total.
test("hero count: «N vacantes publicadas» without a search, «con tu búsqueda» with one, nothing for an empty catalog", async ({ page, request }) => {
  test.skip(!ARM_FIXTURE, "Needs the fixture stack's /__catalog-total");
  const hero = page.locator("[data-jobs-total]").locator("..");
  try {
    expect((await request.get(`${FIXTURE_API}/__catalog-total?on=1`)).status()).toBe(200);
    for (const viewport of [DESKTOP, { width: 768, height: 1024 }]) {
      await page.setViewportSize(viewport);
      await page.goto("/vacantes");
      await expect(hero).toHaveText(/^\d+ vacantes publicadas$/u);
      await page.goto("/vacantes?q=react");
      await expect(hero).toHaveText(/^\d+ vacantes? con tu búsqueda$/u);
      await page.goto("/vacantes?work_mode=remote");
      await expect(hero).toHaveText(/^\d+ vacantes? con tu búsqueda$/u);
    }
    expect((await request.get(`${FIXTURE_API}/__catalog-total?on=1&empty=1`)).status()).toBe(200);
    for (const viewport of [DESKTOP, { width: 768, height: 1024 }, PHONE]) {
      await page.setViewportSize(viewport);
      await page.goto("/vacantes");
      await expect(page.getByRole("heading", { name: /Todavía no hay vacantes publicadas|Aún no hay vacantes/u })).toBeVisible();
      await expect(page.getByText(/con tu búsqueda/u)).toHaveCount(0);
      await expect(page.locator("[data-jobs-total]")).toHaveCount(0);
      await expect(page.locator("[data-jobs-count-line]")).toBeHidden();
    }
  } finally {
    await request.get(`${FIXTURE_API}/__catalog-total?on=0`);
  }
});

test("empty board: «Ir al inicio» and the outlined «Deja tu CV» (1440); «Deja tu CV» first on phones (390, S11)", async ({ page, request }) => {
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
      // S11: below 768 px «Aún no hay vacantes» with «Deja tu CV» first (primary) and «Ir al inicio» (outlined), 44 px.
      await expect(page.getByRole("heading", { name: size === "1440" ? "Todavía no hay vacantes publicadas" : "Aún no hay vacantes" })).toBeVisible();
      await sessionResolved(page);
      await expect(page.getByRole("main").getByRole("link", { name: "Ir al inicio" })).toHaveAttribute("href", MARKETING);
      const cv = page.getByRole("main").getByRole("link", { name: "Deja tu CV" });
      await expect(cv).toHaveAttribute("href", TALENT_UPLOAD);
      if (size === "1440") await expect(cv).toHaveClass(/border-border/);
      else {
        await expect(cv).toHaveClass(/bg-primary/);
        await expect(page.getByRole("main").getByRole("link")).toHaveText(["Deja tu CV", "Ir al inicio"]);
        for (const link of await page.getByRole("main").getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        // S13 (L31): the search and the chips stay visible in the empty catalog; no «0 vacantes» line on phones.
        await expect(page.locator('form[role="search"]')).toBeVisible();
        await expect(page.getByRole("group", { name: "Filtros rápidos" }).getByRole("button")).toHaveText(["Filtros", "Presencial", "Híbrido", "Remoto", "Ubicación", "Salario"]);
        await expect(page.locator("[data-jobs-count-line]")).toBeHidden();
      }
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
    // One «Ver postulantes»: in the side card on desktop, in the fixed bar on a phone (vacancy-phone S4).
    const place = size === "390" ? page.getByRole("region", { name: "Postulación móvil" }) : aside;
    await expect(place.getByRole("link", { name: "Ver postulantes" })).toHaveAttribute("href", `/empresa/vacantes/${OWN_ID}/pipeline`);
    await expect(page.getByRole("link", { name: "Ver postulantes" })).toHaveCount(1);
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
        const a = h1.getBoundingClientRect();
        // Below lg the hero has no box (`display: contents`): its header (company, title, owner verbs) is the block that is
        // measured. The pay and, for a recruiter of another company, the company-session notice come after it.
        const block = getComputedStyle(hero).display === "contents" ? hero.querySelector(":scope > [data-slot=card-header]")! : hero;
        const heroEnd = block.getBoundingClientRect().bottom;
        // The parser has moved past the hero (its next sibling exists) or the whole document is parsed.
        const parsed = hero.nextElementSibling !== null || document.readyState !== "loading";
        // Likewise the title is painted only once its text has arrived: the parser has moved past the h1's title box.
        const titleParsed = parsed || h1.parentElement?.nextElementSibling != null;
        const title = [a.x, a.y, a.width, a.height].map(value => Math.round(value)).join(",");
        const row = parsed ? `${title},${Math.round(heroEnd)}` : `${title},(streaming)`;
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
        if (who === "recruiter-other") await expect(size === "390" ? page.getByRole("button", { name: "Cambiar de cuenta" }) : page.getByRole("heading", { name: "Tu sesión es de empresa" })).toBeVisible();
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
        // Width is left out: until the actions beside it are parsed the title's box spans the row, and its left-aligned text
        // stays put (a different wrap would change the height).
        const place = (title: string) => { const [x, y, , height] = title.split(","); return `${x},${y},${height}`; };
        const places = new Set([...titles].map(place));
        if (early.some(title => !places.has(place(title)))) moved.push(`${size} ${who} while streaming: ${early.join(" → ")} then ${[...titles].join(" → ")}`);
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
  // A measured hero, never an empty box: it holds its title.
  for (const [who, row] of Object.entries(finals)) { const [, y, , height, end] = row.split(",").map(Number); expect(end, who).toBeGreaterThanOrEqual(y! + height!); }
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
  // On a phone the hero has no box of its own; it ends where the section tabs start.
  const bottoms: Record<string, number> = {};
  for (const [label, storageState, hint] of cases) {
    const context = await browser.newContext({ viewport: PHONE, storageState });
    await context.route("**/_next/static/chunks/**", route => route.abort());
    const page = await context.newPage();
    await page.goto(`/vacantes/${OTHER_ID}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-pf-role-hint")), label).toBe(hint);
    bottoms[label] = await page.evaluate(() => Math.round(document.querySelector("article[data-slot=public-job-detail] .pf-job-section-nav")!.getBoundingClientRect().top));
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

// ---- S10 board signature: the unboxed hero over React Bits «Side Rays» (artboard design/board-signature/04-side-rays.html) ----
//
// The rays are client-only WebGL2 (headless Chromium draws them through SwiftShader). PLAYWRIGHT_S10_SHOTS_DIR, when set,
// receives the comparison set (dark/light 1440, dark 390, reduced motion); PLAYWRIGHT_S10_REPORT=1 prints the measurements.

const S10_SHOTS = process.env.PLAYWRIGHT_S10_SHOTS_DIR;
const S10_REPORT = Boolean(process.env.PLAYWRIGHT_S10_REPORT);
type S10Case = { theme: "dark" | "light"; viewport: { width: number; height: number }; reduced?: boolean; text?: number };

/** A fresh context with the app's persisted theme, the motion setting, and counters for animation frames and GL draws. */
async function s10Page(browser: import("@playwright/test").Browser, { theme, viewport, reduced = false, text = 100 }: S10Case) {
  const context = await browser.newContext({ viewport, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await context.newPage();
  await page.addInitScript(value => {
    localStorage.setItem("pf-theme", value);
    const w = window as unknown as { __raf: number; __draws: number; __drawsOn: Map<unknown, number> };
    w.__raf = 0;
    w.__draws = 0;
    // Per canvas: `next dev` runs effects twice (StrictMode), so a first, discarded context draws too.
    w.__drawsOn = new Map();
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { w.__raf += 1; return raf(callback); };
    const draw = WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays = function (...args) { w.__draws += 1; w.__drawsOn.set(this.canvas, (w.__drawsOn.get(this.canvas) ?? 0) + 1); return draw.apply(this, args); };
  }, theme);
  // Root text size in % (Android large text = 115), applied before first paint.
  if (text !== 100) await page.addInitScript(size => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = `${size}%`; }); }, text);
  return { context, page };
}

const rays = (page: Page) => page.locator("[data-board-rays]");

/** Opens the board (with a count) and waits until the rays are drawing (live) or still (reduced) and the intro reveal (1.6 s) is over. */
// The fixture's paged catalog is the search that answers with a total, so the hero shows its count.
const S10_BOARD = "/vacantes?q=catalogo-paginado";
async function openBoardWithRays(page: Page, reduced = false, path = S10_BOARD) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await sessionResolved(page);
  await expect(rays(page).locator("[data-state]")).toHaveAttribute("data-state", reduced ? "static" : "live");
  await expect(rays(page).locator("canvas")).toHaveCount(1);
  await page.waitForTimeout(reduced ? 300 : 2000);
}

/** Animation frames and GL draws per second over `ms`. */
async function rates(page: Page, ms = 2000) {
  const start = await page.evaluate(() => { const w = window as unknown as { __raf: number; __draws: number }; return { raf: w.__raf, draws: w.__draws, t: performance.now() }; });
  await page.waitForTimeout(ms);
  const end = await page.evaluate(() => { const w = window as unknown as { __raf: number; __draws: number }; return { raf: w.__raf, draws: w.__draws, t: performance.now() }; });
  const seconds = (end.t - start.t) / 1000;
  return { rafPerSecond: Number(((end.raf - start.raf) / seconds).toFixed(1)), drawsPerSecond: Number(((end.draws - start.draws) / seconds).toFixed(1)) };
}

/** Boxes of everything the hero and the frame put on screen, in document coordinates. */
async function heroBoxes(page: Page) {
  return page.evaluate(() => {
    const box = (node: Element | null) => { if (!node) return null; const r = node.getBoundingClientRect(); return [r.left, r.top + window.scrollY, r.width, r.height].map(v => Math.round(v * 10) / 10).join(","); };
    const hero = document.querySelector("#jobs-title")!.closest("section")!;
    return {
      capsule: box(document.querySelector("[data-pf-board-capsule]")), eyebrow: box(hero.querySelector("p")), h1: box(document.querySelector("h1")),
      form: box(document.querySelector('form[role="search"]')), count: box(document.querySelector("[data-jobs-total]")?.parentElement ?? null),
      toolbar: box(document.querySelector('[role="toolbar"][aria-label="Filtros"]')), firstCard: box(document.querySelector('ul[aria-label="Listado de vacantes"] > li')),
      page: `${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight}`,
    };
  });
}

test("S10 hero: unboxed display hero over the rays; the rays change no box, title row stable, no overflow, S8 width (1440, 390)", async ({ browser }) => {
  const report: Record<string, unknown> = {};
  for (const viewport of [DESKTOP, PHONE]) {
    const { context, page } = await s10Page(browser, { theme: "dark", viewport });
    // Every frame from the first paint of the title: the title row's boxes (h1, form, count).
    await page.addInitScript(() => {
      const rows: string[] = [];
      (window as unknown as { __heroRow: string[] }).__heroRow = rows;
      const tick = () => {
        const h1 = document.querySelector("#jobs-title");
        const count = document.querySelector("[data-jobs-total]");
        const form = document.querySelector('form[role="search"]');
        if (h1 && count && form && document.readyState !== "loading") rows.push([h1, form, count].map(node => { const r = node.getBoundingClientRect(); return [r.left, r.top + window.scrollY, r.width, r.height].map(Math.round).join(","); }).join(" "));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await openBoardWithRays(page);
    const size = String(viewport.width);
    const rows = [...new Set(await page.evaluate(() => (window as unknown as { __heroRow: string[] }).__heroRow))];
    expect(rows, `${size} title row ${rows.join(" → ")}`).toHaveLength(1);

    // Hero structure and type (artboard: 64 / 40 px display, mono eyebrow, violet «trabajo.»).
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Encuentra tu próximo trabajo.");
    const type = await page.evaluate(() => {
      const h1 = document.querySelector("#jobs-title")!;
      const style = getComputedStyle(h1);
      const accent = getComputedStyle(h1.querySelector("span")!);
      const eyebrow = getComputedStyle(h1.closest("section")!.querySelector("p")!);
      return { size: style.fontSize, weight: style.fontWeight, accent: accent.color, brand: getComputedStyle(document.documentElement).getPropertyValue("--pf-text-brand").trim(), eyebrowFont: eyebrow.fontFamily, eyebrowCase: eyebrow.textTransform };
    });
    // S13 (L31): a 34 px display h1 on phones, with the eyebrow and the subtitle (S11's one 24 px line is gone).
    expect(type.size).toBe(viewport === DESKTOP ? "64px" : "34px");
    expect(type.weight).toBe("650");
    // Dark theme: the site's --pf-text-brand (marketing tokens.css), rgb(192 132 252) (a production build minifies it to hex).
    expect(type.brand).toMatch(/^(rgb\(192 132 252\)|#c084fc)$/i);
    expect(type.accent).toBe("rgb(192, 132, 252)");
    expect(type.eyebrowFont).toMatch(/mono/i);
    expect(type.eyebrowCase).toBe("uppercase");
    await expect(page.locator("section[aria-labelledby=jobs-title]").getByText("Bolsa de trabajo")).toBeVisible();
    await expect(page.getByText("Busca por puesto y lugar; afina con los filtros de abajo.")).toBeVisible();

    // The layer: from the page's top-left across the viewport, absolutely positioned, decorative, faded before the filters.
    const layer = await rays(page).evaluate(node => {
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const toolbar = document.querySelector('[role="toolbar"][aria-label="Filtros"]')!.getBoundingClientRect();
      return { x: r.left, y: r.top + window.scrollY, width: r.width, height: r.height, viewport: document.documentElement.clientWidth, position: style.position, pointer: style.pointerEvents,
        hidden: node.getAttribute("aria-hidden"), mask: style.maskImage || style.webkitMaskImage, toolbarTop: toolbar.top + window.scrollY };
    });
    expect(layer).toMatchObject({ x: 0, y: 0, width: layer.viewport, position: "absolute", pointer: "none", hidden: "true" });
    expect(layer.mask).toMatch(/linear-gradient/);
    // Ends (fully faded) above the filter row; on phones (S11, S12) by the count row, above the first result.
    if (viewport === DESKTOP) expect(layer.height).toBeLessThanOrEqual(layer.toolbarTop);
    else expect(layer.height).toBeLessThanOrEqual(await page.locator('ul[aria-label="Listado de vacantes"] > li').first().evaluate(node => Math.round(node.getBoundingClientRect().top + window.scrollY)));

    // No layout shift from the effect: every box is the same with the layer taken out of rendering.
    const withRays = await heroBoxes(page);
    await rays(page).evaluate(node => { (node as HTMLElement).style.display = "none"; });
    const withoutRays = await heroBoxes(page);
    await rays(page).evaluate(node => { (node as HTMLElement).style.display = ""; });
    expect(withoutRays).toEqual(withRays);
    expect(await noOverflow(page)).toBe(true);

    // S8: the hero sits in the 1216 px content column inside 32 px gutters (20 px on phones); on desktop the floating search
    // spans the column, on phones its sticky strip bleeds to the screen edges.
    const width = viewport.width;
    const content = Math.min(1216, width - (width < 640 ? 40 : 64));
    const gutter = (width - content) / 2;
    const columns = await page.evaluate(() => {
      const box = (node: Element) => { const r = node.getBoundingClientRect(); return [r.left, r.right]; };
      const form = document.querySelector('form[role="search"]')!;
      return { eyebrow: box(document.querySelector("#jobs-title")!.closest("section")!.querySelector("p")!), h1: box(document.querySelector("#jobs-title")!), strip: box(form.parentElement!), form: box(form), capsule: box(document.querySelector("[data-pf-board-capsule]")!) };
    });
    if (viewport === DESKTOP) expect(Math.abs(columns.eyebrow[0] - gutter)).toBeLessThanOrEqual(1);
    expect(Math.abs(columns.h1[0] - gutter)).toBeLessThanOrEqual(1);
    expect(columns.h1[1]).toBeLessThanOrEqual(width - gutter + 1);
    expect(Math.abs(columns.capsule[0] - gutter)).toBeLessThanOrEqual(1);
    if (viewport === DESKTOP) {
      expect(columns.form.map(Math.round)).toEqual([gutter, width - gutter]);
    } else {
      expect(columns.strip.map(Math.round)).toEqual([0, width]);
      // At rest the strip is see-through (the rays run behind it); it gets its background once it sticks.
      const rest = await page.locator('form[role="search"]').evaluate(form => getComputedStyle(form.parentElement!).backgroundColor);
      expect(rest).toBe("rgba(0, 0, 0, 0)");
      await page.mouse.wheel(0, 900);
      await expect.poll(() => page.locator('form[role="search"]').evaluate(form => form.parentElement!.hasAttribute("data-stuck"))).toBe(true);
      expect(await page.locator('form[role="search"]').evaluate(form => getComputedStyle(form.parentElement!).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
      // S11: it hides while scrolling down and comes back at the top going up (public-board-mobile.spec.ts).
      await page.mouse.wheel(0, -100);
      await expect.poll(() => page.locator('form[role="search"]').evaluate(form => Math.round(form.parentElement!.getBoundingClientRect().top))).toBe(0);
    }
    report[size] = { rows, boxes: withRays, layer };
    await context.close();
  }
  if (S10_REPORT) console.log(`[S10 layout] ${JSON.stringify(report, null, 1)}`);
});

/**
 * WCAG contrast of the hero's text over what is really painted under it: the text is made transparent, the page is
 * captured, and every pixel under each text box is compared with the text's colour (the worst pixel counts). Sampled at
 * three moments, since the rays move.
 */
async function heroContrast(page: Page) {
  const targets = await page.evaluate(() => {
    const h1 = document.querySelector("#jobs-title")!;
    const hero = h1.closest("section")!;
    const rectsOf = (node: Node) => { const range = document.createRange(); range.selectNodeContents(node); return [...range.getClientRects()].map(r => [r.left, r.top, r.width, r.height]); };
    const ink = (node: Element) => getComputedStyle(node).color;
    const accent = h1.querySelector("span")!;
    const count = document.querySelector("[data-jobs-total]")!.parentElement!;
    // Phones (S11/S12): the count line under the chips and the search's typed text, over the rays' fading tail.
    const phoneCount = document.querySelector("[data-jobs-count-line]")!;
    const search = document.querySelector<HTMLInputElement>("#jobs-search")!;
    const boxOf = (node: Element) => { const r = node.getBoundingClientRect(); return r.width && r.height ? [[r.left, r.top, r.width, r.height]] : []; };
    return [
      { name: "headline", large: true, color: ink(h1), rects: rectsOf(h1.firstChild!) },
      { name: "headline «trabajo.»", large: true, color: ink(accent), rects: rectsOf(accent) },
      { name: "eyebrow", large: false, color: ink(hero.querySelector("p")!), rects: rectsOf(hero.querySelector("p")!) },
      { name: "subtitle", large: false, color: ink(h1.nextElementSibling!), rects: rectsOf(h1.nextElementSibling!) },
      { name: "count", large: false, color: ink(count), rects: rectsOf(count.lastChild!) },
      { name: "phone count", large: false, color: ink(phoneCount), rects: getComputedStyle(phoneCount).display === "none" ? [] : rectsOf(phoneCount.lastChild!) },
      { name: "search text", large: false, color: ink(search), rects: search.value ? boxOf(search) : [] },
    ];
  });
  const style = await page.addStyleTag({ content: "#jobs-title, #jobs-title *, #jobs-title ~ p, section[aria-labelledby=jobs-title] > div > p, section[aria-labelledby=jobs-title] > p, section[aria-labelledby=jobs-title] > p *, [data-jobs-count-line], [data-jobs-count-line] *, #jobs-search { color: transparent !important; -webkit-text-fill-color: transparent !important; caret-color: transparent !important; }" });
  const worst: Record<string, number> = {};
  try {
    for (let moment = 0; moment < 3; moment += 1) {
      if (moment) await page.waitForTimeout(700);
      const png = (await page.screenshot()).toString("base64");
      const measured = await page.evaluate(async ({ png, targets }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width; canvas.height = image.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const rgbOf = (color: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
        const luminance = ([r, g, b]: number[]) => { const c = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b); };
        const inks = targets.map(target => rgbOf(target.color));
        ctx.drawImage(image, 0, 0);
        const ratio = image.width / window.innerWidth;
        return targets.map((target, index) => {
          const text = luminance(inks[index]);
          let min = Infinity;
          for (const [x, y, w, h] of target.rects) {
            const data = ctx.getImageData(Math.round(x * ratio), Math.round(y * ratio), Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio))).data;
            for (let i = 0; i < data.length; i += 4) {
              const bg = luminance([data[i], data[i + 1], data[i + 2]]);
              min = Math.min(min, (Math.max(text, bg) + 0.05) / (Math.min(text, bg) + 0.05));
            }
          }
          return [target.name, Number(min.toFixed(2))] as const;
        });
      }, { png, targets });
      for (const [name, ratio] of measured) worst[name] = Math.min(worst[name] ?? Infinity, ratio);
    }
  } finally {
    await style.evaluate(node => (node as Element).remove());
  }
  return { worst, large: targets.filter(target => target.large).map(target => target.name) };
}

test("S10 contrast: the hero's text over the rays keeps AA (headline ≥ 3:1 large, the rest ≥ 4.5:1; dark/light 1440, 390 and 360 @115 %)", async ({ browser }) => {
  const report: Record<string, Record<string, number>> = {};
  for (const scenario of [{ theme: "dark", viewport: DESKTOP }, { theme: "light", viewport: DESKTOP }, { theme: "dark", viewport: PHONE }, { theme: "light", viewport: PHONE },
    { theme: "light", viewport: { width: 360, height: 800 }, text: 115 }, { theme: "dark", viewport: { width: 360, height: 800 }, text: 115 }] as S10Case[]) {
    const { context, page } = await s10Page(browser, scenario);
    await openBoardWithRays(page);
    const { worst, large } = await heroContrast(page);
    const label = `${scenario.theme} ${scenario.viewport.width}${scenario.text ? ` @${scenario.text} %` : ""}`;
    report[label] = worst;
    for (const [name, ratio] of Object.entries(worst)) if (Number.isFinite(ratio)) expect(ratio, `${label} ${name}`).toBeGreaterThanOrEqual(large.includes(name) ? 3 : 4.5);
    await context.close();
  }
  console.log(`[S10 contrast] worst pixel per text ${JSON.stringify(report)}`);
});

/**
 * S12 (L30): the rays never end in a hard line. The layer's mask alone is measured: the canvas and everything else hidden,
 * the layer filled black over the page background, one CSS pixel per row. A linear ramp under bright rays creases where it
 * starts (its slope jumps from 0 to 1/band); the eased band changes slope gently and reaches 0 at the layer's bottom.
 */
type S12State = "results" | "no results" | "empty catalog";

/** The rays layer's mask on the open board: geometry, and alpha per CSS row (the canvas and the page hidden, the layer black). */
async function s12Fade(page: Page) {
  const layer = await rays(page).evaluate(node => {
    const style = (node as HTMLElement).style;
    const first = document.querySelector('ul[aria-label="Listado de vacantes"] > li, [data-slot="card"]')?.getBoundingClientRect();
    return { height: node.getBoundingClientRect().height, from: parseFloat(style.getPropertyValue("--pf-rays-fade-from")), to: parseFloat(style.getPropertyValue("--pf-rays-fade-to")),
      titleBottom: document.querySelector("#jobs-title")!.getBoundingClientRect().bottom + window.scrollY, firstTop: first ? first.top + window.scrollY : null };
  });
  const style = await page.addStyleTag({ content: "body * { visibility: hidden !important; } [data-board-rays] { visibility: visible !important; background: #000 !important; }" });
  const png = (await page.screenshot({ scale: "css" })).toString("base64");
  await style.evaluate(node => (node as Element).remove());
  const alpha = await page.evaluate(async ({ png, rows }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    const column = ctx.getImageData(image.width - 8, 0, 1, rows).data;
    const background = column[(rows - 1) * 4 + 1]!;
    // Black over the page background: what is left of the background's green channel is 1 − mask alpha.
    return Array.from({ length: rows }, (_, y) => 1 - column[y * 4 + 1]! / background);
  }, { png, rows: Math.round(layer.height) + 8 });
  const span = 8;
  let crease = 0;
  for (let y = 0; y + 2 * span < alpha.length; y += 1) {
    const before = (alpha[y]! - alpha[y + span]!) / span;
    const after = (alpha[y + span]! - alpha[y + 2 * span]!) / span;
    crease = Math.max(crease, Math.abs(after - before));
  }
  return { layer, alpha, crease };
}

/**
 * S12 (L30): the rays never end in a hard line and never collapse. The layer's mask alone is measured: the canvas and
 * everything else hidden, the layer filled black over the page background, one CSS pixel per row. A linear ramp under
 * bright rays creases where it starts (its slope jumps from 0 to 1/band); the eased band changes slope gently and reaches 0
 * at the layer's bottom. Phones are checked in every state: results, no results with a search, and the empty catalog
 * (no count row, the count hidden: the layer used to end at its top pixel, before that 1 px under the title).
 */
test("S12 rays fade: an eased band over the layer's last 60 % (phones) / 40 %, no crease, never collapsed (390 results / no results / empty catalog, 768, 1440)", async ({ browser, request }) => {
  const report: Record<string, unknown> = {};
  const cases: [string, { width: number; height: number }, S12State][] = [
    ["390 results", PHONE, "results"], ["390 no results", PHONE, "no results"], ["390 empty catalog", PHONE, "empty catalog"],
    ["768 results", { width: 768, height: 1024 }, "results"], ["1440 results", DESKTOP, "results"],
  ];
  for (const [label, viewport, state] of cases) {
    if (state === "empty catalog" && !ARM_FIXTURE) continue;
    const ids = state === "empty catalog" ? await hideFixtureCatalog(request) : [];
    try {
      const { context, page } = await s10Page(browser, { theme: "light", viewport, reduced: true });
      await openBoardWithRays(page, true, state === "results" ? S10_BOARD : state === "no results" ? "/vacantes?q=empty" : "/vacantes");
      if (state === "empty catalog") await expect(page.getByRole("heading", { name: "Aún no hay vacantes" })).toBeVisible();
      if (state === "no results") await expect(page.getByRole("main").getByRole("heading", { name: "Sin resultados" })).toBeVisible();
      const { layer, alpha, crease } = await s12Fade(page);
      const phone = viewport === PHONE;
      expect(layer.to).toBe(layer.height);
      expect(layer.to - layer.from).toBeGreaterThanOrEqual(Math.floor(layer.height * (phone ? 0.6 : 0.4)));
      // Never collapsed: on phones the layer reaches at least 150 px under the title, and its top is fully opaque.
      if (phone) expect(layer.height, `${label} height`).toBeGreaterThanOrEqual(Math.floor(layer.titleBottom) + 150);
      expect(alpha[10], `${label} top`).toBeGreaterThanOrEqual(0.97);
      if (phone && state === "results") expect(layer.height).toBeLessThanOrEqual(layer.firstTop!);
      const last = Math.round(layer.height) - 1;
      report[label] = { ...layer, crease: Number(crease.toFixed(4)), aboveBand: Number(alpha[Math.max(0, Math.round(layer.from) - 2)]!.toFixed(3)), lastRow: Number(alpha[last]!.toFixed(3)) };
      expect(alpha[Math.max(0, Math.round(layer.from) - 2)]).toBeGreaterThanOrEqual(0.97);
      expect(alpha[last]).toBeLessThanOrEqual(0.01);
      expect(alpha.slice(last + 1).every(value => Math.abs(value) <= 0.01)).toBe(true);
      // A linear ramp over the old ≈ 125–140 px steps creases by ≈ 0.007–0.008 per row; the eased band stays well under.
      expect(crease, `${label} crease`).toBeLessThanOrEqual(0.0045);
      await context.close();
    } finally {
      for (const id of ids) await request.get(`${FIXTURE_API}/__visibility?id=${id}&visible=true`);
    }
  }
  console.log(`[S12 fade] ${JSON.stringify(report)}`);
});

test("S10 motion budget: ≤ 30 frames a second, nothing with reduced motion or off-screen; theme change repaints without remount", async ({ browser }) => {
  const report: Record<string, unknown> = {};
  // Live, at the top of the page.
  {
    const { context, page } = await s10Page(browser, { theme: "dark", viewport: DESKTOP });
    await openBoardWithRays(page);
    report.live = await rates(page);
    // A theme change swaps the colours in place: same canvas, still live.
    const canvas = await rays(page).locator("canvas").elementHandle();
    await page.getByRole("button", { name: "Cambiar tema" }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(false);
    await page.waitForTimeout(600);
    expect(await rays(page).locator("canvas").evaluate((node, before) => node === before, canvas)).toBe(true);
    await expect(rays(page).locator("[data-state]")).toHaveAttribute("data-state", "live");
    // Scrolled away: the hero (and the layer) are off-screen.
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    report.offscreen = await rates(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    report.back = await rates(page, 1000);
    await context.close();
  }
  // Reduced motion: one still frame, no loop.
  {
    const { context, page } = await s10Page(browser, { theme: "dark", viewport: DESKTOP, reduced: true });
    await openBoardWithRays(page, true);
    report.reduced = { ...(await rates(page)), drawsOnCanvas: await page.evaluate(() => (window as unknown as { __drawsOn: Map<unknown, number> }).__drawsOn.get(document.querySelector("[data-board-rays] canvas")) ?? 0) };
    await context.close();
  }
  console.log(`[S10 rAF] ${JSON.stringify(report)}`);
  const { live, offscreen, back, reduced } = report as Record<string, { rafPerSecond: number; drawsPerSecond: number; drawsOnCanvas?: number }>;
  expect(live.drawsPerSecond).toBeGreaterThan(5);
  expect(live.drawsPerSecond).toBeLessThanOrEqual(31);
  expect(live.rafPerSecond).toBeLessThanOrEqual(35);
  expect(offscreen.drawsPerSecond).toBe(0);
  expect(offscreen.rafPerSecond).toBeLessThanOrEqual(1);
  expect(back.drawsPerSecond).toBeGreaterThan(5);
  expect(reduced.drawsPerSecond).toBe(0);
  expect(reduced.rafPerSecond).toBeLessThanOrEqual(1);
  // One still frame on the canvas the page shows.
  expect(reduced.drawsOnCanvas).toBe(1);
});

test("S10 screenshots: dark and light 1440, dark 390, reduced motion (comparison with the artboard)", async ({ browser }) => {
  test.skip(!S10_SHOTS, "set PLAYWRIGHT_S10_SHOTS_DIR");
  const cases: [string, S10Case][] = [
    ["app-1440-dark", { theme: "dark", viewport: DESKTOP }],
    ["app-1440-light", { theme: "light", viewport: DESKTOP }],
    ["app-390-dark", { theme: "dark", viewport: PHONE }],
    ["app-1440-dark-reduced", { theme: "dark", viewport: DESKTOP, reduced: true }],
    ["app-390-dark-reduced", { theme: "dark", viewport: PHONE, reduced: true }],
  ];
  for (const [name, scenario] of cases) {
    const { context, page } = await s10Page(browser, scenario);
    await openBoardWithRays(page, scenario.reduced);
    await page.screenshot({ path: `${S10_SHOTS}/${name}.png` });
    await page.screenshot({ path: `${S10_SHOTS}/${name}-full.png`, fullPage: true });
    await context.close();
  }
});
