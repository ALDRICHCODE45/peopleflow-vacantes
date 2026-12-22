import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type APIRequestContext, type Browser, type Locator, type Page } from "@playwright/test";

// odd/tasks/public-board-chrome.md S11 «Compacto con marca» (L24–L27; artboard design/board-mobile/01-compacto-con-marca.html):
// /vacantes below 768 px. First result ≤ ~320 px at 390×844, nothing wider than the viewport at 360 px with 115 % root text,
// every target ≥ 44 px, the sticky search hides going down and comes back (capsule + «Filtros») going up, the menu and the
// filters sheet are modal (scroll lock, focus trap, Escape returns focus), modality chips are single-select over today's URL
// parameter, and from 768 px up nothing changes. PLAYWRIGHT_S11_SHOTS_DIR, when set, receives the comparison screenshots;
// PLAYWRIGHT_S11_REPORT=1 prints the measurements.

// S13 (L31): the phone hero gets its presence back (mono eyebrow, a two-line 34 px display h1, the subtitle) and the search +
// chips row render in every state (results, no results, empty catalog). PLAYWRIGHT_S13_SHOTS_DIR receives the S13 set.

const SHOTS = process.env.PLAYWRIGHT_S11_SHOTS_DIR;
const S13_SHOTS = process.env.PLAYWRIGHT_S13_SHOTS_DIR;
const FIXTURE_API = process.env.JOBS_FIXTURE_ORIGIN ?? "http://127.0.0.1:4010";
const ARM_FIXTURE = !process.env.PLAYWRIGHT_APP_ORIGIN;
const REPORT = Boolean(process.env.PLAYWRIGHT_S11_REPORT);
const PHONE = { width: 390, height: 844 };
const SMALL = { width: 360, height: 800 };
const DESKTOP = { width: 1440, height: 1000 };
// The fixture's paged catalog answers with a total (76), so the count line and the sort show.
const BOARD = "/vacantes?q=catalogo-paginado";

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

type Case = { viewport: { width: number; height: number }; text?: number; theme?: "dark" | "light"; reduced?: boolean };

/** A fresh phone-like context; `text` is the root font size in % (Android large text = 115), applied before first paint. */
async function phonePage(browser: Browser, { viewport, text = 100, theme = "dark", reduced = true }: Case) {
  const context = await browser.newContext({ viewport, reducedMotion: reduced ? "reduce" : "no-preference", hasTouch: true });
  await context.addInitScript(([mode, size]) => {
    localStorage.setItem("pf-theme", mode as string);
    if (size !== 100) {
      const apply = () => { document.documentElement.style.fontSize = `${size}%`; };
      if (document.documentElement) apply();
      document.addEventListener("DOMContentLoaded", apply);
    }
  }, [theme, text] as const);
  return { context, page: await context.newPage() };
}

async function openBoard(page: Page, path = BOARD) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[data-pf-session-slot] [aria-busy=true]")).toHaveCount(0);
}

const chips = (page: Page) => page.getByRole("group", { name: "Filtros rápidos" });
const strip = (page: Page) => page.locator("[data-jobs-search-strip]");
const firstResult = (page: Page) => page.locator('ul[aria-label="Listado de vacantes"] > li').first();
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const top = (locator: Locator) => locator.evaluate(node => Math.round(node.getBoundingClientRect().top));

/** Every visible control in the viewport smaller than 44 × 44 (the card's inline title link is WCAG 2.5.8's inline exception). */
function smallTargets(page: Page, scope = "body") {
  return page.evaluate(selector => {
    const root = document.querySelector(selector)!;
    return [...root.querySelectorAll<HTMLElement>("a[href], button, input:not([type=hidden]), [role=radio], [role=combobox]")].flatMap(node => {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight) return [];
      if (node.closest(".sr-only, [aria-hidden=true]") || getComputedStyle(node).visibility === "hidden") return [];
      if (node.matches("input") && node.getBoundingClientRect().width <= 1) return [];
      if (node.closest("h3") && node.matches("a")) return [];
      const target = node.matches("input") ? (node.closest("[data-slot=input-group]") ?? node).getBoundingClientRect() : box;
      return target.width < 43.5 || target.height < 43.5 ? [`${(node.getAttribute("aria-label") ?? node.textContent ?? "").trim().slice(0, 30)} ${Math.round(target.width)}×${Math.round(target.height)}`] : [];
    });
  }, scope);
}

