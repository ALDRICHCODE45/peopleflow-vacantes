import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Opt-in isolated fixture: no product route, session, backend or simulated save.
const origin = process.env.PLAYWRIGHT_FEEDBACK_ORIGIN;
test.skip(!origin, "Run the dedicated UI feedback fixture first (see UI rules)." );

const notice = "[data-pf-toast]:not([data-ending-style])";

for (const theme of ["light", "dark"] as const) {
  test(`notifications follow manual ${theme} tokens rather than the OS @a11y`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme === "light" ? "dark" : "light", reducedMotion: "reduce" });
    await page.goto(origin!);
    await page.evaluate((value) => {
      document.documentElement.classList.toggle("dark", value === "dark");
      document.documentElement.dataset.theme = value;
    }, theme);
    for (const name of ["Con explicación", "Persona", "Error"]) await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator(notice)).toHaveCount(3);
    await expect(page.getByRole("region", { name: "Avisos" })).toHaveAttribute("aria-live", "polite");
    const [actual, expected] = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.background = "var(--popover)";
      document.body.append(probe);
      const colors = [document.querySelector("[data-pf-toast]")!, probe].map(node => getComputedStyle(node).backgroundColor);
      probe.remove();
      return colors;
    });
    expect(actual).toBe(expected);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test("a notice waits for who reads it, and is closed with the keyboard without closing the dialog", async ({ page }) => {
  await page.goto(origin!);
  await page.getByRole("button", { name: "Abrir diálogo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Error", exact: true }).click();
  await page.locator(notice).hover();
  // Its whole life and some more.
  await page.waitForTimeout(13_000);
  await expect(page.locator(notice)).toBeVisible();
  await page.getByRole("button", { name: "Cerrar aviso" }).click();
  await expect(page.locator(notice)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Información", exact: true }).press("Enter");
  await page.keyboard.press("F6");
  await page.keyboard.press("Tab");
  await expect(page.locator(notice)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(notice)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Información", exact: true })).toBeFocused();
});

test("on a phone it sits over the foot of an open panel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(origin!);
  await page.getByRole("button", { name: "Abrir panel" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Persona", exact: true }).click();
  await expect(async () => {
    const [card, foot] = await Promise.all([page.locator(notice).boundingBox(), page.locator('[data-slot="sheet-footer"]').boundingBox()]);
    expect(card!.y + card!.height).toBeLessThanOrEqual(foot!.y);
  }).toPass();
});

test("long words and reduced motion stay within a small viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(origin!);
  await expect(page.getByRole("status", { name: "Procesando prueba" })).toBeVisible();
  await expect(page.locator('[data-slot="skeleton"]').first()).toHaveCSS("animation-iteration-count", "1");
  await page.getByRole("button", { name: "Texto larguísimo", exact: true }).click();
  const box = await page.locator(notice).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(await page.locator(notice).evaluate(node => node.scrollWidth > node.clientWidth)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
