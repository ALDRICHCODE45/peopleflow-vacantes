import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";

const fixtureUrl = process.env.JOBS_FIXTURE_ORIGIN ?? "http://127.0.0.1:4010";
// Task 8.4 — the default fixture vacancy whose visibility the request-time
// freshness matrix mutates through the fixture's `/__visibility` control.
const MAIN_VACANCY_ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const MAIN_VACANCY_TITLE = "Ingeniera Frontend";
const appUrl = process.env.PLAYWRIGHT_APP_ORIGIN ?? "http://127.0.0.1:3100";
const errorHarnessUrl = "http://127.0.0.1:3101/__vacantes-error";
// The Base UI development diagnostic that fires whenever a shared `Button`
// renders a root that is not a native <button>.
const NATIVE_BUTTON_DIAGNOSTIC = /nativeButton|expected a native <button>/u;
// Document horizontal overflow in pixels; anything above zero fails.
const overflowPx = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// The navigation island's paragraph live region; prototype feedback statuses are spans.
const navStatus = (page: Page) => page.locator("p[role='status']");
/** The public board's one top bar (S6 connected header, odd/tasks/public-board-chrome.md). */
const boardHeader = (page: Page) => page.locator("header[data-pf-board-header]");
/** The marketing site the logo, the footer and «Volver al inicio» lead to (playwright.config.ts pins it). */
const MARKETING = "http://127.0.0.1:4321/";
/**
 * S6: from 1280 px the visitor's «Ingresar ▾» sits in the bar's session slot, which resolves on the client; the first dev
 * compile of the session route can take longer than the default 5 s.
 */
async function visitorSignIn(page: Page) {
  const trigger = boardHeader(page).locator("[data-pf-session-slot]").getByRole("button", { name: "Ingresar", exact: true });
  await expect(trigger).toBeVisible({ timeout: 30_000 });
  return trigger;
}
/** S6: the theme is the bar's own «Cambiar tema» button (as on the marketing site) from 768 px up. */
async function toggleBoardTheme(page: Page) {
  await boardHeader(page).getByRole("button", { name: "Cambiar tema" }).click();
}
const searchField = (page: Page) => page.getByLabel("Buscar vacantes");
/** No results for a search or filters (3fabb4a5 designed empty states: «Sin resultados» + «Limpiar filtros»). */
const noResults = (page: Page) => page.getByRole("heading", { level: 2, name: "Sin resultados" });
const modality = (page: Page) => page.getByRole("radiogroup", { name: "Modalidad" });
const appliedChips = (page: Page) => page.getByRole("group", { name: "Filtros activos" });
/** Opens one of the four live group panels of the desktop filter bar. */
async function openGroup(page: Page, name: "Ubicación" | "Condiciones" | "Salario" | "Tu perfil") {
  await page.getByRole("toolbar", { name: "Filtros" }).getByRole("button", { name: new RegExp(`^${name}`, "u") }).click();
  const panel = page.getByRole("dialog", { name });
  await expect(panel).toBeVisible();
  return panel;
}
/** The canonical unfiltered state: empty search, «Todas» checked, no applied chips. */
async function expectDefaultControls(page: Page) {
  await expect(searchField(page)).toHaveValue("");
  await expect(modality(page).getByRole("radio", { name: "Todas" })).toHaveAttribute("aria-checked", "true");
  await expect(appliedChips(page)).toHaveCount(0);
}

async function bufferMainDocuments(
  page: Page,
  url: string,
  completedStatuses: number[],
) {
  await page.route(url, async (route) => {
    if (route.request().resourceType() !== "document")
      return route.continue();
    const upstream = await route.fetch();
    const body = await upstream.body();
    completedStatuses.push(upstream.status());
    await route.fulfill({ response: upstream, body });
  });
}

type HarnessServer = {
  close(): Promise<void>;
  listen(): Promise<void>;
  middlewares: {
    use(
      path: string,
      handler: (_r: unknown, response: ServerResponse) => void,
    ): void;
  };
  transformIndexHtml(path: string, html: string): Promise<string>;
};
const errorHarnessHtml = `<main id="root"></main><script type="module">import { createElement } from "react"; import { createRoot } from "react-dom/client"; import VacantesError from "/src/app/(candidato)/vacantes/error.tsx"; createRoot(document.getElementById("root")).render(createElement(VacantesError, { error: new Error("fixture failure"), reset() {} }));</script>`;
let errorHarness: HarnessServer | undefined;

// Each test resets its fixture state; a failure must not hide later coverage.
test.describe.configure({ mode: "default" });
test.beforeAll(async () => {
  const viteRequire = createRequire(require.resolve("vitest/package.json"));
  const vite = (await import(
    pathToFileURL(viteRequire.resolve("vite")).href
  )) as {
    createServer(options: Record<string, unknown>): Promise<HarnessServer>;
  };
  errorHarness = await vite.createServer({
    root: process.cwd(),
    resolve: { alias: { "@": resolve(process.cwd(), "src") } },
    define: { "process.env": "{}" },
    esbuild: { jsx: "automatic" },
    server: { host: "127.0.0.1", port: 3101, strictPort: true },
    plugins: [
      {
        name: "vacantes-error-harness",
        configureServer(server: HarnessServer) {
          server.middlewares.use(
            "/__vacantes-error",
            async (_request, response) => {
              response.setHeader("Content-Type", "text/html");
              response.end(
                await server.transformIndexHtml(
                  "/__vacantes-error",
                  errorHarnessHtml,
                ),
              );
            },
          );
        },
      },
    ],
  });
  await errorHarness.listen();
});
test.afterAll(async () => errorHarness?.close());
test.beforeEach(async ({ context, request }) => {
  // Isolate explicit navigations from Next's speculative DETAIL prefetches
  // only. Aborting a prefetch can leave a failed router-cache entry, so the
  // next navigation to that URL may be dropped: list, login and other routes
  // must keep their prefetches (measured: aborting all of them made the quick
  // filter «Todas» lose its navigation 2 of 5 runs). Exact fixture history
  // assertions still fail on any extra list read or canonicalization access.
  await context.route("**/*", route =>
    route.request().headers()["next-router-prefetch"] === "1" &&
    /^\/vacantes\/[^/?]+/u.test(new URL(route.request().url()).pathname)
      ? route.abort()
      : route.continue(),
  );
  await request.get(`${fixtureUrl}/__reset`);
});

