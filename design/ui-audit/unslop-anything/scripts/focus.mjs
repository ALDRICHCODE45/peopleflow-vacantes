// Keyboard focus visibility: Tab N times, wait, record the computed focus style and a clip screenshot per stop.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const OUT = "/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend/design/ui-audit/unslop-anything";
const [url, label, n = "20", storage, w = "1440"] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(w), height: 900 }, locale: "es-MX", storageState: storage && storage !== "-" ? storage : undefined });
const page = await ctx.newPage();
await page.goto(url, { timeout: 180000 }); await page.waitForTimeout(2000);
const res = [];
for (let i = 0; i < Number(n); i++) {
  await page.keyboard.press("Tab"); await page.waitForTimeout(350);
  const info = await page.evaluate(() => {
    const e = document.activeElement; if (!e || e === document.body) return null;
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    const name = (e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 36);
    const ring = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || /\d+px\s+\d+px\s+\d+px\s+[1-9]/.test(s.boxShadow) && !/rgba\(0, 0, 0, 0\)/.test(s.boxShadow.split("),").pop());
    return { tag: e.tagName.toLowerCase(), name, outline: `${s.outlineStyle} ${s.outlineWidth}`, shadow: s.boxShadow.slice(0, 90), ring, box: [r.x, r.y, r.width, r.height].map(Math.round) };
  });
  if (!info) { res.push(null); continue; }
  const [x, y, bw, bh] = info.box;
  if (bw > 0 && y >= 0 && y < 890) {
    const clip = { x: Math.max(0, x - 12), y: Math.max(0, y - 12), width: Math.min(bw + 24, Number(w) - Math.max(0, x - 12)), height: Math.min(bh + 24, 900 - Math.max(0, y - 12)) };
    info.shot = `shots/focus-${label}-${String(i + 1).padStart(2, "0")}.png`;
    await page.screenshot({ path: `${OUT}/${info.shot}`, clip });
  }
  res.push(info);
}
fs.writeFileSync(`${OUT}/data/focus-${label}.json`, JSON.stringify(res, null, 2));
for (const [i, r] of res.entries()) console.log(i + 1, r ? `${r.tag} "${r.name}" ring=${r.ring} outline=${r.outline} shadow=${r.shadow.slice(0, 50)}` : "body");
await browser.close();
