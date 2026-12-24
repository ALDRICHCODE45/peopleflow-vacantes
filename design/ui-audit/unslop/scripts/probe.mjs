// Audit-only probe: prints computed styles for selectors on a URL. Usage: node probe.mjs <url> <width> <scheme> '<selector>'...
import { createRequire } from "node:module";
const require = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = require("@playwright/test");
const [url, width, scheme, ...sels] = process.argv.slice(2);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: Number(width), height: 900 }, colorScheme: scheme })).newPage();
await p.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
await p.waitForTimeout(1200);
for (const s of sels) {
  const r = await p.evaluate((s) => [...document.querySelectorAll(s)].slice(0, 6).map((el) => {
    const c = getComputedStyle(el); const r = el.getBoundingClientRect();
    return `${s} «${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 40).replace(/\n/g, " ")}» font=${c.fontFamily.split(",")[0]} ${c.fontSize}/${c.fontWeight} ls=${c.letterSpacing} ws=${c.wordSpacing} color=${c.color} bg=${c.backgroundColor} radius=${c.borderRadius} h=${Math.round(r.height)} w=${Math.round(r.width)} x=${Math.round(r.x)} y=${Math.round(r.y)} tt=${c.textTransform} trans=${c.transitionProperty}`;
  }), s);
  console.log(r.join("\n") || `${s}: none`);
}
await b.close();