test("fixture remains healthy and accepts only test jobs requests", async ({
  request,
}) => {
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__health`)).json())
    .toEqual({ ok: true });
  await request.get(`${fixtureUrl}/jobs?currency=MXN`);
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual(["?currency=MXN"]);
});

test("canonicalizes before API access", async ({ page, request }) => {
  const apiRequests: string[] = [];
  page.on("request", (entry) => {
    if (entry.url().startsWith(fixtureUrl)) apiRequests.push(entry.url());
  });

  // The non-canonical request is inspected without following its redirect:
  // Node fetch in manual mode exposes the raw 307 and its Location header.
  const redirectResponse = await fetch(
    `${appUrl}/vacantes?currency=mxn&unknown=drop-me`,
    { redirect: "manual" },
  );
  await redirectResponse.body?.cancel();
  expect(redirectResponse.status).toBe(307);
  const location = new URL(redirectResponse.headers.get("location")!, appUrl);
  expect(location.pathname).toBe("/vacantes");
  expect(location.search).toBe("");

  // Zero API access for the redirecting request: browser and server logs agree.
  expect(apiRequests).toEqual([]);
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual([]);

  // The canonical target is loaded separately and performs the expected
  // unfiltered server fetch.
  await page.goto("/vacantes");
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual([""]);
  await expect(page).toHaveURL("/vacantes");

  // The canonical URL owns the state: default controls show an empty
  // search, every modality and no applied filter, and the exact URL survives refresh.
  await expectDefaultControls(page);
  const canonicalUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL("/vacantes");
  await expectDefaultControls(page);
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual(["", ""]);

  // Reopening the captured canonical URL in a second page reproduces the
  // same unfiltered results from the fixture log; the owned page is
  // closed before the test ends.
  const shared = await page.context().newPage();
  try {
    await shared.goto(canonicalUrl);
    await expect(shared).toHaveURL("/vacantes");
    await expectDefaultControls(shared);
    await expect
      .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
      .toEqual(["", "", ""]);
    await expect(shared.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  } finally {
    await shared.close();
  }
});

test("renders validated semantic vacancies with labeled filters in four group panels", async ({
  page,
}) => {
  await page.goto("/vacantes?currency=MXN");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /encuentra tu próximo trabajo/i,
    }),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  await expect(searchField(page)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Estado o municipio" })).toBeVisible();
  await expect(modality(page).getByRole("radio")).toHaveText(["Todas", "Presencial", "Híbrido", "Remoto"]);
  // Each group panel holds that group's labelled fields; Escape closes it and
  // focus returns to its trigger.
  const groups = [
    ["Ubicación", [/^Estado$/, /^Municipio$/, /^Postulo desde$/]],
    ["Condiciones", [/^Jornada$/, /^Tipo de contrato$/, /^Área profesional$/]],
    ["Salario", [/^Salario desde$/, /^Salario hasta$/, /^Moneda$/, /^Periodo de pago$/, /^Base salarial$/]],
    ["Tu perfil", [/^Idiomas$/, /^Seniority$/, /^Tus años de experiencia$/, /^Tu nivel de estudios$/]],
  ] as const;
  for (const [name, labels] of groups) {
    const panel = await openGroup(page, name);
    for (const label of labels) await expect(panel.getByLabel(label).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(page.getByRole("toolbar", { name: "Filtros" }).getByRole("button", { name: new RegExp(`^${name}`, "u") })).toBeFocused();
  }
  // Modality is never a field of a panel, and desktop has no apply button.
  await expect(page.getByRole("button", { name: /aplicar filtros/i })).toHaveCount(0);
});

test("renders the approved hero and supported quick chips with honest state", async ({
  page,
}) => {
  await page.goto("/vacantes");

  // Hero composition: eyebrow, approved H1, and results heading. The S6 footer also links «Bolsa de trabajo»: scope to the hero.
  await expect(page.getByRole("region", { name: "Encuentra tu próximo trabajo." }).getByText("Bolsa de trabajo", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Encuentra tu próximo trabajo",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Vacantes disponibles" }),
  ).toBeVisible();

  // S6 (odd/tasks/public-board-chrome.md): one connected bar and no sidebar (S1); «Ingresar ▾» and «Cambiar tema» in the
  // bar; the marketing footer renders once, under the board.
  const header = boardHeader(page);
  await expect(header).toHaveCount(1);
  await visitorSignIn(page);
  await expect(header.getByRole("button", { name: "Cambiar tema" })).toBeVisible();
  await expect(page.locator("[data-slot=sidebar], [data-slot=sidebar-wrapper]")).toHaveCount(0);
  await expect(page.locator("[data-pf-public-navbar], [data-pf-nav-floating]")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);

  // The bar's theme toggle really flips and persists the document theme: a clean
  // page owns no explicit choice, one click stores the opposite of the resolved
  // system theme, and the pre-paint bootstrap re-applies it after a reload.
  const html = page.locator("html");
  expect(await page.evaluate(() => localStorage.getItem("pf-theme"))).toBeNull();
  const startedDark = await html.evaluate((el) =>
    el.classList.contains("dark"),
  );
  const flipped = startedDark ? "light" : "dark";
  await toggleBoardTheme(page);
  await expect(html).toHaveAttribute("data-theme", flipped);
  expect(await html.evaluate((el) => el.classList.contains("dark"))).toBe(
    flipped === "dark",
  );
  expect(await page.evaluate(() => localStorage.getItem("pf-theme"))).toBe(
    flipped,
  );
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", flipped);
  expect(await page.evaluate(() => localStorage.getItem("pf-theme"))).toBe(
    flipped,
  );
  // Restore the prior preference through the same single key, then confirm the
  // document falls back to system resolution.
  await page.evaluate(() => localStorage.removeItem("pf-theme"));
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("pf-theme"))).toBeNull();
  expect(await html.evaluate((el) => el.getAttribute("data-theme"))).toBeNull();

  // Modality is one single-choice segmented control with an honest checked state.
  const radios = modality(page).getByRole("radio");
  await expect(radios).toHaveText(["Todas", "Presencial", "Híbrido", "Remoto"]);
  const todas = modality(page).getByRole("radio", { name: "Todas", exact: true });
  const remoto = modality(page).getByRole("radio", { name: "Remoto", exact: true });
  await expect(todas).toHaveAttribute("aria-checked", "true");
  await expect(remoto).toHaveAttribute("aria-checked", "false");
  // S11: the quick chips exist only below 768 px (hidden here).
  await expect(page.getByRole("group", { name: "Filtros rápidos" })).toBeHidden();

  // Choosing commits through the canonical pipeline; the checked option is the
  // solid brand fill with a check, and no separate «Modalidad: …» badge appears.
  await remoto.click();
  await expect(page).toHaveURL("/vacantes?work_mode=remote");
  await expect(remoto).toHaveAttribute("aria-checked", "true");
  await expect(todas).toHaveAttribute("aria-checked", "false");
  await expect(remoto.locator("svg")).toBeVisible();
  const solid = await page.evaluate(() => { const probe = document.createElement("span"); probe.style.color = "var(--brand-solid)"; document.body.append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color; });
  // Polled: the fill eases in over the 150 ms colour transition.
  await expect.poll(() => remoto.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(solid);
  await expect(page.getByRole("button", { name: /Quitar filtro Modalidad/u })).toHaveCount(0);

  // Wait for the pending state to settle before a second navigation.
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  // Arrow keys move and select; «Todas» clears the modality.
  await remoto.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL("/vacantes?work_mode=hybrid");
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  await todas.click();
  await expect(page).toHaveURL("/vacantes");
  await expect(todas).toHaveAttribute("aria-checked", "true");

  // Real pointer targets of the bar, measured in the browser at the reference
  // widths instead of inferred from classes.
  // The account control is «Ingresar ▾» at 1440 and, below 768 px (S11), the «Menú» button that holds it.
  const measureHeader = async (viewport: { width: number; height: number }) => {
    await page.setViewportSize(viewport);
    await page.goto("/vacantes");
    const trigger = viewport.width < 768 ? boardHeader(page).getByRole("button", { name: "Menú", exact: true }) : await visitorSignIn(page);
    await expect(trigger).toBeVisible();
    const size = async (box: Promise<{ width: number; height: number } | null>) => {
      const { width, height } = (await box)!;
      return { width: Math.round(width), height: Math.round(height) };
    };
    return {
      account: await size(trigger.boundingBox()),
      brand: await size(boardHeader(page).getByRole("link", { name: /^PeopleFlow/ }).boundingBox()),
      overflow: await overflowPx(page),
    };
  };

  const desktop = await measureHeader({ width: 1440, height: 900 });
  test
    .info()
    .annotations.push({ type: "header targets @1440", description: JSON.stringify(desktop) });
  expect(desktop.account.height, "account control target height @1440").toBeGreaterThanOrEqual(40);
  expect(desktop.account.width).toBeGreaterThanOrEqual(40);
  expect(desktop.brand.height, "brand link target height @1440").toBeGreaterThanOrEqual(40);
  expect(desktop.overflow).toBeLessThanOrEqual(0);

  const mobile = await measureHeader({ width: 375, height: 812 });
  test
    .info()
    .annotations.push({ type: "header targets @375", description: JSON.stringify(mobile) });
  expect(mobile.account.height, "account control target height @375").toBeGreaterThanOrEqual(44);
  expect(mobile.account.width).toBeGreaterThanOrEqual(44);
  expect(mobile.brand.height, "brand link target height @375").toBeGreaterThanOrEqual(44);
  expect(mobile.overflow).toBeLessThanOrEqual(0);
});

test("public vacancies use the connected header with one «Ingresar ▾» and the site's footer instead of a sidebar or floating chrome", async ({ page }) => {
  // S1 rules kept by S6 (odd/tasks/public-board-chrome.md): no sidebar, drawer or viewing-mode copy; S6: the marketing
  // site's header and footer; «Ingresar ▾» opens Candidato / Empresa (sign-up lives inside those flows, no «Crear cuenta»).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/vacantes?q=frontend");
  const header = boardHeader(page);
  await expect(header).toHaveCount(1);
  await expect(page.locator("[data-slot=sidebar], [data-slot=sidebar-wrapper]")).toHaveCount(0);
  await expect(page.locator("[data-pf-public-navbar], [data-pf-nav-floating]")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator("body")).not.toContainText(/Vista de candidato|Estás viendo/i);
  await expect(header).not.toContainText(/Crear cuenta/);
  const next = "%2Fvacantes%3Fq%3Dfrontend";

  // Desktop: the disclosure next to the theme toggle; Escape closes it and returns focus.
  const trigger = await visitorSignIn(page);
  await trigger.click();
  const panel = page.locator(`#${await trigger.getAttribute("aria-controls")}`);
  await expect(panel.getByRole("link")).toHaveText(["Candidato", "Empresa"]);
  await expect(panel.getByRole("link", { name: "Candidato" })).toHaveAttribute("href", `/candidato/login?next=${next}`);
  await expect(panel.getByRole("link", { name: "Empresa" })).toHaveAttribute("href", "/empresa/login");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);

  // Phone (S11): «Menú» opens the full-screen menu with the row «Ingresar: Candidato / Empresa»; Escape returns focus.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/vacantes?q=frontend");
  // Hydrated first (the session slot resolves on the client): a click before hydration opens nothing.
  await expect(header.locator("[data-pf-session-slot] [aria-busy=true]")).toHaveCount(0, { timeout: 30_000 });
  const menuButton = header.getByRole("button", { name: "Menú", exact: true });
  await menuButton.click();
  const menu = page.getByRole("dialog", { name: "Menú" });
  const signIn = menu.getByRole("group", { name: "Ingresar" });
  await expect(signIn.getByRole("link")).toHaveText(["Candidato", "Empresa"]);
  await expect(signIn.getByRole("link", { name: "Candidato" })).toHaveAttribute("href", `/candidato/login?next=${next}`);
  await expect(signIn.getByRole("link", { name: "Empresa" })).toHaveAttribute("href", "/empresa/login");
  await expect(menu).not.toContainText(/Crear cuenta/);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(menuButton).toBeFocused();
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);

  // Theme persistence is not regressed by the connected header.
  await page.setViewportSize({ width: 1440, height: 900 });
  const html = page.locator("html");
  const startedDark = await html.evaluate((el) =>
    el.classList.contains("dark"),
  );
  await toggleBoardTheme(page);
  await expect(html).toHaveAttribute("data-theme", startedDark ? "light" : "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", startedDark ? "light" : "dark");
  await page.evaluate(() => localStorage.removeItem("pf-theme"));
  await page.reload();
});