async function shot(page: Page, name: string, fullPage = false) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage, animations: "disabled" });
}

/** Hides every published vacancy of the fixture catalog (the empty catalog); returns the ids to restore with `visible=true`. */
async function hideFixtureCatalog(request: APIRequestContext) {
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
async function restoreFixtureCatalog(request: APIRequestContext, ids: string[]) {
  for (const id of ids) await request.get(`${FIXTURE_API}/__visibility?id=${id}&visible=true`);
}

/** The search capsule and the six chips are on screen, at least 48 / 44 px tall (exactly that with 100 % text; S13: every state). */
async function expectFiltersVisible(page: Page, label: string) {
  await expect(page.locator('form[role="search"]'), label).toBeVisible();
  expect(await page.locator('form[role="search"]').evaluate(node => Math.round(node.getBoundingClientRect().height)), `${label} capsule`).toBeGreaterThanOrEqual(48);
  await expect(chips(page), label).toBeVisible();
  await expect(chips(page).getByRole("button"), label).toHaveText(["Filtros", "Presencial", "Híbrido", "Remoto", "Ubicación", "Salario"]);
  expect(await chips(page).getByRole("button").evaluateAll(nodes => Math.min(...nodes.map(node => Math.round(node.getBoundingClientRect().height)))), `${label} chips`).toBeGreaterThanOrEqual(44);
}

/** Visible count texts on the page above the results («76 vacantes», «0 vacantes con tu búsqueda», «76 vacantes publicadas»…), the sr-only status aside. */
const visibleCountTexts = (page: Page) => page.evaluate(() => [...document.querySelectorAll("main p, main span, main h2")]
  .filter(node => /^(\d+\+? vacantes?( con tu búsqueda| publicadas?)?|Página \d+ de \d+.*)$/u.test(node.textContent!.trim()) && node.checkVisibility() && node.getBoundingClientRect().width > 1 && !node.closest(".sr-only"))
  .map(node => node.textContent!.trim()));

test("S13 first screen: compact header, eyebrow 36 px under it, two-line 34 px display h1, subtitle, 48 px capsule, 44 px chips, one count (first result reported, 380–470 at 390×844)", async ({ browser }) => {
  const report: Record<string, unknown> = {};
  for (const [label, scenario] of [["390", { viewport: PHONE }], ["390-light", { viewport: PHONE, theme: "light" }], ["360-115", { viewport: SMALL, text: 115 }]] as [string, Case][]) {
    const { context, page } = await phonePage(browser, scenario);
    await openBoard(page);
    const m = await page.evaluate(() => {
      const box = (selector: string) => { const node = document.querySelector(selector); if (!node) return null; const r = node.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) }; };
      const h1 = document.querySelector("#jobs-title")!;
      const eyebrow = h1.parentElement!.querySelector("p")!;
      const subtitle = h1.nextElementSibling!;
      const rectOf = (node: Element) => { const r = node.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) }; };
      return {
        root: getComputedStyle(document.documentElement).fontSize, header: box("[data-pf-board-header]"), capsule: box("[data-pf-board-capsule]"), h1: box("#jobs-title"),
        h1Size: getComputedStyle(h1).fontSize, h1Leading: getComputedStyle(h1).lineHeight, eyebrow: rectOf(eyebrow), subtitle: rectOf(subtitle), subtitleSize: getComputedStyle(subtitle).fontSize,
        h1Lines: Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight)), form: box('form[role="search"]'),
        chips: box('[aria-label="Filtros rápidos"]'), chipHeights: [...document.querySelectorAll('[aria-label="Filtros rápidos"] button')].map(node => Math.round(node.getBoundingClientRect().height)), count: box("[data-jobs-count-line]"), first: box('ul[aria-label="Listado de vacantes"] > li'), rays: box("[data-board-rays]"),
        // Visible count texts above the list («76 vacantes», «76 vacantes con tu búsqueda», «Página 1 de 4 · Mostrando…»).
        visibleCounts: [...document.querySelectorAll("main p, main span, main h2")].filter(node => {
          const list = document.querySelector('ul[aria-label="Listado de vacantes"]')!;
          return /^(\d+\+? vacantes?( con tu búsqueda| publicadas?)?|Página \d+ de \d+.*)$/u.test(node.textContent!.trim()) && node.checkVisibility() && node.getBoundingClientRect().width > 1
            && !node.closest(".sr-only") && Boolean(node.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING);
        }).map(node => node.textContent!.trim()),
      };
    });
    report[label] = { ...m, overflow: await overflow(page), small: await smallTargets(page) };
    expect(await overflow(page), `${label} overflow`).toBe(0);
    expect(await smallTargets(page), `${label} targets`).toEqual([]);
    // One visible count («76 vacantes»), the sr-only live status aside.
    expect(new Set(m.visibleCounts), `${label} counts ${m.visibleCounts.join(" | ")}`).toEqual(new Set(["76 vacantes"]));
    // S13 (L31): the eyebrow and the subtitle are back on phones.
    await expect(page.locator("section[aria-labelledby=jobs-title]").getByText("Bolsa de trabajo")).toBeVisible();
    await expect(page.getByText("Busca por puesto y lugar; afina con los filtros de abajo.")).toBeVisible();
    await expect(page.getByRole("toolbar", { name: "Filtros" })).toBeHidden();
    await expectFiltersVisible(page, label);
    expect(m.eyebrow.bottom, `${label} eyebrow above h1`).toBeLessThanOrEqual(m.h1!.top);
    expect(m.subtitle.top, `${label} subtitle under h1`).toBeGreaterThanOrEqual(m.h1!.bottom);
    expect(m.form!.top, `${label} search under subtitle`).toBeGreaterThanOrEqual(m.subtitle.bottom);
    if (label !== "360-115") {
      // 56 px header (6 + 50), the eyebrow 36 px below it (L26), a 34 px display h1 on two lines (S13: clearly larger than
      // S11's 24 px, not S10's three 40 px lines), 48 px capsule, 44 px chips; the first result moves down (L31 accepts it).
      expect(m.header!.bottom).toBe(56);
      expect(m.capsule!.height).toBe(50);
      expect(m.eyebrow.top - m.header!.bottom).toBe(36);
      expect(m.h1Size).toBe("34px");
      expect(m.h1Lines).toBe(2);
      expect(m.form!.height).toBe(48);
      // The row is 4 px taller on each side than its 44 px chips, so their focus ring is not clipped (audit #6).
      expect(new Set(m.chipHeights)).toEqual(new Set([44]));
      expect(m.chips!.height).toBe(52);
      expect(m.first!.top, `${label} first result`).toBeGreaterThanOrEqual(380);
      expect(m.first!.top, `${label} first result`).toBeLessThanOrEqual(470);
      // The rays are the top's backdrop: full behind the header, dissolving behind the title and the search (S12, eased
      // over a tall band, no line), gone by the count row, above the first result.
      expect(m.rays!.bottom).toBeGreaterThan(m.chips!.bottom);
      expect(m.rays!.bottom).toBeLessThanOrEqual(m.first!.top);
    } else {
      expect(m.root).toBe("18.4px");
      // The h1 follows the root size (rem): 39.1 px on 314 px of content (two lines when measured; never more than three).
      expect(m.h1Lines).toBeLessThanOrEqual(3);
      expect(m.first!.top, `${label} first result`).toBeLessThanOrEqual(560);
    }
    await shot(page, `app-${label}-first`);
    await context.close();
  }
  if (REPORT) console.log(`[S11 first screen] ${JSON.stringify(report, null, 1)}`);
});

