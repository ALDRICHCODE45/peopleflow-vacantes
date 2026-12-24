/* Live /vacantes on staging at the desktop widths of this design. node design/board-desktop-card/_src/baseline.mjs */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../audit/baseline");
const req = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = req("@playwright/test");
const URL = "https://app.staging.peopleflow.tech/vacantes";
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const log = [];
for (const [w, h, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [1024, 768, "light"], [768, 1024, "light"]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  try {
    await page.goto(URL, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2000);
    const name = `${w}-${scheme}`;
    await page.screenshot({ path: join(out, `${name}.png`) });
    const m = await page.evaluate(() => {
      const y = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return Math.round(b.top + scrollY); };
      return { scrollW: document.documentElement.scrollWidth, h1: y("h1"), listHeading: y("main h2"), font: getComputedStyle(document.body).fontFamily.slice(0, 60) };
    });
    log.push({ name, ...m });
  } catch (e) { log.push({ w, scheme, error: String(e).slice(0, 200) }); }
  await ctx.close();
}
console.log(JSON.stringify(log, null, 1));
await browser.close();
