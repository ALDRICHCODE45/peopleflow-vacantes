/** Enter pressed on an access form before the page is ready: before React runs, and while the session check is pending. */
import { expect, test, type Page } from "@playwright/test";

const LOGINS = ["/empresa/login", "/candidato/login"] as const;
const SIGN_UPS = ["/empresa/registro", "/candidato/registro"] as const;
const PASSWORD = "Fixture#Pass2026";
const COMPILE = { timeout: 30_000 };

const email = (page: Page) => page.locator('main form input[name="email"]');
const password = (page: Page) => page.locator('main form input[name="password"]');

/** Holds the session check until the returned function is called. */
async function holdSessionCheck(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/auth/session", async (route) => { await gate; await route.continue(); });
  return () => release();
}

test.beforeEach(() => test.setTimeout(120_000));

for (const path of [...LOGINS, ...SIGN_UPS]) {
  test.describe(`${path} before JavaScript runs`, () => {
    test.use({ javaScriptEnabled: false });
    test("Enter never puts the typed data in the address", async ({ page }) => {
      await page.goto(path);
      await email(page).fill("laura@empresa.mx");
      await password(page).fill(PASSWORD);
      await password(page).press("Enter");
      // Time for a navigation that must not happen.
      await page.waitForTimeout(1500);
      expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
      await expect(password(page)).toHaveValue(PASSWORD);
    });
  });
}

for (const path of LOGINS) {
  test.describe(`${path} while the session check is pending`, () => {
    test.use({ contextOptions: { reducedMotion: "reduce" } });

    test("a complete form waits and is sent by itself when the check ends", async ({ page }) => {
      const release = await holdSessionCheck(page);
      const sent: string[] = [];
      await page.route("**/api/auth/callback/password*", async (route) => {
        sent.push(route.request().method());
        await route.fulfill({ status: 401, json: { url: "http://127.0.0.1:3100/api/auth/error?error=invalid_credentials" } });
      });
      await page.goto(path);
      const submit = page.locator('main form button[type="submit"]');
      await expect(submit).toBeEnabled(COMPILE);
      await email(page).fill("laura@empresa.mx");
      await password(page).fill(PASSWORD);
      await password(page).press("Enter");
      await expect(submit).toHaveText("Ingresando…");
      expect(sent).toEqual([]);
      release();
      await expect(submit).toHaveText("Ingresar", COMPILE);
      expect(sent).toEqual(["POST"]);
    });

    test("an empty form is marked at once", async ({ page }) => {
      await holdSessionCheck(page);
      await page.goto(path);
      await expect(page.locator('main form button[type="submit"]')).toBeEnabled(COMPILE);
      await email(page).press("Enter");
      await expect(page.getByText("Escribe tu correo.")).toBeVisible();
    });

    test("what was typed before React ran is not lost", async ({ page }) => {
      let release = () => {};
      const gate = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/_next/static/**/*.js*", async (route) => { await gate; await route.continue(); });
      await page.goto(path, { waitUntil: "commit" });
      const submit = page.locator('main form button[type="submit"]');
      await expect(submit).toBeDisabled();
      await email(page).fill("laura@empresa.mx");
      release();
      await expect(submit).toBeEnabled(COMPILE);
      await email(page).press("Enter");
      await expect(page.getByText("Escribe tu contraseña.")).toBeVisible();
      await expect(page.getByText("Escribe tu correo.")).toHaveCount(0);
      await expect(email(page)).toHaveValue("laura@empresa.mx");
    });
  });
}
