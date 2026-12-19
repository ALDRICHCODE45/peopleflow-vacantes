/* Desktop thumbnail of the live board (proves desktop unchanged). node design/board-mobile/_src/desk-thumb.mjs */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire("/tmp/pf-chrome/frontend/package.json")("@playwright/test");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const scheme of ["dark", "light"]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, deviceScaleFactor: 0.5 });
  const p = await ctx.newPage();
  await p.goto("https://app.staging.peopleflow.tech/vacantes", { waitUntil: "networkidle", timeout: 60000 });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: join(here, `../audit/baseline/desktop-1440-${scheme}.jpg`), type: "jpeg", quality: 70 });
  await ctx.close();
}
await browser.close();