test("has no filter column: results take the full width and the page ends at the pager", async ({
  page,
}) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    // Three results: a short list must not leave anything to scroll past the pager (S4).
    await page.goto("/vacantes?q=pagina-rechazada");
    const pager = page.getByRole("navigation", { name: "Paginación de vacantes" });
    await expect(pager).toContainText("Mostrando 1–3 de 3 vacantes");
    await expect(page.getByRole("form", { name: /filtros/i })).toHaveCount(0);
    const list = await page.getByRole("list", { name: "Listado de vacantes" }).boundingBox();
    // From 1024 px the sticky bar bleeds into the page gutter (S8: -mx-8 + px-8), so its content box is the measure.
    const barContent = viewport.width < 1024 ? null : await page.getByRole("toolbar", { name: "Filtros" }).evaluate(el => {
      const style = getComputedStyle(el);
      return el.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    });
    // The list is as wide as the filter bar's content: nothing sits beside it.
    expect(list!.width).toBeGreaterThanOrEqual(barContent === null ? viewport.width - 40 : barContent);
    // S6: the marketing footer follows the board. The pager is the last thing in <main>, and between it and the footer
    // there is only the frame: <main>'s bottom padding plus the footer's own top margin (the site's rhythm).
    const tail = await page.evaluate(() => {
      const nav = document.querySelector("nav[aria-label='Paginación de vacantes']")!.getBoundingClientRect();
      const main = document.querySelector("main")!;
      const footer = document.querySelector("footer")!;
      const padding = parseFloat(getComputedStyle(main).paddingBottom);
      return {
        afterPagerInMain: main.getBoundingClientRect().bottom - padding - nav.bottom,
        gap: footer.getBoundingClientRect().top - nav.bottom,
        frame: padding + parseFloat(getComputedStyle(footer).marginTop),
      };
    });
    expect(Math.abs(tail.afterPagerInMain)).toBeLessThanOrEqual(1);
    expect(Math.abs(tail.gap - tail.frame)).toBeLessThanOrEqual(1);
  }
});

test("activates the empty-state reset to the unfiltered canonical list", async ({
  page,
}) => {
  // Only a search, no filter: «Limpiar filtros» has nothing to keep but the catalog.
  await page.goto("/vacantes?q=empty");
  const emptyHeading = page.getByRole("heading", { level: 2, name: "Sin resultados" });
  await expect(emptyHeading).toBeVisible();
  await page.getByRole("link", { name: "Limpiar filtros", exact: true }).click();

  // The reset action lands on the exact canonical route with no query
  // state, default controls, and the unfiltered result list restored.
  await expect(page).toHaveURL("/vacantes");
  await expectDefaultControls(page);
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  await expect(emptyHeading).toHaveCount(0);
});

// S11 (artboard design/board-mobile/01 frame e note): with filters, «Limpiar filtros» keeps the search (and the order) and
// clears every filter, at phone and desktop widths, like «Limpiar todo».
test("«Limpiar filtros» on no results keeps the search and clears only the filters (phone and desktop)", async ({ page, request }) => {
  const filtered = "/vacantes?q=empty&state=19&work_mode=remote&seniority=senior&sort=salary_desc";
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await request.get(`${fixtureUrl}/__reset`);
    await page.setViewportSize(viewport);
    await page.goto(filtered);
    await expect(page.getByRole("heading", { level: 2, name: "Sin resultados" })).toBeVisible();
    const clear = page.getByRole("link", { name: "Limpiar filtros", exact: true });
    await expect(clear).toHaveAttribute("href", "/vacantes?q=empty&sort=salary_desc");
    await clear.click();
    await expect(page).toHaveURL("/vacantes?q=empty&sort=salary_desc");
    await expect(searchField(page)).toHaveValue("empty");
    await expect(appliedChips(page)).toHaveCount(0);
    if (viewport.width >= 768) await expect(modality(page).getByRole("radio", { name: "Todas" })).toHaveAttribute("aria-checked", "true");
    else {
      // S11 chips: «Filtros» without a count and no modality pressed.
      const quick = page.getByRole("group", { name: "Filtros rápidos" });
      await expect(quick.getByRole("button", { name: "Filtros", exact: true })).toBeVisible();
      await expect(quick.getByRole("button", { name: "Remoto", exact: true })).toHaveAttribute("aria-pressed", "false");
    }
    // The server read the filtered search, then the same search without filters (sort kept), nothing else.
    await expect
      .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
      .toEqual(["?q=empty&state=19&work_mode=remote&seniority=senior&sort=salary_desc", "?q=empty&sort=salary_desc"]);
  }
});

// L17 (949730e3): a failed list read throws to the route error boundary (vacantes/error.tsx), so the document answers 500
// and the CDN keeps its last good copy (S7). The boundary replaces the board's content: no rows, one retry.
const listErrorAlert = (page: Page) => page.getByRole("alert").filter({ has: page.getByRole("heading", { level: 1, name: "No se pudieron cargar las vacantes" }) });