test("S11 sticky search: hides scrolling down, only the capsule and «Filtros» come back scrolling up (reduced motion: no transition)", async ({ browser }) => {
  const { context, page } = await phonePage(browser, { viewport: PHONE, reduced: false });
  await openBoard(page);
  const filters = strip(page).getByRole("button", { name: /^Filtros/ });
  await expect(filters).toBeHidden();
  await page.mouse.wheel(0, 700);
  await expect(strip(page)).toHaveAttribute("data-stuck", "");
  await expect(strip(page)).toHaveAttribute("data-hidden", "");
  await expect.poll(() => strip(page).evaluate(node => Math.round(node.getBoundingClientRect().bottom))).toBeLessThanOrEqual(0);
  await shot(page, "app-390-scroll-down");
  await page.mouse.wheel(0, -120);
  await expect(strip(page)).not.toHaveAttribute("data-hidden", "");
  await expect.poll(() => top(strip(page))).toBe(0);
  await expect(filters).toBeVisible();
  await expect(page.locator("#jobs-search")).toBeInViewport();
  // Only the capsule and «Filtros»: no logo, no menu, no chips in the bar.
  expect(await strip(page).locator("a, button:visible").count()).toBe(1);
  await expect(page.getByRole("banner")).not.toBeInViewport();
  await shot(page, "app-390-scroll-up");
  expect((await strip(page).evaluate(node => getComputedStyle(node).transitionDuration))).toBe("0.2s");
  await context.close();

  const reduced = await phonePage(browser, { viewport: PHONE, reduced: true });
  await openBoard(reduced.page);
  // The global reduced-motion rule (globals.css) collapses every transition to 0.01 ms: the bar jumps, it never slides.
  expect(await strip(reduced.page).evaluate(node => parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThanOrEqual(0.001);
  await reduced.context.close();
});

test("S11 menu: full-screen modal, 48 px rows, «Ingresar: Candidato / Empresa», theme inside; scroll lock, focus trap, Escape returns focus", async ({ browser }) => {
  for (const [label, scenario] of [["390", { viewport: PHONE }], ["360-115", { viewport: SMALL, text: 115 }]] as [string, Case][]) {
    const { context, page } = await phonePage(browser, scenario);
    await openBoard(page);
    const button = page.getByRole("banner").getByRole("button", { name: "Menú" });
    await button.evaluate(node => node.scrollIntoView());
    const scrollAtOpen = await page.evaluate(() => window.scrollY);
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Menú" });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate(node => { const r = node.getBoundingClientRect(); return [r.top, r.left, r.width, r.height]; })).toEqual([0, 0, scenario.viewport.width, scenario.viewport.height]);
    await expect(dialog.getByRole("button", { name: "Cerrar menú" })).toBeFocused();
    await expect(dialog.getByRole("navigation", { name: "Sitio" }).getByRole("link")).toHaveText(["Vacantes", /^Buscar empleo/, /^Deja tu CV/, "Para empresas"]);
    await expect(dialog.getByRole("group", { name: "Ingresar" }).getByRole("link")).toHaveText(["Candidato", "Empresa"]);
    await expect(dialog.getByRole("button", { name: "Cambiar tema" })).toBeVisible();
    for (const row of await dialog.getByRole("navigation", { name: "Sitio" }).getByRole("link").all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect(await smallTargets(page, "[role=dialog]")).toEqual([]);
    expect(await overflow(page)).toBe(0);
    // Scroll lock: the page behind does not move.
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollAtOpen);
    // Focus trap: Tab from the last control returns to the first; nothing behind gets focus.
    const count = await dialog.locator("a[href], button:not([disabled])").count();
    for (let index = 0; index < count + 1; index += 1) await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")))).toBe(true);
    await shot(page, `app-${label}-menu`);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe("hidden");
    await context.close();
  }
});

test("S11 filters sheet: near-full modal with applied chips, «Ordenar», «Modalidad», the groups and a fixed «Limpiar» + «Ver N vacantes»", async ({ browser }) => {
  const { context, page } = await phonePage(browser, { viewport: PHONE });
  await openBoard(page, `${BOARD}&state=19`);
  const trigger = chips(page).getByRole("button", { name: "Filtros (1)" });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Filtros" });
  await expect(sheet).toBeVisible();
  // Under the 56 px header, down to the bottom edge (once its entry transition settles).
  await expect.poll(async () => { const box = (await sheet.boundingBox())!; return [Math.round(box.y), Math.round(box.y + box.height)]; }).toEqual([56, 844]);
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Ordenar", "Modalidad", "Ubicación", "Condiciones", "Salario", "Tu perfil"]);
  await expect(sheet.getByRole("group", { name: "Filtros aplicados" })).toContainText("Nuevo León");
  await expect(sheet.getByRole("button", { name: "Ver 76 vacantes" })).toBeVisible();
  for (const name of ["Limpiar", "Ver 76 vacantes"]) expect((await sheet.getByRole("button", { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await smallTargets(page, "[role=dialog]")).toEqual([]);
  await shot(page, "app-390-sheet");
  // Scroll lock (Base UI modal) and focus trap.
  const scroll = await page.evaluate(() => window.scrollY);
  await page.mouse.move(195, 30);
  await page.mouse.wheel(0, 500);
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  for (let index = 0; index < 40; index += 1) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")))).toBe(true);
  // Batch: a change says «Ver vacantes» (no count before applying) and only the button navigates.
  await sheet.getByRole("group", { name: "Modalidad" }).getByRole("button", { name: "Remoto" }).click();
  await expect(sheet.getByRole("button", { name: "Ver vacantes" })).toBeVisible();
  await expect(page).toHaveURL(`${BOARD}&state=19`);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
  // «Ubicación» opens it at its section.
  await chips(page).getByRole("button", { name: "Ubicación, 1 activo" }).click();
  await expect(sheet.getByRole("heading", { name: "Ubicación" })).toBeFocused();
  await sheet.getByRole("group", { name: "Modalidad" }).getByRole("button", { name: "Híbrido" }).click();
  await sheet.getByRole("button", { name: "Ver vacantes" }).click();
  await expect(page).toHaveURL(`${BOARD}&state=19&work_mode=hybrid`);
  await expect(sheet).toBeHidden();
  expect(await overflow(page)).toBe(0);
  await context.close();
});

test("S11 modality chips: single-select over today's work_mode parameter; none pressed is every modality", async ({ browser }) => {
  const { context, page } = await phonePage(browser, { viewport: PHONE });
  await openBoard(page);
  const chip = (name: string) => chips(page).getByRole("button", { name, exact: true });
  for (const name of ["Presencial", "Híbrido", "Remoto"]) await expect(chip(name)).toHaveAttribute("aria-pressed", "false");
  await chip("Presencial").click();
  await expect(page).toHaveURL(`${BOARD}&work_mode=onsite`);
  await expect(chip("Presencial")).toHaveAttribute("aria-pressed", "true");
  await chip("Remoto").click();
  await expect(page).toHaveURL(`${BOARD}&work_mode=remote`);
  await expect(chip("Presencial")).toHaveAttribute("aria-pressed", "false");
  await expect(chip("Remoto")).toHaveAttribute("aria-pressed", "true");
  await chip("Remoto").click();
  await expect(page).toHaveURL(BOARD);
  for (const name of ["Presencial", "Híbrido", "Remoto"]) await expect(chip(name)).toHaveAttribute("aria-pressed", "false");
  await expect(chips(page).getByRole("button", { name: "Todas" })).toHaveCount(0);
  await context.close();
});

test("S11 empty states at 390: «Aún no hay vacantes» with «Deja tu CV» first; no results with «Limpiar filtros» + «Deja tu CV»; 44 px", async ({ browser }) => {
  const { context, page } = await phonePage(browser, { viewport: PHONE, theme: "light" });
  await openBoard(page, "/vacantes?q=empty");
  const state = page.getByRole("main").getByRole("heading", { name: "Sin resultados" });
  await expect(state).toBeVisible();
  const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "Sin resultados" }) });
  await expect(card.getByRole("link")).toHaveText(["Limpiar filtros", "Deja tu CV"]);
  for (const link of await card.getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await overflow(page)).toBe(0);
  // S13: the search and the chips stay; at most one count, «0 vacantes» (the fixture's `q=empty` sends no total, so none here;
  // a response with a total shows «0 vacantes», jobs-phone-board.test.tsx).
  await expectFiltersVisible(page, "no results");
  expect((await visibleCountTexts(page)).filter(text => text !== "0 vacantes")).toEqual([]);
  expect((await visibleCountTexts(page)).length).toBeLessThanOrEqual(1);
  expect(await smallTargets(page)).toEqual([]);
  // S12: the rays stay the top's soft backdrop here too (no count row to end at): at least 150 px under the title.
  await expect(page.locator("[data-board-rays]")).toHaveCount(1);
  const rays = await page.locator("[data-board-rays]").evaluate(node => ({ bottom: node.getBoundingClientRect().bottom, title: document.querySelector("#jobs-title")!.getBoundingClientRect().bottom }));
  expect(rays.bottom).toBeGreaterThanOrEqual(Math.floor(rays.title) + 150);
  await shot(page, "app-390-no-results");
  // From 768 up the no-results card keeps its one action.
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(card.getByRole("link", { name: "Deja tu CV" })).toBeHidden();
  await context.close();
});

test("S13 empty catalog (390, 360 @115 %): the hero, the search and the chips stay; no «0 vacantes» line; 44 px; no overflow; rays never collapse", async ({ browser, request }) => {
  test.skip(!ARM_FIXTURE, "Needs the fixture stack's /__visibility");
  const ids = await hideFixtureCatalog(request);
  const report: Record<string, unknown> = {};
  try {
    for (const [label, scenario] of [["390", { viewport: PHONE }], ["360-115", { viewport: SMALL, text: 115 }]] as [string, Case][]) {
      const { context, page } = await phonePage(browser, scenario);
      await openBoard(page, "/vacantes");
      await expect(page.getByRole("heading", { name: "Aún no hay vacantes" })).toBeVisible();
      await expect(page.locator("section[aria-labelledby=jobs-title]").getByText("Bolsa de trabajo")).toBeVisible();
      await expect(page.getByText("Busca por puesto y lugar; afina con los filtros de abajo.")).toBeVisible();
      await expectFiltersVisible(page, label);
      // The empty card says it: no count line (no «0 vacantes»), no sort.
      expect(await visibleCountTexts(page), label).toEqual([]);
      await expect(page.getByRole("button", { name: "Ordenar vacantes" })).toHaveCount(0);
      expect(await overflow(page), label).toBe(0);
      expect(await smallTargets(page), label).toEqual([]);
      // S12: the layer ends under the chips (the count row), never collapsed.
      await expect(page.locator("[data-board-rays]")).toHaveCount(1);
      const rays = await page.locator("[data-board-rays]").evaluate(node => ({ bottom: Math.round(node.getBoundingClientRect().bottom), title: Math.round(document.querySelector("#jobs-title")!.getBoundingClientRect().bottom), chips: Math.round(document.querySelector('[aria-label="Filtros rápidos"]')!.getBoundingClientRect().bottom) }));
      report[label] = rays;
      expect(rays.bottom).toBeGreaterThanOrEqual(rays.title + 150);
      expect(rays.bottom).toBeGreaterThanOrEqual(rays.chips);
      // «Presencial» works here too (no results for it: at most one «0 vacantes»).
      await chips(page).getByRole("button", { name: "Presencial", exact: true }).click();
      await expect(page).toHaveURL("/vacantes?work_mode=onsite");
      await expect(page.getByRole("main").getByRole("heading", { name: "Sin resultados" })).toBeVisible();
      await expectFiltersVisible(page, `${label} onsite`);
      expect((await visibleCountTexts(page)).filter(text => text !== "0 vacantes")).toEqual([]);
      expect((await visibleCountTexts(page)).length).toBeLessThanOrEqual(1);
      await context.close();
    }
  } finally {
    await restoreFixtureCatalog(request, ids);
  }
  if (REPORT) console.log(`[S13 empty catalog] ${JSON.stringify(report)}`);
});

test("S13 screenshots: results / no results / empty catalog at 390×844 and 360×800 @115 %, light and dark, plus 1440", async ({ browser, request }) => {
  test.skip(!S13_SHOTS || !ARM_FIXTURE, "set PLAYWRIGHT_S13_SHOTS_DIR (fixture stack)");
  const sizes: [string, Case][] = [["390", { viewport: PHONE }], ["360-115", { viewport: SMALL, text: 115 }], ["1440", { viewport: DESKTOP }]];
  const capture = async (state: string, path: string) => {
    for (const [size, base] of sizes) for (const theme of ["light", "dark"] as const) {
      const { context, page } = await phonePage(browser, { ...base, theme });
      await openBoard(page, path);
      await expect(page.locator("[data-board-rays] canvas")).toHaveCount(1);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${S13_SHOTS}/${state}-${size}-${theme}.png`, animations: "disabled" });
      await context.close();
    }
  };
  await capture("results", BOARD);
  await capture("no-results", "/vacantes?q=empty");
  const ids = await hideFixtureCatalog(request);
  try { await capture("empty-catalog", "/vacantes"); } finally { await restoreFixtureCatalog(request, ids); }
});

// From 768 px the card is now T6's compact desktop card (odd/tasks/ui-audit-fixes.md L14, tests/e2e/public-board-card.spec.ts):
// S11's phone line stays hidden there and the compact facts line shows instead.
test("S11 leaves 768 px and up as they were: S6 header and panel, S10 hero, toolbar, tabbed sheet, desktop card (1440, 1024, 768)", async ({ browser }) => {
  for (const viewport of [DESKTOP, { width: 1024, height: 900 }, { width: 768, height: 900 }]) {
    const { context, page } = await phonePage(browser, { viewport });
    await openBoard(page);
    const label = String(viewport.width);
    await expect(chips(page), label).toBeHidden();
    // The phone count line is S2's «N vacantes» row from 768 to 1023 (unchanged) and hidden from 1024.
    if (viewport.width >= 1024) await expect(page.locator("[data-jobs-count-line]")).toBeHidden();
    else await expect(page.locator("[data-jobs-count-line]")).toBeVisible();
    await expect(page.getByRole("toolbar", { name: "Filtros" })).toBeVisible();
    await expect(page.locator("section[aria-labelledby=jobs-title]").getByText("Bolsa de trabajo")).toBeVisible();
    await expect(page.locator("[data-jobs-total]")).toBeVisible();
    expect(await page.locator("[data-pf-board-capsule]").evaluate(node => Math.round(node.getBoundingClientRect().height))).toBeGreaterThanOrEqual(60);
    expect(await page.locator("#jobs-title").evaluate(node => getComputedStyle(node).fontSize)).toBe(viewport.width >= 1024 ? "64px" : "40px");
    await expect(firstResult(page).locator("[data-public-phone-meta]")).toBeHidden();
    await expect(firstResult(page).locator("[data-public-card-meta]")).toBeVisible();
    if (viewport.width < 1280) {
      await page.getByRole("banner").getByRole("button", { name: "Menú" }).click();
      await expect(page.getByRole("dialog", { name: "Menú" })).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Principal (móvil)" })).toBeVisible();
      await page.keyboard.press("Escape");
    }
    if (viewport.width < 1024) {
      await strip(page).getByRole("button", { name: /^Filtros/ }).click();
      await expect(page.getByRole("dialog", { name: "Filtros" }).getByRole("tab")).toHaveCount(4);
      await page.keyboard.press("Escape");
    }
    expect(await overflow(page)).toBe(0);
    await shot(page, `app-${label}-unchanged`);
    await context.close();
  }
});

test("S11 axe WCAG A/AA at 390: the board, the open menu and the open filters sheet (light and dark)", async ({ browser }) => {
  const scan = async (page: Page, include?: string) => {
    const builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
    return (await (include ? builder.include(include) : builder).analyze()).violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(" ")).slice(0, 3).join(", ")}`);
  };
  for (const theme of ["light", "dark"] as const) {
    const { context, page } = await phonePage(browser, { viewport: PHONE, theme });
    await openBoard(page);
    // The rays are decorative and moving; axe judges the text over the page's own background.
    await page.addStyleTag({ content: "[data-board-rays]{display:none!important}" });
    expect(await scan(page), `${theme} board`).toEqual([]);
    await page.getByRole("banner").getByRole("button", { name: "Menú" }).click();
    expect(await scan(page, "[role=dialog]"), `${theme} menu`).toEqual([]);
    await page.keyboard.press("Escape");
    await chips(page).getByRole("button", { name: "Filtros" }).click();
    await expect(page.getByRole("dialog", { name: "Filtros" })).toBeVisible();
    expect(await scan(page, '[data-slot="sheet-content"]'), `${theme} sheet`).toEqual([]);
    await context.close();
  }
});
