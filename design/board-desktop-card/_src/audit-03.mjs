/* Checks + screenshots for 03: node design/board-desktop-card/_src/audit-03.mjs
   Uses /tmp/pf-chrome/frontend's @playwright/test. Writes audit/03-*.png and audit/03-checks.json. */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = req("@playwright/test");
const AxeBuilder = req("@axe-core/playwright").default;
const file = "03-compacta-con-violeta.html";
const a = JSON.parse(readFileSync(join(dir, "design.json"), "utf8")).artboards.find((x) => x.file === file);
const html = readFileSync(join(dir, file), "utf8");
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: a.width, height: 1200 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errs.push(m.text()));
await page.goto("file://" + join(dir, file));
await page.waitForTimeout(400);
const r = await page.evaluate(() => window.__checks);
r.consoleErrors = errs;
r.externalRefs = [...html.matchAll(/(?:src|href)\s*=\s*"(?:https?:)?\/\/[^"]+"|@import|<link\b/gi)].map((m) => m[0]);
r.docSize = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
/* overflow inside cards */
r.overflow = await page.evaluate(() => {
  const bad = [];
  document.querySelectorAll("[data-card]").forEach((c) => {
    const cb = c.getBoundingClientRect();
    c.querySelectorAll("*").forEach((el) => { if (el.closest(".sr-only")) return; const x = el.getBoundingClientRect(); if (x.width && (x.right > cb.right + 0.5 || x.left < cb.left - 0.5)) bad.push({ frame: c.closest("[data-frame]").dataset.frame, card: c.dataset.card, el: String(el.className.baseVal ?? el.className) }); });
  });
  return bad.slice(0, 20);
});
/* the no-skills «after» rule: button centre vs meta-line centre */
r.alignment = await page.evaluate(() => [...document.querySelectorAll(".vc.nosk")].map((c) => {
  const m = c.querySelector(".meta").getBoundingClientRect(), v = c.querySelector(".view").getBoundingClientRect(), s = c.querySelector(".sal").getBoundingClientRect();
  return { frame: c.closest("[data-frame]").dataset.frame, card: c.dataset.card, metaMid: Math.round(m.top + m.height / 2 - c.getBoundingClientRect().top), btnMid: Math.round(v.top + v.height / 2 - c.getBoundingClientRect().top), salMid: Math.round(s.top + s.height / 2 - c.getBoundingClientRect().top) };
}));
const axe = await new AxeBuilder({ page }).include("[data-frame]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
r.axe = axe.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 3).map((x) => x.target.join(" ")) }));
await page.screenshot({ path: join(dir, "audit/03-artboard.png"), fullPage: true });
const shot = async (sel, name, pad = 0) => {
  const el = await page.$(sel); if (!el) return;
  const bb = await el.evaluate((e) => { const x = e.getBoundingClientRect(); return { x: x.x + scrollX, y: x.y + scrollY, width: x.width, height: x.height }; });
  await page.screenshot({ path: join(dir, `audit/03-${name}.png`), clip: { x: bb.x - pad, y: bb.y - pad, width: bb.width + 2 * pad, height: bb.height + 2 * pad }, fullPage: true });
};
await shot(".intro", "intro", 8);
await shot(".cols", "notas", 8);
for (const v of ["A", "B", "C"]) for (const [t, w, n] of [["lt", 1440, "1440-claro"], ["dark", 1440, "1440-oscuro"], ["lt", 768, "768-claro"]])
  await shot(`[data-frame="${v}-${w}-${t}"]`, `${v}-${n}`);
await shot("section:has(#r4)", "sin-habilidades", 8);
/* zoomed pairs: the hovered + focused cards of each variant, light and dark, at 2× */
const z = await b.newContext({ viewport: { width: a.width, height: 1200 }, deviceScaleFactor: 2 });
const zp = await z.newPage(); await zp.goto("file://" + join(dir, file)); await zp.waitForTimeout(300);
for (const v of ["A", "B", "C"]) for (const t of ["lt", "dark"]) {
  const el = await zp.$(`[data-frame="${v}-1440-${t}"] .list`);
  const bb = await el.evaluate((e) => { const x = e.getBoundingClientRect(); return { x: x.x + scrollX, y: x.y + scrollY, width: x.width, height: 590 }; });
  await zp.screenshot({ path: join(dir, `audit/03-${v}-zoom-${t === "lt" ? "claro" : "oscuro"}.png`), clip: { x: bb.x - 8, y: bb.y - 8, width: bb.width + 16, height: bb.height }, fullPage: true });
}
writeFileSync(join(dir, "audit/03-checks.json"), JSON.stringify(r, null, 1));
console.log(JSON.stringify({ errs: r.consoleErrors, ext: r.externalRefs, doc: r.docSize, overflow: r.overflow, axe: r.axe, solids: r.solids, alignment: r.alignment, heights: Object.fromEntries(Object.entries(r.heights).map(([k, v]) => [k, v.map((x) => x.h).join(",")])), contrast: Object.fromEntries(Object.entries(r.contrast).map(([k, v]) => [k, `${v.ratio} ${v.fg}/${v.bg}`])) }, null, 1));
await b.close();
