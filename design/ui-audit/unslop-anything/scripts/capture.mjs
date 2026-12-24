// Audit capture (read-only): screenshots + unslop-anything DOM probe per page, width and scheme.
// Usage: node capture.mjs <plan.json>   plan: { storage?: path, pages: [{name,url,widths?,schemes?,full?,wait?}] }
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const OUT = "/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend/design/ui-audit/unslop-anything";
const PROBE = "/home/aldrich_coder45/.agents/skills/unslop-anything/scripts/dom-probe.js";
const plan = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const results = {};
const browser = await chromium.launch();
for (const p of plan.pages) {
  for (const scheme of p.schemes ?? ["light", "dark"]) {
    for (const w of p.widths ?? [1440, 390]) {
      const ctx = await browser.newContext({
        viewport: { width: w, height: w > 800 ? 900 : 844 }, colorScheme: scheme, reducedMotion: "reduce",
        storageState: plan.storage, locale: "es-MX",
      });
      const page = await ctx.newPage();
      const key = `${p.name}@${w}-${scheme}`;
      const consoleErrors = [];
      page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200)); });
      const t0 = Date.now();
      try {
        const resp = await page.goto(p.url, { waitUntil: "load", timeout: 120000 });
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(p.wait ?? 1200);
        const file = `shots/${p.name}-${w}-${scheme}.png`;
        await page.screenshot({ path: path.join(OUT, file), fullPage: p.full ?? true });
        let probe = null;
        if (scheme === "light" || p.probeDark) {
          await page.addScriptTag({ path: PROBE });
          probe = await page.evaluate(() => window.unslopProbe({ vocab: ["TODO", "mock", "prototipo", "placeholder"] }));
        }
        results[key] = { status: resp?.status(), finalUrl: page.url(), ms: Date.now() - t0, title: await page.title(), shot: file, probe, consoleErrors: consoleErrors.slice(0, 5) };
      } catch (e) {
        results[key] = { error: String(e).slice(0, 300) };
      }
      console.log(key, results[key].status ?? results[key].error, results[key].finalUrl ?? "");
      await ctx.close();
    }
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, "data", `probe-${plan.label}.json`), JSON.stringify(results, null, 2));
