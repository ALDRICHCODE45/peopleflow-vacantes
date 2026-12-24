// Indicative (not profiled) load signals on live pages: TTFB, LCP, CLS, JS/CSS/font bytes, request count.
// Headless Chromium, no CPU/network throttling, one warm + one repeat visit; not a substitute for Lighthouse or field data.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const OUT = "/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend/design/ui-audit/unslop-anything";
const urls = ["https://staging.peopleflow.tech/", "https://app.staging.peopleflow.tech/vacantes", "https://app.staging.peopleflow.tech/candidato/login", "https://app.staging.peopleflow.tech/empresa/login"];
const browser = await chromium.launch();
const res = {};
for (const url of urls) {
  for (const [label, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      window.__lcp = 0; window.__cls = 0;
      new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    });
    const t0 = Date.now();
    const resp = await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(3000);
    const m = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const rs = performance.getEntriesByType("resource");
      const sum = (f) => rs.filter(f).reduce((a, r) => a + (r.transferSize || r.encodedBodySize || 0), 0);
      return { ttfb: Math.round(nav.responseStart), dcl: Math.round(nav.domContentLoadedEventEnd), lcp: Math.round(window.__lcp), cls: +window.__cls.toFixed(3),
        jsKB: Math.round(sum(r => r.initiatorType === "script" || /\.js(\?|$)/.test(r.name)) / 1024), cssKB: Math.round(sum(r => /\.css(\?|$)/.test(r.name)) / 1024),
        fontKB: Math.round(sum(r => /\.(woff2?|ttf|otf)(\?|$)/.test(r.name)) / 1024), fonts: rs.filter(r => /\.(woff2?|ttf|otf)/.test(r.name)).length, requests: rs.length };
    });
    res[`${url} ${label}`] = { status: resp?.status(), cache: resp?.headers()["x-cache"], wallMs: Date.now() - t0, ...m };
    console.log(url, label, JSON.stringify(res[`${url} ${label}`]));
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(`${OUT}/data/perf-live.json`, JSON.stringify(res, null, 2));
