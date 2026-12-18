/* Baseline screenshots of the live board and the marketing hero. node design/board-signature/_src/baseline.mjs */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../audit/baseline");
const req = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = req("@playwright/test");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const targets = [["board", "https://app.staging.peopleflow.tech/vacantes"], ["site", "https://staging.peopleflow.tech/"]];
for (const [name, url] of targets) for (const scheme of ["dark", "light"]) for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, colorScheme: scheme, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, `${name}-${scheme}-${w}.png`), fullPage: name === "board" });
    console.log("ok", name, scheme, w, await page.evaluate(() => document.documentElement.scrollHeight));
  } catch (e) { console.log("fail", name, scheme, w, String(e).slice(0, 200)); }
  await ctx.close();
}
await browser.close();
