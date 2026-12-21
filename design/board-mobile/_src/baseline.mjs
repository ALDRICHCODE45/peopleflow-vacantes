/* Baseline of the live board on phones. node design/board-mobile/_src/baseline.mjs */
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
async function shot(name, { w = 390, h = 844, scheme = "dark", font = null, act = null }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await page.goto(URL, { waitUntil: "networkidle", timeout: 60000 });
    if (font) await page.addStyleTag({ content: `html{font-size:${font}% !important}` });
    await page.waitForTimeout(2000);
    if (act) await act(page);
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const m = await page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return Math.round(b.top + scrollY); };
      return { scrollW: document.documentElement.scrollWidth, innerW: innerWidth, h1: r("h1"), firstCard: r("main article, main [role=region], main ul li article"), scrollY };
    });
    log.push({ name, ...m });
  } catch (e) { log.push({ name, error: String(e).slice(0, 200) }); }
  await ctx.close();
}
const openMenu = async (p) => { const b = p.locator('header button[aria-label*="menú" i], header button[aria-label*="menu" i]').first(); await b.click(); };
const scrolled = async (p) => { await p.mouse.wheel(0, 700); await p.waitForTimeout(600); await p.mouse.wheel(0, -120); };
await shot("390-dark-top", { scheme: "dark" });
await shot("390-light-top", { scheme: "light" });
await shot("390-dark-menu", { scheme: "dark", act: openMenu });
await shot("390-dark-scrolled", { scheme: "dark", act: async (p) => { await p.evaluate(() => scrollTo(0, 600)); } });
await shot("390-dark-scrolled-up", { scheme: "dark", act: scrolled });
await shot("360-115-dark-top", { w: 360, h: 800, scheme: "dark", font: 115 });
await shot("360-115-light-menu", { w: 360, h: 800, scheme: "light", font: 115, act: openMenu });
console.log(JSON.stringify(log, null, 1));
await browser.close();
