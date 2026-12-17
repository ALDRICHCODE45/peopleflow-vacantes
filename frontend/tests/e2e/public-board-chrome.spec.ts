import { expect as baseExpect, test, type APIRequestContext, type Page } from "@playwright/test";

// odd/tasks/public-board-chrome.md S1, S2, S4 against the real menus (Base UI cannot position in jsdom): the «Marca mínima»
// bar for every viewer, Escape + focus return, no sidebar or viewing-mode copy, no overflow at 390, the recruiter's
// company-session notice and the logout that keeps the vacancy. Sessions are real sign-ins against the mock Cognito and the
// fixture API (tests/fixtures/README.md «E2e stack»), as in embedded-auth.spec.ts.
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
const OTHER_ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const PASSWORD = "Mariposa!71";
const FORBIDDEN = /Vista de candidato|Estás viendo|como las ve un candidato/i;
const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };
const ROLE_HINT = "peopleflow.role-hint";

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
    await expectMenu(page, "Cuenta de Diego Ramírez Soto", ["Mi panel", "Mis postulaciones", "Guardadas", "Mi perfil", "Mis CV", "Configuración", "Tema (oscuro|claro)", "Cerrar sesión"], `${size}-candidate-menu`);
  }
  // L11: «Configuración» opens the candidate settings.
  await bar(page).getByRole("button", { name: "Cuenta de Diego Ramírez Soto", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Configuración" })).toHaveAttribute("href", "/candidato/configuracion");
  await page.keyboard.press("Escape");
  // The layout-only role hint (L11): only the role, SameSite=Lax, Path=/ (Secure only on https, this stack is http).
  const hint = (await page.context().cookies()).find(cookie => cookie.name === ROLE_HINT);
  expect(hint).toMatchObject({ value: "candidate", path: "/", sameSite: "Lax", secure: false });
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
    await expectMenu(page, "Cuenta de Mariana Ortiz", ["Mi panel", "Vacantes de mi empresa", "Publicar vacante", "Configuración", "Tema (oscuro|claro)", "Cerrar sesión"], `${size}-recruiter-menu`);
    await bar(page).getByRole("button", { name: "Cuenta de Mariana Ortiz", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Configuración" })).toHaveAttribute("href", "/empresa/configuracion");
    await page.keyboard.press("Escape");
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

// ---- Layout stability of the detail's title row (S2 «reserved while it resolves») ----

/** Records, every frame from the first paint of the h1, the title's box and the bottom of the hero card that holds the title row. */
async function sampleTitleRow(page: Page) {
  await page.addInitScript(() => {
    const samples: string[] = [];
    (window as unknown as { __titleRow: string[] }).__titleRow = samples;
    const tick = () => {
      const h1 = document.querySelector("article[data-slot=public-job-detail] h1");
      const hero = h1?.closest("[data-slot=card]");
      if (h1 && hero) {
        const a = h1.getBoundingClientRect(); const b = hero.getBoundingClientRect();
        samples.push([a.x, a.y, a.width, a.height, b.bottom].map(value => Math.round(value)).join(","));
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function distinctTitleRows(page: Page) {
  return [...new Set(await page.evaluate(() => (window as unknown as { __titleRow: string[] }).__titleRow))];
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
        await expect(bar(page).getByRole("status")).toHaveCount(0);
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
        if (rows.length !== 1) console.log(`[title row] ${size} ${who}: ${rows.join(" → ")}`);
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

test("first paint (server HTML): without the role hint a candidate still gets the reserved slot, with it the visitor's hero (390)", async ({ browser, request }) => {
  // No JS: what the person sees before the session resolves, i.e. the state that used to shift (L11 «Salto candidato»).
  const signedIn = await browser.newContext();
  await signInCandidate(await signedIn.newPage(), request);
  const state = await signedIn.storageState();
  await signedIn.close();
  const bottoms: Record<string, number> = {};
  for (const [label, keepHint] of [["before", false], ["after", true]] as const) {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: PHONE, storageState: { ...state, cookies: state.cookies.filter(cookie => keepHint || cookie.name !== ROLE_HINT) } });
    const page = await context.newPage();
    await page.goto(`/vacantes/${OTHER_ID}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    bottoms[label] = await page.evaluate(() => Math.round(document.querySelector("article[data-slot=public-job-detail] h1")!.closest("[data-slot=card]")!.getBoundingClientRect().bottom));
    await expect(page.locator("[data-owner-actions]")).toHaveCount(keepHint ? 0 : 1);
    await screenshot(page, `390-candidate-detail-first-paint-${label}`);
    await context.close();
  }
  console.log(`[first paint] candidate 390 hero bottom ${JSON.stringify(bottoms)}`);
  expect(bottoms.after).toBeLessThan(bottoms.before);
});
