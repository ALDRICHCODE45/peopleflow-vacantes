// Does a sticky/fixed bar cover the keyboard-focused field? (WCAG 2.4.11) Tab through a page at 390 and test each stop.
import { createRequire } from "node:module";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const [url, storage, n = "40", w = "390", h = "844"] = process.argv.slice(2);
const b = await chromium.launch(); const c = await b.newContext({ storageState: storage === "-" ? undefined : storage, viewport: { width: +w, height: +h }, isMobile: true, hasTouch: true });
const p = await c.newPage(); await p.goto(url, { timeout: 180000 }); await p.waitForTimeout(3000);
let hits = 0;
for (let i = 0; i < +n; i++) {
  await p.keyboard.press("Tab"); await p.waitForTimeout(250);
  const r = await p.evaluate(() => {
    const e = document.activeElement; if (!e || e === document.body) return null;
    const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (y < 0 || y > innerHeight) return { name: e.textContent?.trim().slice(0, 30), off: true };
    const top = document.elementFromPoint(x, y);
    const covered = top && top !== e && !e.contains(top) && !top.contains(e);
    let bar = null; if (covered) { let t = top; while (t && t !== document.body) { const s = getComputedStyle(t); if (s.position === "fixed" || s.position === "sticky") { bar = (t.getAttribute("data-pf-draft-save-bar") !== null ? "[data-pf-draft-save-bar] " : "") + t.tagName + "." + String(t.className).split(" ")[0]; break; } t = t.parentElement; } }
    return { name: (e.getAttribute("aria-label") || e.textContent || e.getAttribute("name") || "").trim().slice(0, 40), covered: !!covered, bar, y: Math.round(r.top) };
  });
  if (r?.covered) { hits++; console.log(i + 1, JSON.stringify(r)); }
}
console.log("covered stops:", hits); await b.close();