test("renders a retryable Spanish error without vacancy rows", async ({
  page,
}) => {
  const response = await page.goto("/vacantes?q=error");
  expect(response?.status()).toBe(500);
  const alert = listErrorAlert(page);
  await expect(alert).toContainText("Vuelve a intentarlo");
  await expect(alert.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  await expect(alert.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute("href", MARKETING);
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toHaveCount(0);
});

const recoverySearch = "?q=frontend&salary_min=1&salary_currency=MXN&salary_period=monthly&salary_basis=gross";

/** Drives one armed-failure recovery: the fixture fails the initial
 * request persistently, recovers healthily while keeping its request
 * history, and the retry activation must restore the exact URL-owned
 * controls and results with a fresh matching server request. */
async function expectRecoveryAfterRetry(
  page: import("@playwright/test").Page,
  request: import("@playwright/test").APIRequestContext,
  kind: "5xx" | "schema" | "timeout",
) {
  await request.get(`${fixtureUrl}/__failure?kind=${kind}`);
  const failed = await page.goto(`/vacantes${recoverySearch}`);
  expect(failed?.status()).toBe(500);
  const alert = listErrorAlert(page);
  await expect(alert).toBeVisible();
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toHaveCount(0);

  // The fixture recovers without clearing its request history: the
  // armed initial failure is the last logged request, and the retry
  // activation must append a fresh matching request after it.
  await request.get(`${fixtureUrl}/__recover`);
  const before = (await (
    await request.get(`${fixtureUrl}/__requests`)
  ).json()) as string[];
  await expect(before[before.length - 1]).toBe(recoverySearch);

  // The URL (which owns the controls) is preserved before the retry click; the error boundary replaces the board's
  // controls until the retry reloads this same URL.
  const salaryChip = appliedChips(page).getByRole("button", { name: "Quitar filtro Salario: Desde $1 MXN mensual bruto" });
  await expect(page).toHaveURL(`/vacantes${recoverySearch}`);

  await alert.getByRole("button", { name: "Reintentar" }).click();

  await expect(page).toHaveURL(`/vacantes${recoverySearch}`);
  await expect(searchField(page)).toHaveValue("frontend");
  await expect(salaryChip).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");

  // A fresh same-query server request proves the recovery actually
  // re-fetched (the last logged request matches the current query).
  await expect
    .poll(async () => {
      const history = (await request
        .get(`${fixtureUrl}/__requests`)
        .then((response) => response.json())) as string[];
      return (
        history.length > before.length &&
        history[history.length - 1] === recoverySearch
      );
    })
    .toBe(true);
}

test("recovers after HTTP 5xx", async ({ page, request }) => {
  await expectRecoveryAfterRetry(page, request, "5xx");
});

test("recovers after invalid schema", async ({ page, request }) => {
  await expectRecoveryAfterRetry(page, request, "schema");
});

test("recovers after timeout", async ({ page, request }) => {
  await expectRecoveryAfterRetry(page, request, "timeout");
});

async function expectPending(
  page: import("@playwright/test").Page,
  initiating: import("@playwright/test").Locator,
  usable: import("@playwright/test").Locator,
) {
  const status = navStatus(page);
  await expect(status).toHaveAttribute("aria-live", "polite");
  await expect(status).toContainText(/cargando/i);
  await expect(initiating).toBeDisabled();
  await expect(usable).toBeEnabled();
  await expect(
    page.getByRole("link", { name: "Página siguiente" }),
  ).not.toHaveAttribute("aria-busy", "true");
}

test("announces pending search navigation without blocking filters", async ({
  page, request,
}) => {
  await page.goto("/vacantes");
  await request.get(`${fixtureUrl}/__delay?ms=1000`);
  const search = searchField(page),
    submit = page.getByRole("button", { name: /^buscar$/i });
  await search.fill("pending-search");
  await submit.click();
  await expectPending(
    page,
    submit,
    page.getByRole("toolbar", { name: "Filtros" }).getByRole("button", { name: "Condiciones" }),
  );
  await expect(page).toHaveURL(/q=pending-search/);
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  await expect(search).toBeEnabled();
});

test("applies a salary panel live on Enter, with a pending state that keeps the panel and the search usable", async ({
  page,
  request,
}) => {
  const usdSearch = "?salary_min=1&salary_currency=USD&salary_period=monthly&salary_basis=gross";
  const results = page.getByRole("list", { name: "Listado de vacantes" });
  await page.goto("/vacantes");
  const panel = await openGroup(page, "Salario");
  // This fixture pool sends no total, so the live note carries no count.
  await expect(panel).toContainText("Se aplica al momento");
  // Without an amount a unit waits for the next amount: no navigation yet.
  await panel.getByLabel("Moneda").click();
  await page.getByRole("option", { name: "USD" }).click();
  const min = panel.getByLabel("Salario desde", { exact: true });
  await min.fill("1");
  // Typing never navigates; Enter commits.
  expect(await (await request.get(`${fixtureUrl}/__requests`)).json()).toEqual([""]);
  await request.get(`${fixtureUrl}/__delay?ms=800`);
  await min.press("Enter");
  await expect(navStatus(page)).toHaveAttribute("aria-live", "polite");
  await expect(navStatus(page)).toContainText(/cargando/i);
  await expect(page.locator("[data-jobs-results]")).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("[data-jobs-progress]")).toBeVisible();
  await expect(panel).toContainText("Actualizando…");
  await expect(page.getByRole("button", { name: /^buscar$/i })).toBeEnabled();
  await expect(page).toHaveURL(/salary_currency=USD/);
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  // The panel stays open across the live apply.
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Se aplica al momento");
  await expect(page.getByRole("toolbar", { name: "Filtros" }).getByRole("button", { name: "Salario, 1 activo" })).toBeVisible();
  await page.keyboard.press("Escape");

  // The scalar navigation commits the exact canonical URL, keeps the USD
  // selection in the control, and both the fixture log and the rendered
  // rows prove the exact USD result selection (the fixture evaluates the
  // mixed MXN/USD pool currency-exactly, so the ordinary MXN fallback job
  // can no longer satisfy a currency=USD request).
  await expect(page).toHaveURL(`/vacantes${usdSearch}`);
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual(["", usdSearch]);
  const usdChip = (target: Page) => appliedChips(target).getByRole("button", { name: "Quitar filtro Salario: Desde $1 USD mensual bruto" });
  await expect(usdChip(page)).toBeVisible();
  await expect(results).toContainText("Ingeniera Currency Proof");
  await expect(results).not.toContainText("Ingeniera Frontend");

  // Refreshing and reopening the captured URL in a second page restore
  // the USD selection with visible results; owned pages are closed
  // before the test ends.
  const usdUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL(`/vacantes${usdSearch}`);
  await expect(usdChip(page)).toBeVisible();
  await expect((await openGroup(page, "Salario")).getByLabel("Moneda")).toHaveText(/^USD/);
  await page.keyboard.press("Escape");
  await expect(searchField(page)).toHaveValue("");
  await expect(results).toContainText("Ingeniera Currency Proof");
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual(["", usdSearch, usdSearch]);
  const shared = await page.context().newPage();
  try {
    await shared.goto(usdUrl);
    await expect(shared).toHaveURL(`/vacantes${usdSearch}`);
    await expect(usdChip(shared)).toBeVisible();
    await expect(searchField(shared)).toHaveValue("");
    await expect
      .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
      .toEqual(["", usdSearch, usdSearch, usdSearch]);
    await expect(shared.getByRole("list", { name: "Listado de vacantes" })).toContainText(
      "Ingeniera Currency Proof",
    );
    await expect(shared.getByRole("list", { name: "Listado de vacantes" })).not.toContainText(
      "Ingeniera Frontend",
    );
  } finally {
    await shared.close();
  }
});

// Task 8.3 / C1 — focused fixture-backed proofs over mixed vacancies:
// exact currency selection and full-AND combined filtering must be
// observable in the rendered result set, not only in the forwarded URL.
test("renders only the actual USD vacancy for a USD salary range over the mixed fixture pool", async ({
  page,
}) => {
  await page.goto("/vacantes?salary_min=1&salary_currency=USD&salary_period=monthly&salary_basis=gross");
  const list = page.getByRole("list", { name: "Listado de vacantes" });
  // The fixture pool spans MXN and USD vacancies: exact USD selection must
  // render the actual USD result and never the ordinary MXN fallback job.
  await expect(list).toContainText("Ingeniera Currency Proof");
  await expect(list).toContainText("$100,000");
  await expect(list).toContainText("USD");
  await expect(list).not.toContainText("Ingeniera Frontend");
  await expect(list).not.toContainText(/MXN/);
});

test("renders only the vacancy matching every predicate of the combined scalar-filter request", async ({
  page,
}) => {
  await page.goto(
    "/vacantes?q=and-proof&work_mode=remote&seniority=senior&work_schedule=full_time&state=19&salary_min=1&salary_currency=MXN&salary_period=monthly&salary_basis=gross",
  );
  const list = page.getByRole("list", { name: "Listado de vacantes" });
  // The fixture and-proof pool holds one exact six-predicate match plus
  // three single-predicate near misses; only the exact AND match may
  // render, so a forwarding-only or partial-OR result set fails here.
  await expect(list).toContainText("Ingeniera And Proof");
  await expect(list).toContainText("Monterrey");
  await expect(list).toContainText(/\$[\d,]+/);
  await expect(list).toContainText("MXN");
  await expect(list.locator(":scope > li")).toHaveCount(1);
  await expect(list).not.toContainText(/And Proof (Híbrida|Junior|Dólares)/);
});

test("announces pending page navigation and focuses the new page's position", async ({
  page, request,
}) => {
  // `react` spans two fixture pages, so a real «Página siguiente» link exists.
  await page.goto("/vacantes?q=react&salary_min=1&salary_currency=MXN&salary_period=monthly&salary_basis=gross");
  const next = page.getByRole("link", { name: "Página siguiente" });
  await expect(next).toHaveAttribute("href", /q=react.*salary_basis=gross&pagina=2$/);
  await expect(next).toHaveAttribute("rel", "next");
  await request.get(`${fixtureUrl}/__delay?ms=1000`);
  await next.click();
  await expect(navStatus(page)).toHaveAttribute("aria-live", "polite");
  await expect(navStatus(page)).toContainText(/cargando/i);
  await expect(next).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("button", { name: /^buscar$/i })).toBeEnabled();
  await expect(page).toHaveURL(/salary_basis=gross&pagina=2$/);
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  // The new page's position line takes focus (announcing the new range).
  await expect(page.locator("[data-jobs-position]")).toBeFocused();
  await expect(page.locator("[data-jobs-position]")).toContainText("Página 2");
});

