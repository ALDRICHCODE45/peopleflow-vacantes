import { expect as baseExpect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";

// Usability fixes from the UI audit (odd/tasks/ui-audit-fixes.md S7, design/ui-audit/README.md #5, #7, #8) in the employer
// panel. Sessions are real sign-ins against the mock Cognito and the fixture API (tests/fixtures/README.md «E2e stack»),
// as in public-board-chrome.spec.ts: a fresh owner with a fresh company per test.

const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const PASSWORD = "Mariposa!71";
const ON_FIXTURE_STACK = !process.env.PLAYWRIGHT_APP_ORIGIN;

test.describe.configure({ mode: "serial" });
// Dev-mode first compiles of the auth and panel routes are slow; the checks themselves are short.
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

let sequence = 0;
const uniqueEmail = (label: string) => `${label}.${Date.now().toString(36)}${(sequence += 1)}@e2e.peopleflow.test`;
const uniqueRfc = () => `${Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("")}200101${String(Math.floor(Math.random() * 900) + 100)}`;

async function signInOwner(page: Page, request: APIRequestContext) {
  const email = uniqueEmail("mariana");
  expect((await request.post(`${COGNITO}/__cognito/users`, { data: { email, password: PASSWORD, name: "Mariana Ortiz" } })).status()).toBe(201);
  await page.goto("/empresa/login");
  await page.getByLabel("Correo corporativo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page.waitForURL("**/empresa/registro/empresa**");
  await page.getByLabel("Nombre comercial").fill("Grupo Altavista");
  await page.getByLabel("RFC").fill(uniqueRfc());
  await page.getByRole("combobox", { name: "Industria", exact: true }).click();
  await page.getByRole("option", { name: "Tecnología", exact: true }).click();
  await page.getByRole("button", { name: "Crear empresa" }).click();
  await page.waitForURL("**/empresa/dashboard**");
}

/** The focused element, and whether the sticky save bar paints over its top, middle or bottom edge (WCAG 2.4.11). */
const focusedUnderBar = (page: Page) => page.evaluate(() => {
  const element = document.activeElement;
  if (!element || element === document.body || element.closest("[data-pf-draft-save-bar]")) return null;
  const box = element.getBoundingClientRect();
  if (!box.height) return null;
  // A box taller than the visible area (a tab panel) can only show its top.
  const ys = box.height > innerHeight * 0.6 ? [Math.max(box.top + 2, 2)] : [box.top + 2, (box.top + box.bottom) / 2, box.bottom - 2];
  const covered = ys.some(y => {
    const top = document.elementFromPoint(box.left + box.width / 2, y);
    return Boolean(top && top !== element && !element.contains(top) && top.closest("[data-pf-draft-save-bar]"));
  });
  return { name: (element.getAttribute("aria-label") || element.id || element.textContent || "").trim().slice(0, 40), covered };
});

// Audit A3 (README #5): 4 tab stops of the first section were under the bar at 390 px (19 over the five sections).
test("draft editor: no keyboard stop of any section lands under the sticky save bar (390, 360 at 115 % text)", async ({ page, request }) => {
  test.skip(!ON_FIXTURE_STACK, "Signs in against the mock Cognito of the fixture stack");
  await signInOwner(page, request);
  for (const { viewport, text } of [{ viewport: { width: 390, height: 844 }, text: false }, { viewport: { width: 360, height: 780 }, text: true }]) {
    await page.setViewportSize(viewport);
    await page.goto("/empresa/vacantes/borradores/nuevo");
    await expect(page.getByRole("textbox", { name: "Título" })).toBeVisible();
    if (text) await page.addStyleTag({ content: "html { font-size: 115% !important; }" });
    const covered: string[] = [];
    for (let section = 0; section < 5; section += 1) {
      await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
      for (let stop = 0; stop < 60; stop += 1) {
        await page.keyboard.press("Tab");
        const focused = await focusedUnderBar(page);
        if (focused?.covered) covered.push(`${section + 1}: ${focused.name}`);
      }
      const next = page.getByRole("button", { name: "Siguiente sección" });
      if (!(await next.count())) break;
      await next.click();
    }
    expect(covered, `${viewport.width} px${text ? " at 115 %" : ""}`).toEqual([]);
    // Large text on a narrow phone: both actions stay inside the bar (they wrap instead of overflowing it).
    const bar = page.locator("[data-pf-draft-save-bar]");
    const barBox = (await bar.boundingBox())!;
    for (const name of ["Guardar borrador", "Publicar vacante"]) {
      const box = (await bar.getByRole("button", { name }).boundingBox())!;
      expect(box.x + box.width, name).toBeLessThanOrEqual(barBox.x + barBox.width);
    }
  }
});

// The space was only measured on load and on focus: after a rotation it kept the height of the previous orientation.
test("draft editor: the space kept for the save bar follows its height when the phone rotates", async ({ page, request }) => {
  test.skip(!ON_FIXTURE_STACK, "Signs in against the mock Cognito of the fixture stack");
  await signInOwner(page, request);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/empresa/vacantes/borradores/nuevo");
  await expect(page.getByRole("textbox", { name: "Título" })).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 115% !important; }" });
  const bar = page.locator("[data-pf-draft-save-bar]");
  const measure = () => bar.evaluate(element => ({
    height: Math.ceil(element.getBoundingClientRect().height),
    space: Number.parseFloat(element.closest("form")!.style.getPropertyValue("--pf-draft-bar-space")),
  }));
  // 32 px: the bar's offset from the edge plus the air above it.
  const inStep = () => expect.poll(async () => { const { height, space } = await measure(); return space - height; }).toBe(32);
  await inStep();
  const portrait = await measure();
  await page.screenshot({ path: test.info().outputPath("save-bar-portrait.png") });
  await page.setViewportSize({ width: 740, height: 360 });
  await expect.poll(async () => (await measure()).height, "the bar needs fewer rows in landscape").toBeLessThan(portrait.height);
  await inStep();
  await page.screenshot({ path: test.info().outputPath("save-bar-landscape.png") });
  await page.setViewportSize({ width: 360, height: 740 });
  await expect.poll(async () => (await measure()).height).toBe(portrait.height);
  await inStep();
});

// Audit M2 (README #7): «Métricas» and «Auditoría» were added to an owner's sidebar after it was painted, and the account
// read «Mi cuenta» first. Every frame of a full load is recorded: the first list of destinations is already the final one,
// and the reserved rows sit exactly where the real rows land.
test("sidebar: an owner's navigation is painted once, complete, in the rows reserved for it (1440, and 115 % text)", async ({ page, request }) => {
  test.skip(!ON_FIXTURE_STACK, "Signs in against the mock Cognito of the fixture stack");
  await signInOwner(page, request);
  await page.addInitScript(() => {
    const frames: { links: string[]; rows: string[]; skeleton: boolean; account: string }[] = [];
    (window as unknown as { __navFrames: typeof frames }).__navFrames = frames;
    let last = "";
    const tick = () => {
      const content = document.querySelector("[data-sidebar=content]");
      if (content) {
        const skeleton = Boolean(content.querySelector("[data-pf-nav-skeleton]"));
        const links = [...content.querySelectorAll("a[data-sidebar=menu-button]")].map(link => link.textContent!.trim());
        const rows = [...content.querySelectorAll("[data-sidebar=menu-button]")].map(row => `${Math.round(row.getBoundingClientRect().top)}`);
        const account = document.querySelector("[data-sidebar=footer]")?.textContent?.trim() ?? "";
        const key = JSON.stringify([links, rows, skeleton, account]);
        if (key !== last) { last = key; frames.push({ links, rows, skeleton, account }); }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  for (const text of [false, true]) {
    if (text) await page.route(url => url.pathname === "/empresa/equipo", async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace("<head>", "<head><style>html { font-size: 115% !important; }</style>") });
    });
    await page.goto("/empresa/equipo");
    await expect(page.getByRole("link", { name: "Auditoría" })).toBeVisible();
    const frames = await page.evaluate(() => (window as unknown as { __navFrames: { links: string[]; rows: string[]; skeleton: boolean; account: string }[] }).__navFrames);
    const painted = frames.filter(frame => frame.links.length > 0);
    const final = ["Dashboard", "Vacantes", "Base de talento", "Equipo", "Sitio de empleo", "Configuración", "Métricas", "Auditoría"];
    expect(painted.map(frame => frame.links), text ? "115 %" : "100 %").toEqual(painted.map(() => final));
    const reserved = frames.find(frame => frame.skeleton);
    if (reserved) expect(reserved.rows, "reserved rows land where the real rows do").toEqual(painted.at(-1)!.rows);
    expect(frames.some(frame => frame.account.includes("Mi cuenta"))).toBe(false);
  }
  // A prefetch still being fetched here would fail the next test with "route.fetch: Test ended".
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

/** The choices of a segmented control that leave its frame, its card or the screen, or whose text does not fit. */
const choicesOutside = (group: Locator) => group.evaluate(element => {
  const frame = element.getBoundingClientRect();
  const card = element.closest("[data-slot=card]")?.getBoundingClientRect();
  const right = Math.min(frame.right, card?.right ?? innerWidth, innerWidth) + 0.5;
  return Array.from(element.querySelectorAll("button")).filter(button => {
    const box = button.getBoundingClientRect();
    return box.right > right || box.bottom > frame.bottom + 0.5 || button.scrollWidth > button.clientWidth + 1;
  }).map(button => button.textContent);
});

const rowsOf = (group: Locator) => group.evaluate(element => new Set(Array.from(element.querySelectorAll("button")).map(button => Math.round(button.getBoundingClientRect().top))).size);

// Seen in the 360 px / 115 % screenshots: the last date choice of the audit log ran past the edge of its card.
test("audit log: every date choice stays inside its control and the screen (390, 360 at 115 % text)", async ({ page, request }) => {
  test.skip(!ON_FIXTURE_STACK, "Signs in against the mock Cognito of the fixture stack");
  await signInOwner(page, request);
  for (const { viewport, text } of [{ viewport: { width: 390, height: 844 }, text: false }, { viewport: { width: 360, height: 780 }, text: true }]) {
    await page.setViewportSize(viewport);
    await page.goto("/empresa/auditoria");
    const label = `${viewport.width} px${text ? " at 115 %" : ""}`;
    const filter = page.getByRole("group", { name: "Rango de fechas" });
    await expect(filter).toBeVisible();
    if (text) await page.addStyleTag({ content: "html { font-size: 115% !important; }" });
    expect(await choicesOutside(filter), `filter, ${label}`).toEqual([]);
    if (!text) expect(await rowsOf(filter), `filter rows, ${label}`).toBe(1);
    await page.screenshot({ path: test.info().outputPath(`audit-${viewport.width}.png`) });
    await page.getByRole("button", { name: "Exportar CSV" }).click();
    const range = page.getByRole("group", { name: "Rango de la exportación" });
    await expect(range).toBeVisible();
    await page.waitForTimeout(600); // the drawer's opening slide
    expect(await choicesOutside(range), `export, ${label}`).toEqual([]);
    if (!text) expect(await rowsOf(range), `export rows, ${label}`).toBe(1);
    await page.screenshot({ path: test.info().outputPath(`audit-export-${viewport.width}.png`) });
  }
});

// Seen in the 768 px screenshots: beside the open sidebar, the talent search shrank to its icon and the metric names were cut.
test("talent base: the search and the metric names stay readable beside the sidebar (768, 1024, 1440)", async ({ page, request }) => {
  test.skip(!ON_FIXTURE_STACK, "Signs in against the mock Cognito of the fixture stack");
  await signInOwner(page, request);
  await page.goto("/empresa/talento");
  const search = page.getByRole("searchbox", { name: "Buscar candidatos" });
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1024 });
    await expect(search).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`talent-${width}.png`) });
    expect((await search.boundingBox())!.width, `search at ${width}`).toBeGreaterThanOrEqual(180);
    const cut = await page.getByLabel("Métricas de candidatos").locator("[data-slot=item-description]").evaluateAll(names =>
      names.filter(name => name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 1).map(name => name.textContent));
    expect(cut, `metric names cut at ${width}`).toEqual([]);
  }
});
