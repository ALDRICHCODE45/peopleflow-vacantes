/* Crops the intro of each artboard for review: node design/board-desktop-card/_src/crop.mjs */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire("/tmp/pf-chrome/frontend/package.json")("@playwright/test");
const b = await chromium.launch();
for (const f of ["01-compacta", "02-compacta-lista-densa"]) {
  const p = await (await b.newContext({ viewport: { width: 1800, height: 1000 } })).newPage();
  await p.goto("file://" + join(dir, f + ".html")); await p.waitForTimeout(300);
  await p.screenshot({ path: join(dir, `audit/${f.slice(0, 2)}-intro.png`), clip: { x: 0, y: 0, width: 1800, height: 1000 } });
}
await b.close();