test("forwards all six filters AND-shaped with the page, resets the page on filter submission, and disables the forward arrows on the final page", async ({
  page,
  request,
}) => {
  const six =
    "q=frontend&state=19&work_mode=remote&seniority=senior&work_schedule=full_time&salary_min=1&salary_currency=MXN&salary_period=monthly&salary_basis=gross";
  const filtered = (q: string) => six.replace("q=frontend", `q=${q}`);

  // Final page 2: the forward arrows are disabled buttons, «Página anterior»
  // returns to page 1 of the same search; this fixture sends no total, so
  // there is no «Mostrando» range and no last-page jump.
  const expectFinalPage = async (q: string) => {
    const pagination = page.getByRole("navigation", { name: "Paginación de vacantes" });
    for (const name of ["Página siguiente", "Última página"]) {
      await expect(pagination.getByRole("link", { name })).toHaveCount(0);
      await expect(pagination.getByRole("button", { name })).toBeDisabled();
    }
    await expect(pagination.getByRole("link", { name: "Página anterior" })).toHaveAttribute("href", `/vacantes?${filtered(q)}`);
    await expect(pagination.getByRole("link", { name: "Página anterior" })).toHaveAttribute("rel", "prev");
    await expect(pagination.getByRole("link", { name: "Página 2" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(/mostrando/i)).toHaveCount(0);
    await expect(page.getByText(/\d+ vacantes/i)).toHaveCount(0);
  };

  // A canonical page-2 load with every supported filter forwards all six
  // values AND-shaped plus `page=2` (never a cursor) in one exact request.
  await page.goto(`/vacantes?${filtered("frontend")}&pagina=2`);
  await expect(page).toHaveURL(`/vacantes?${filtered("frontend")}&pagina=2`);
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual([`?${filtered("frontend")}&page=2`]);
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  await expectFinalPage("frontend");

  // Submitting a changed filter preserves all six active filters and
  // resets pagination: the committed canonical URL omits the page.
  await page.getByLabel("Buscar vacantes").fill("react");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  const commitUrl = `/vacantes?${filtered("react")}`;
  await expect(page).toHaveURL(commitUrl);
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual([`?${filtered("frontend")}&page=2`, `?${filtered("react")}`]);

  // «Página siguiente» carries all six filters and the page number.
  const nextHref = `${commitUrl}&pagina=2`;
  await expect(page.getByRole("link", { name: "Página siguiente" })).toHaveAttribute("href", nextHref);
  await page.getByRole("link", { name: "Página siguiente" }).click();
  await expect(page).toHaveURL(nextHref);
  await expect(page.getByLabel("Buscar vacantes")).toHaveValue("react");
  await expect
    .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
    .toEqual([
      `?${filtered("frontend")}&page=2`,
      `?${filtered("react")}`,
      `?${filtered("react")}&page=2`,
    ]);
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  await expectFinalPage("react");

  // Browser back returns to page 1 of the same search.
  await page.goBack();
  await expect(page).toHaveURL(commitUrl);
  await expect(page.getByRole("link", { name: "Página siguiente" })).toHaveAttribute("href", nextHref);
});

test.describe("numbered pager (page/limit with an exact total)", () => {
  const catalog = "/vacantes?q=catalogo-paginado";
  const pager = (page: Page) => page.getByRole("navigation", { name: "Paginación de vacantes" });
  const pageNumbers = (page: Page) => pager(page).getByRole("list", { name: "Páginas" }).getByRole("listitem");
  const requests = async (request: import("@playwright/test").APIRequestContext) => (await request.get(`${fixtureUrl}/__requests`)).json();
  // The middleware's canonical redirect may answer on another host name (localhost); compare path and search only.
  const pathOf = (page: Page) => { const url = new URL(page.url()); return url.pathname + url.search; };

  test("shows the range, the page numbers and the arrows; numbers, arrows and the page size navigate", async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(catalog);
    await expect(pager(page)).toContainText("Mostrando 1–20 de 76 vacantes");
    await expect(pageNumbers(page)).toHaveText(["1", "2", "3", "4"]);
    await expect(pager(page).getByRole("link", { name: "Página 1" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Primera página", "Página anterior"]) await expect(pager(page).getByRole("button", { name })).toBeDisabled();
    await expect(pager(page).getByRole("combobox", { name: "Vacantes por página" })).toContainText("20 por página");

    await pager(page).getByRole("link", { name: "Página 3" }).click();
    await expect(page).toHaveURL(`${catalog}&pagina=3`);
    await expect(pager(page)).toContainText("Mostrando 41–60 de 76 vacantes");
    await expect(page.locator("[data-jobs-position]")).toBeFocused();
    await expect(page.locator("[data-jobs-position]")).toHaveText("Página 3 de 4 · Mostrando 41–60 de 76 vacantes");
    await expect(pager(page).getByRole("link", { name: "Página 3" })).toHaveAttribute("aria-current", "page");

    await pager(page).getByRole("link", { name: "Última página" }).click();
    await expect(page).toHaveURL(`${catalog}&pagina=4`);
    await expect(pager(page)).toContainText("Mostrando 61–76 de 76 vacantes");
    for (const name of ["Página siguiente", "Última página"]) await expect(pager(page).getByRole("button", { name })).toBeDisabled();

    // A page-size change goes back to page 1 at the new size.
    await pager(page).getByRole("combobox", { name: "Vacantes por página" }).click();
    await page.getByRole("option", { name: "10 por página" }).click();
    await expect(page).toHaveURL(`${catalog}&por_pagina=10`);
    await expect(pager(page)).toContainText("Mostrando 1–10 de 76 vacantes");
    await expect(pageNumbers(page)).toHaveText(["1", "2", "3", "…", "7", "8"]);
    await expect(pager(page).getByRole("link", { name: "Página 2" })).toHaveAttribute("href", `${catalog}&pagina=2&por_pagina=10`);
    expect(await requests(request)).toEqual(["?q=catalogo-paginado", "?q=catalogo-paginado&page=3", "?q=catalogo-paginado&page=4", "?q=catalogo-paginado&limit=10"]);

    // A filter change keeps the page size and starts again from page 1.
    await pager(page).getByRole("link", { name: "Página 2" }).click();
    await expect(page).toHaveURL(`${catalog}&pagina=2&por_pagina=10`);
    await modality(page).getByRole("radio", { name: "Remoto" }).click();
    await expect(page).toHaveURL(`${catalog}&work_mode=remote&por_pagina=10`);
    await expect(navStatus(page)).toHaveText("76 vacantes");

    // A group panel applies each choice live: page 1, same page size, the scroll
    // kept, the panel still open and its note reading the new total.
    await pager(page).getByRole("link", { name: "Página 2" }).click();
    await expect(page).toHaveURL(`${catalog}&work_mode=remote&pagina=2&por_pagina=10`);
    await page.evaluate(() => window.scrollTo(0, 120));
    const panel = await openGroup(page, "Condiciones");
    await expect(panel).toContainText("Se aplica al momento · 76 vacantes");
    const scrollBefore = await page.evaluate(() => window.scrollY);
    // Click once the panel has finished opening: a click on a still-animating target makes Playwright retry with a forced
    // scrollIntoView alignment, which moves the page itself (measured: real pointer clicks mid-animation keep the scroll).
    await panel.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));
    await panel.getByRole("radio", { name: "Medio tiempo" }).click();
    await expect(page).toHaveURL(`${catalog}&work_mode=remote&work_schedule=part_time&por_pagina=10`);
    await expect(navStatus(page)).toHaveText("76 vacantes");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("radio", { name: "Medio tiempo" })).toHaveAttribute("aria-checked", "true");
    await expect(panel).toContainText("Se aplica al momento · 76 vacantes");
    // Not reset to the top; scroll anchoring may add the height of the new chip row above the list.
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(scrollBefore);
    await expect(page.getByRole("toolbar", { name: "Filtros" }).getByRole("button", { name: "Condiciones, 1 activo" })).toBeVisible();
    // «Limpiar condiciones» clears only that group.
    await panel.getByRole("button", { name: "Limpiar condiciones" }).click();
    await expect(page).toHaveURL(`${catalog}&work_mode=remote&por_pagina=10`);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  test("a page past the end redirects to the last real page; a page beyond the cap is clamped first", async ({ page, request }) => {
    await page.goto(`${catalog}&pagina=9&por_pagina=10`);
    await expect(page).toHaveURL(`${catalog}&pagina=8&por_pagina=10`);
    await expect(pager(page)).toContainText("Mostrando 71–76 de 76 vacantes");
    await page.goto(`${catalog}&pagina=60`);
    await expect.poll(() => pathOf(page)).toBe(`${catalog}&pagina=4`);
    const sent = await requests(request);
    expect(sent).toContain("?q=catalogo-paginado&page=50");
    expect(sent.some((search: string) => search.includes("page=60"))).toBe(false);
  });

  test("old cursor links open page 1 of the same search, never sending a cursor", async ({ page, request }) => {
    await page.goto(`${catalog}&pagina=3&previo=c2&cursor=c3`);
    await expect.poll(() => pathOf(page)).toBe(catalog);
    await expect(pager(page)).toContainText("Mostrando 1–20 de 76 vacantes");
    expect((await requests(request)).some((search: string) => search.includes("cursor"))).toBe(false);
  });

  test("a page link the backend rejects shows page 1 with a short notice", async ({ page }) => {
    await page.goto("/vacantes?q=pagina-rechazada&pagina=2");
    await expect(page.getByText("Ese enlace de resultados ya no era válido; te mostramos la primera página.")).toBeVisible();
    await expect(page).toHaveURL("/vacantes?q=pagina-rechazada");
    await expect(pager(page)).toContainText("Mostrando 1–3 de 3 vacantes");
  });

  test("phones show «Página X de Y» between 44 px arrows and keep the page size usable", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${catalog}&pagina=2`);
    await expect(pager(page).getByRole("list", { name: "Páginas" })).toBeHidden();
    await expect(pager(page).getByText("Página 2 de 4", { exact: true })).toBeVisible();
    for (const name of ["Primera página", "Página anterior", "Página siguiente", "Última página"]) {
      const box = await pager(page).getByRole("link", { name }).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await overflowPx(page)).toBe(0);
    await pager(page).getByRole("combobox", { name: "Vacantes por página" }).click();
    await page.getByRole("option", { name: "50 por página" }).click();
    await expect(page).toHaveURL(`${catalog}&por_pagina=50`);
    await expect(pager(page).getByText("Página 1 de 2", { exact: true })).toBeVisible();
  });
});

// S11 «Compacto con marca» (odd/tasks/public-board-chrome.md; tests/e2e/public-board-mobile.spec.ts covers the rest): below
// 768 px the modality segment and the group bar give way to one scrolling row of 44 px chips, the stuck search bar hides
// going down and comes back with «Filtros», and the batch sheet stacks «Ordenar», «Modalidad» and the four groups.
test("phones: the chips row, a search bar that comes back going up, and a near-full batch sheet with the four groups", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/vacantes?q=catalogo-paginado&state=09");
  const chips = page.getByRole("group", { name: "Filtros rápidos" });
  const filters = chips.getByRole("button", { name: "Filtros (1)" });
  await expect(filters).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Filtros" })).toBeHidden();
  await expect(modality(page)).toBeHidden();
  await expect(page.getByRole("button", { name: /aplicar filtros/i })).toHaveCount(0);
  for (const chip of await chips.getByRole("button").all()) expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Going down hides the stuck search bar; going up brings it back at the top with its own «Filtros».
  await page.mouse.wheel(0, 900);
  await expect(page.locator("[data-jobs-search-strip]")).toHaveAttribute("data-hidden", "");
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => { const y = (await searchField(page).boundingBox())!.y; return y >= 0 && y < 80; }).toBe(true);
  const stripFilters = page.locator("[data-jobs-search-strip]").getByRole("button", { name: "Filtros (1)" });
  await expect(stripFilters).toBeInViewport();

  await stripFilters.click();
  const sheet = page.getByRole("dialog", { name: "Filtros" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Ordenar", "Modalidad", "Ubicación", "Condiciones", "Salario", "Tu perfil"]);
  await expect(sheet.getByLabel("Moneda")).toBeAttached();
  await sheet.getByRole("radio", { name: "Medio tiempo" }).click();
  // Batch: nothing is requested until «Ver vacantes».
  expect(await (await request.get(`${fixtureUrl}/__requests`)).json()).toEqual(["?q=catalogo-paginado&state=09"]);
  for (const name of ["Limpiar", "Ver vacantes"]) expect((await sheet.getByRole("button", { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await sheet.getByRole("button", { name: "Ver vacantes" }).click();
  await expect(page).toHaveURL("/vacantes?q=catalogo-paginado&state=09&work_schedule=part_time");
  await expect(sheet).toBeHidden();
  await expect(chips.getByRole("button", { name: "Filtros (2)" })).toBeVisible();
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
});

test("omits unavailable optional metadata", async ({ page }) => {
  await page.goto("/vacantes?currency=MXN");
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).not.toContainText(
    /undefined|ubicación no disponible|sueldo no disponible/i,
  );
});

test("raw empty and repeated query states redirect before API access", async ({
  request,
}) => {
  for (const [raw, target] of [
    ["/vacantes?q=", "/vacantes"],
    ["/vacantes?q=&q=frontend", "/vacantes"],
  ] as const) {
    const response = await fetch(`${appUrl}${raw}`, { redirect: "manual" });
    await response.body?.cancel();
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!, appUrl);
    expect(location.pathname + location.search).toBe(target);
    await expect
      .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
      .toEqual([]);
  }
});

test("browser Back restores URL-owned control values", async ({ page }) => {
  await page.goto("/vacantes");
  await searchField(page).fill("frontend");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.waitForURL(/q=frontend/);
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  const panel = await openGroup(page, "Salario");
  await panel.getByLabel("Moneda").click();
  await page.getByRole("option", { name: "USD" }).click();
  await panel.getByLabel("Salario desde", { exact: true }).fill("1");
  await panel.getByLabel("Salario desde", { exact: true }).blur();
  await page.waitForURL(/q=frontend&salary_min=1&salary_currency=USD&salary_period=monthly&salary_basis=gross/);
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  await page.goBack();
  await expect(page).toHaveURL(/\/vacantes\?q=frontend$/);
  // The still-open panel adopts the previous URL.
  await expect(panel.getByLabel("Moneda")).toHaveText(/^MXN/);
  await expect(panel.getByLabel("Salario desde", { exact: true })).toHaveValue("");
  await expect(appliedChips(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goBack();
  await expect(page).toHaveURL(/\/vacantes$/);
  await expect(searchField(page)).toHaveValue("");
});

test("clears one scalar through its explicit «Todas» option, and another through its chip", async ({ page }) => {
  await page.goto("/vacantes?q=frontend&work_schedule=full_time&contract_type=indefinite");
  const panel = await openGroup(page, "Condiciones");
  await panel.getByRole("radiogroup", { name: "Jornada" }).getByRole("radio", { name: "Todas", exact: true }).click();
  await expect(page).toHaveURL(/\/vacantes\?q=frontend&contract_type=indefinite$/);
  await page.keyboard.press("Escape");
  await appliedChips(page).getByRole("button", { name: "Quitar filtro Tipo de contrato: Indefinido" }).click();
  await expect(page).toHaveURL(/\/vacantes\?q=frontend$/);
  await expect(appliedChips(page)).toHaveCount(0);
});

test("modified next-link clicks keep native new-tab semantics", async ({
  page,
}) => {
  await page.goto("/vacantes?work_schedule=full_time");
  const next = page.getByRole("link", { name: /siguiente/i });
  const [popup] = await Promise.all([
    page.context().waitForEvent("page"),
    next.click({ modifiers: ["ControlOrMeta"] }),
  ]);
  expect(popup).toBeTruthy();
  await expect(page).toHaveURL("/vacantes?work_schedule=full_time");
  await expect(navStatus(page)).not.toContainText(/cargando/i);
  await expect(next).not.toHaveAttribute("aria-busy", "true");
  await popup.close();
});

test("mobile filters trigger meets touch-target size and dialog exposes Cerrar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/vacantes");
  const trigger = page.getByRole("button", { name: "Filtros", exact: true });
  await expect(trigger).toBeVisible();
  const box = await trigger.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Filtros");
  const close = dialog.getByRole("button", { name: "Cerrar filtros" });
  await expect(close).toBeVisible();
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("long vacancy content remains readable", async ({ page, request }) => {
  const longTitleSegment =
    "plataformaoperativadedatosyobservabilidadintegraldistribuida";
  const longCompany =
    "Consultoría Integral de Ingeniería de Software y Datos Confiables";
  const longLocation = "Zona Metropolitana Extendida Noreste";
  // The v2 list projection owns the excerpt budget. Every code point of that
  // authoritative excerpt, plus the explicit truncation mark, reaches the DOM.
  const [longJob] = (await (await request.get(`${fixtureUrl}/v2/jobs?q=long-content`)).json()).items as { excerpt: string; excerpt_truncated: boolean }[];
  expect(longJob.excerpt_truncated).toBe(true);
  const longDescription = `${longJob.excerpt}…`;
  expect(Array.from(longDescription).length).toBeGreaterThan(220);
  const rectsOf = (locator: Locator) =>
    locator.evaluate((el) =>
      Array.from(el.getClientRects()).map((rect) => ({
        left: rect.left,
        right: rect.right,
      })),
    );

  for (const viewport of [
    { width: 375, height: 812 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/vacantes?q=long-content");
    const list = page.getByRole("list", { name: "Listado de vacantes" });
    const title = page.getByRole("link", { name: /observabilidad/i });
    const company = list.getByText(longCompany);
    // Phones (S11, L27) show it in the compact card's «location · modality» line; from 768 px up in the compact card's
    // «place · modality · date» line (T6, odd/tasks/ui-audit-fixes.md L14), cut with «…» when it does not fit.
    const location = list.getByText(longLocation).filter({ visible: true });

    // Every supplied long text renders inside the semantic row.
    await expect(title).toBeVisible();
    await expect(title).toContainText(longTitleSegment);
    await expect(company).toBeVisible();
    await expect(location).toBeVisible();
    await expect(list).toContainText("$1,234,567 – $98,765,432");
    await expect(list).toContainText("MXN");
    await expect(list).toContainText("Mensual · Bruto");

    // The row and the whole document stay inside the viewport.
    const listBox = await list.boundingBox();
    expect(listBox).not.toBeNull();
    expect(listBox!.x).toBeGreaterThanOrEqual(0);
    expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(viewport.width);
    const documentWidth = await page.evaluate(() => ({
      scrollWidth: document.scrollingElement!.scrollWidth,
      clientWidth: document.scrollingElement!.clientWidth,
    }));
    expect(documentWidth.scrollWidth).toBeLessThanOrEqual(
      documentWidth.clientWidth,
    );

    // The card keeps its canonical CTA; the description, conditions and level live on the detail only (T6 compact card at
    // 1280, S11 phone card at 375): the excerpt is not in the list at all.
    await expect(list).toContainText("Híbrido");
    await expect(list).toContainText("Ver vacante");
    for (const value of ["Servicios profesionales", "Líder", longJob.excerpt]) await expect(list).not.toContainText(value);

    // What may clip, and only by rule: on phones nothing; from 768 px the title (two-line clamp), the company and the
    // «place · modality» line (one line, «…») and skill chips («…»). Hidden parts (display: none) never count.
    const row = list.locator(":scope > li");
    const clipping = await row.evaluate((li) => {
      const allowed = (el: Element) => el.matches("h3 a, [data-slot=card-description], [data-public-card-where], [data-skill], [data-skill] > span, [data-public-card-skills]");
      const clipped = [li, ...li.querySelectorAll("h3, div, span, a, p, ul, li")].filter((el) => {
        if (el.getClientRects().length === 0 || el.matches(".sr-only")) return false;
        const style = getComputedStyle(el);
        return style.textOverflow === "ellipsis" || el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      });
      return { unexpected: clipped.filter(el => !allowed(el)).map(el => el.outerHTML.slice(0, 80)), allowed: clipped.filter(allowed).length };
    });
    expect(clipping.unexpected).toEqual([]);
    if (viewport.width === 375) expect(clipping.allowed).toBe(0);

    // Native Card composition: on phones header, content and footer are stacked; from 768 px the card is one grid (T6)
    // whose areas (header, salary, skills, actions) never overlap. Everything stays inside the row.
    const childBoxes = await row.locator('[data-slot="card"]').evaluate((card, phone) => {
      const parts = phone ? Array.from(card.children) : ["[data-slot=card-header]", "[data-public-salary-slot]", "[data-public-card-skills]", "[data-public-card-actions]"]
        .map(selector => card.querySelector(selector)).filter((node): node is Element => node !== null);
      return parts.map((child) => {
        const box = child.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
      });
    }, viewport.width === 375);
    expect(childBoxes.length).toBeGreaterThanOrEqual(3);
    test.info().annotations.push({ type: `board card regions @${viewport.width}`, description: JSON.stringify(childBoxes) });
    for (let index = 0; index < childBoxes.length; index++) {
      const box = childBoxes[index];
      expect(box.left).toBeGreaterThanOrEqual(listBox!.x);
      expect(box.right).toBeLessThanOrEqual(listBox!.x + listBox!.width);
      if (viewport.width === 375 && index > 0) expect(childBoxes[index - 1].bottom).toBeLessThanOrEqual(box.top + 1);
      if (viewport.width !== 375) for (const other of childBoxes.slice(index + 1)) {
        const overlaps = box.left < other.right - 1 && other.left < box.right - 1 && box.top < other.bottom - 1 && other.top < box.bottom - 1;
        expect(overlaps, JSON.stringify([box, other])).toBe(false);
      }
    }

    // Every rendered text range stays horizontally inside the viewport.
    for (const text of [title, company, location]) {
      for (const rect of await rectsOf(text)) {
        expect(rect.left).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(viewport.width);
      }
    }

    // The narrow viewport wraps the long title onto multiple rendered lines.
    if (viewport.width === 375) {
      expect((await rectsOf(title)).length).toBeGreaterThanOrEqual(2);
    }
  }
});

// Task 8.4 / C2 — visibility freshness: hiding and re-showing the fixture
// vacancy must flip the rendered list across separate request-time renders
// (fresh document requests), which is only possible with dynamic `no-store`
// reads; no same-document client cache can serve the mutated state.
test("C2: visibility mutations flip the rendered list across separate request-time renders", async ({
  page,
  request,
}) => {
  // Select only the mutable vacancy: the v2 default pool has other jobs.
  // Visible → hidden.
  await page.goto("/vacantes?q=frontend");
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  const hide = await request.get(`${fixtureUrl}/__visibility?hidden=1`);
  expect(hide.status()).toBe(200);
  expect(await hide.json()).toEqual({ ok: true, hidden: true });
  await page.reload();
  await expect(noResults(page)).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);

  // Hidden → visible: the next request-time render restores the vacancy.
  const show = await request.get(`${fixtureUrl}/__visibility?hidden=0`);
  expect(show.status()).toBe(200);
  expect(await show.json()).toEqual({ ok: true, hidden: false });
  await page.reload();
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
  await expect(noResults(page)).toHaveCount(0);
});

// Task 8.4 / C2 — completed-response buffering matrix (list half): each
// navigation arms a deterministic fixture delay, captures the document
// response, waits until that HTTP response completes, and only then asserts
// the final document state (correctness never depends on partial streams).
test("C2: buffered list success renders final rows after the response completes", async ({
  page,
  request,
}) => {
  const armed = await request.get(`${fixtureUrl}/__delay?ms=300`);
  expect(armed.status()).toBe(200);
  expect(await armed.json()).toEqual({ ok: true, ms: 300 });
  const response = await page.goto("/vacantes");
  expect(response?.status()).toBe(200);
  await response!.finished();
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText("Ingeniera Frontend");
});

test("C2: buffered list empty renders the final empty state after the response completes", async ({
  page,
  request,
}) => {
  const armed = await request.get(`${fixtureUrl}/__delay?ms=300`);
  expect(armed.status()).toBe(200);
  const response = await page.goto("/vacantes?q=empty");
  expect(response?.status()).toBe(200);
  await response!.finished();
  await expect(noResults(page)).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);
});

test("C2: buffered list error renders the final retryable state after the response completes", async ({
  page,
  request,
}) => {
  const armed = await request.get(`${fixtureUrl}/__delay?ms=300`);
  expect(armed.status()).toBe(200);
  const response = await page.goto("/vacantes?q=error");
  await response!.finished();
  expect(response?.status()).toBe(500);
  await expect(listErrorAlert(page)).toBeVisible();
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toHaveCount(0);
});

    test("renders only the USD target when every list predicate is active", async ({
      page,
      request,
    }) => {
      // Every supported list predicate is active at once. The URL owns the
      // canonical conjunctive state, and the fixture must answer it with the
      // single vacancy matching all six predicates, never an OR of them.
      const conjunctiveSearch =
        "?q=conjuntiva&state=19&work_mode=remote&seniority=senior&work_schedule=full_time&salary_min=1&salary_currency=USD&salary_period=monthly&salary_basis=gross";
      await page.goto(`/vacantes${conjunctiveSearch}`);
      await expect(page).toHaveURL(`/vacantes${conjunctiveSearch}`);

      // The real list UI reflects the URL-owned active predicates.
      await expect(searchField(page)).toHaveValue("conjuntiva");
      await expect(modality(page).getByRole("radio", { name: "Remoto" })).toHaveAttribute("aria-checked", "true");
      await expect(appliedChips(page).getByRole("button", { name: "Quitar filtro Salario: Desde $1 USD mensual bruto" })).toBeVisible();

      // One exact server request carries all six predicates AND-shaped.
      await expect
        .poll(async () => (await request.get(`${fixtureUrl}/__requests`)).json())
        .toEqual([conjunctiveSearch]);

      // Only the one vacancy matching every active predicate may render.
      const list = page.getByRole("list", { name: "Listado de vacantes" });
      await expect(list.locator(":scope > li")).toHaveCount(1);
      await expect(list).toContainText("Analista Conjuntiva de Datos");
      await expect(list.getByText("$100,000 – $120,000")).toBeVisible();
      await expect(list).toContainText("USD");

      // Each decoy fails exactly one predicate, so an OR evaluation would
      // leak at least one decoy into the rendered list; AND must hide all.
      for (const decoy of [
        "Desarrolladora Senior de Plataformas",
        "Ingeniera Conjuntiva Lead",
        "Diseñadora Conjuntiva Híbrida",
        "Scrum Master Conjuntiva",
        "QA Conjuntiva Guadalajara",
        "DevOps Conjuntiva MXN",
      ])
        await expect(list).not.toContainText(decoy);
    });
test("reflects request-time vacancy visibility across separate renders", async ({
  page,
  request,
}) => {
  // The fixture owns the vacancy's visibility; every `page.goto` is a
  // separate request-time render that must consume the fixture state at
  // that request (`cache: "no-store"`, no ISR, no cross-request cache).
  const setVisibility = (visible: boolean) =>
    request.get(
      `${fixtureUrl}/__visibility?id=${MAIN_VACANCY_ID}&visible=${visible}`,
    );
  const requestHistory = async () =>
    (await (await request.get(`${fixtureUrl}/__requests`)).json()) as string[];
  const expectRequestLog = (renderCount: number) =>
    expect
      .poll(requestHistory)
      .toEqual(Array.from({ length: renderCount }, () => "?q=frontend"));

  // Hidden→visible: restrict the query to the mutable vacancy, so hiding it
  // empties this result set even though the v2 default pool has other jobs.
  await setVisibility(false);
  await page.goto("/vacantes?q=frontend");
  await expect(page.getByRole("main")).not.toContainText(MAIN_VACANCY_TITLE);
  await expect(noResults(page)).toBeVisible();
  await expectRequestLog(1);

  // The mutation lands out of band; only a fresh request-time render
  // observes it: the same canonical URL now surfaces the vacancy.
  await setVisibility(true);
  await page.goto("/vacantes?q=frontend");
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText(MAIN_VACANCY_TITLE);
  await expectRequestLog(2);

  // Visible→hidden: a new render must drop the vacancy again.
  await setVisibility(false);
  await page.goto("/vacantes?q=frontend");
  await expect(page.getByRole("main")).not.toContainText(MAIN_VACANCY_TITLE);
  await expect(noResults(page)).toBeVisible();
  await expectRequestLog(3);
});

test("buffers each completed list response with its final state", async ({
  page,
}) => {
  const completedStatuses: number[] = [];
  await bufferMainDocuments(page, "**/vacantes*", completedStatuses);

  const success = await page.goto("/vacantes");
  expect(success?.status()).toBe(200);
  expect(completedStatuses).toEqual([200]);
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toContainText(MAIN_VACANCY_TITLE);

  const empty = await page.goto("/vacantes?q=empty");
  expect(empty?.status()).toBe(200);
  expect(completedStatuses).toEqual([200, 200]);
  await expect(noResults(page)).toBeVisible();
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toHaveCount(0);

  // L17: a failed list read answers 500 (the route error boundary), never a 200 the CDN could share.
  const failure = await page.goto("/vacantes?q=error");
  expect(failure?.status()).toBe(500);
  expect(completedStatuses).toEqual([200, 200, 500]);
  await expect(listErrorAlert(page)).toContainText("Vuelve a intentarlo");
  await expect(page.getByRole("list", { name: "Listado de vacantes" })).toHaveCount(0);
});

    test("renders the real list error boundary with one h1", async ({ page }) => {
  await page.goto(errorHarnessUrl);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "No se pudieron cargar las vacantes",
    }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
});

test("keeps button-styled board navigation on real links without native-button diagnostics", async ({
  page,
}) => {
  // These five button-styled board actions must render native anchors, with
  // correct link roles and no native-button diagnostics.
  const diagnostics: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && NATIVE_BUTTON_DIAGNOSTIC.test(message.text()))
      diagnostics.push(message.text().split("\n")[0]);
  });
  // A group panel opens only hydrated, which also flushes diagnostics.
  // Every action remains an anchor, including StateCard's composed Button.
  const expectHydrated = async () => {
    await openGroup(page, "Salario");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  // The route error boundary has no filter bar: the header's session slot resolves only on the client (hydrated), and
  // «Reintentar» is a real, enabled button.
  const expectErrorHydrated = async () => {
    await expect(listErrorAlert(page).getByRole("button", { name: "Reintentar" })).toBeEnabled();
    await expect(page.locator("[data-pf-session-slot] [aria-busy=true]")).toHaveCount(0, { timeout: 30_000 });
  };
  const expectActionLink = async (link: Locator, href: string | RegExp) => {
    await expect(link).toHaveAttribute("href", href);
    const semantics = await link.evaluate(el => ({
      tag: el.tagName, role: el.getAttribute("role"), type: el.getAttribute("type"), slot: el.getAttribute("data-slot"),
    }));
    // StateCard composes the shared Button as an explicit nativeButton=false
    // anchor. Both paths must retain real link semantics, never role=button.
    expect(semantics).toEqual(semantics.slot === "button"
      ? { tag: "A", role: "link", type: null, slot: "button" }
      : { tag: "A", role: null, type: null, slot: null });
    await expect(link).toBeVisible();
  };
  const states = [
    { url: "/vacantes", actions: [[/página siguiente/i, /^\/vacantes\?pagina=2$/]], hydrated: expectHydrated },
    { url: "/vacantes?q=empty", actions: [[/^limpiar filtros$/i, "/vacantes"]], hydrated: expectHydrated },
    { url: "/vacantes?q=empty&work_mode=remote", actions: [[/^limpiar filtros$/i, "/vacantes?q=empty"]], hydrated: expectHydrated },
    // Retrying is an action (a button that reloads the server data); the
    // error boundary's navigation link is the way back to the site (L17).
    { url: "/vacantes?q=error", actions: [[/volver al inicio/i, MARKETING]], hydrated: expectErrorHydrated },
  ] as const;
  for (const { url, actions, hydrated } of states) {
    await page.goto(url);
    for (const [name, href] of actions)
      await expectActionLink(page.getByRole("main").getByRole("link", { name }), href);
    await hydrated();
  }
  // The phone sheet's batch actions are buttons (they edit and apply the draft), not links.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/vacantes");
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveAccessibleName("Filtros");
  for (const name of ["Limpiar", "Ver vacantes"]) await expect(sheet.getByRole("button", { name, exact: true })).toBeVisible();
  expect(diagnostics).toEqual([]);
});
