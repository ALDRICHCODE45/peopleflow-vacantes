/* Per-phone + full-artboard screenshots: node design/board-mobile/_src/shots.mjs [NN] */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..");
const { chromium } = createRequire("/tmp/pf-chrome/frontend/package.json")("@playwright/test");
const only = process.argv[2];
const files = JSON.parse(readFileSync(join(dir, "design.json"), "utf8")).artboards.map((a) => a.file).filter((f) => !only || f.startsWith(only));
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const f of files) {
  const n = f.slice(0, 2);
  const ctx = await browser.newContext({ viewport: { width: 1660, height: 1000 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("file://" + join(dir, f));
  await page.waitForTimeout(2500);
  const ids = await page.$$eval(".ph", (els) => els.map((e) => e.dataset.frame));
  for (const id of ids) await page.locator(`.ph[data-frame="${id}"]`).screenshot({ path: join(dir, "audit", `${n}-${id}.png`) });
  await page.screenshot({ path: join(dir, "audit", `${n}-artboard.png`), fullPage: true });
  console.log(f, ids.join(""));
  await ctx.close();
}
await browser.close();
