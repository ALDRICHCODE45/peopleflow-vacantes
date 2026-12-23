import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test } from "@playwright/test";

import { OWNER_NAME, signInOwner } from "./employer-session";

const SETTINGS = "/empresa/configuracion";
const OWNER_SIDEBAR = [
  "/empresa/auditoria", SETTINGS, "/empresa/dashboard", "/empresa/equipo", "/empresa/metricas", "/empresa/sitio", "/empresa/talento", "/empresa/vacantes",
];

// Dev-mode first compiles of the auth and panel routes are slow; the checks themselves are short.
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

test.beforeEach(async ({ page, request }) => {
  test.skip(Boolean(process.env.PLAYWRIGHT_APP_ORIGIN) && !process.env.COGNITO_MOCK_ORIGIN, "Signs in against a mock Cognito");
  await signInOwner(page, request);
});

test("employer sidebar and keyboard account menu expose only implemented destinations", async ({ page }) => {
  await page.goto("/empresa/dashboard");
  const sidebar = page.locator("[data-slot='sidebar-content']");
  // Everything an owner sees; «Métricas» and «Auditoría» appear once the membership is known.
  await expect(sidebar.getByRole("link")).toHaveCount(OWNER_SIDEBAR.length);
  expect(await sidebar.getByRole("link").evaluateAll(links => links.map(link => link.getAttribute("href")).sort())).toEqual(OWNER_SIDEBAR);
  await sidebar.getByRole("link", { name: "Configuración", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${SETTINGS}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Configuración", exact: true })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(OWNER_NAME) }).focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText(["Configuración", "Equipo", "Sitio de empleo", "Mi historial de vacantes", "Cerrar sesión"]);
  for (const [name, href] of [["Configuración", SETTINGS], ["Equipo", "/empresa/equipo"], ["Sitio de empleo", "/empresa/sitio"], ["Mi historial de vacantes", "/empresa/mi-historial"]]) {
    await expect(menu.getByRole("menuitem", { name, exact: true })).toHaveAttribute("href", href);
  }
  await menu.getByRole("menuitem", { name: "Equipo", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/empresa\/equipo$/);
  await expect(page.getByRole("heading", { level: 1, name: "Equipo", exact: true })).toBeVisible();
});

test("the theme applies at once and persists; what is not available yet offers nothing to switch", async ({ page }) => {
  await page.goto(SETTINGS);
  const workspace = page.locator("[data-pf-employer-settings-workspace]");
  const theme = workspace.getByRole("group", { name: "Tema de la interfaz", exact: true });
  await theme.getByRole("button", { name: "Oscuro", exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.getItem("pf-theme"))).toBe("dark");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(theme.getByRole("button", { name: "Oscuro", exact: true })).toHaveAttribute("aria-pressed", "true");

  const soon = workspace.getByRole("region", { name: "Próximamente", exact: true });
  await expect(soon.getByText("Seguridad", { exact: true })).toBeVisible();
  await expect(soon.locator("a, button, input, [role='switch']")).toHaveCount(0);
});

for (const [name, width, colorScheme] of [["desktop", 1440, "light"], ["mobile", 375, "dark"]] as const) {
  test(`settings has accessible sections without overflow on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto(SETTINGS);
    const workspace = page.locator("[data-pf-employer-settings-workspace]");
    for (const section of ["Organización", "Preferencias", "Próximamente"]) {
      await expect(workspace.getByRole("heading", { level: 2, name: section, exact: true })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await workspace.locator("[data-slot='item-description']").evaluateAll(nodes => nodes.every(node => node.scrollHeight <= node.clientHeight + 1))).toBe(true);
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations.filter(entry => ["serious", "critical"].includes(entry.impact ?? ""))).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: test.info().outputPath(`employer-settings-${name}.png`), fullPage: true });
  });
}
