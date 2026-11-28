// node design/application-flow/_src/check.mjs [--shots]
// Chromium + @axe-core/playwright from frontend/node_modules. Per artboard × state × theme: JS errors, axe
// (wcag2a/2aa/21a/21aa/22aa), horizontal overflow of each frame, clipped text, and phone targets < 44 px.
// --shots writes PNGs to _src/shots/ (inside design/application-flow/, never elsewhere).
import { createRequire } from "node:module";
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const req = createRequire(join(here, "../../../frontend/package.json"));
const { chromium } = req("@playwright/test");
const { default: AxeBuilder } = req("@axe-core/playwright");
const shots = process.argv.includes("--shots");
const only = process.argv.find(a => a.startsWith("--only="))?.slice(7);
if (shots) mkdirSync(join(here, "shots"), { recursive: true });

const files = readdirSync(root).filter(f => /^\d\d-.*\.html$/.test(f)).filter(f => !only || f.startsWith(only));
const browser = await chromium.launch();
let problems = 0;
for (const f of files) {
  const ctx = await browser.newContext({ viewport: { width: 1480, height: 1000 } }); const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await page.goto(pathToFileURL(join(root, f)).href);
  const states = await page.evaluate(() => JSON.parse(document.getElementById("states").textContent).map(s => s.id));
  for (const theme of ["light", "dark"]) {
    await page.evaluate(t => document.documentElement.classList.toggle("dark", t === "dark"), theme);
    for (const s of states) {
      await page.click(`[data-state-btn="${s}"]`);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const layout = await page.evaluate(() => {
        const out = [];
        const fd = document.querySelector(".frame-d").getBoundingClientRect();
        const ph = document.querySelector(".ph"); const pr = ph.getBoundingClientRect();
        if (ph.scrollWidth > ph.clientWidth + 1) out.push(`phone scrollWidth ${ph.scrollWidth}`);
        for (const el of document.querySelectorAll(".frame-d *")) { const r = el.getBoundingClientRect(); if (r.width && r.right > fd.right + 1 && !el.closest(".sr")) { out.push(`desktop overflow: ${el.tagName}.${el.className}`); break; } }
        for (const el of document.querySelectorAll(".ph *")) { const r = el.getBoundingClientRect(); if (r.width && (r.right > pr.left + ph.clientWidth + 1) && !el.closest(".sr")) { out.push(`phone overflow: ${el.tagName}.${el.className} ${Math.round(r.right - pr.left)}`); break; } }
        for (const el of document.querySelectorAll("[data-host] *")) {
          const cs = getComputedStyle(el);
          if (el.closest(".sr") || cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none") continue;
          if (el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 1 && cs.overflow !== "visible" && cs.display !== "inline") out.push(`clipped: ${el.tagName}.${el.className} «${el.textContent.trim().slice(0, 30)}»`);
        }
        for (const el of document.querySelectorAll('.ph button, .ph a, .ph label.li, .ph summary')) {
          if (el.closest(".sr") || el.closest("p.quiet")) continue;
          const r = el.getBoundingClientRect(); if (r.width && r.height < 43.5) out.push(`phone target ${Math.round(r.height)}px: ${el.tagName} «${el.textContent.trim().slice(0, 24)}»`);
        }
        return out;
      });
      const v = axe.violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 2).map(n => n.target.join(" ")).join(" | ")}`);
      if (v.length || layout.length) { problems += v.length + layout.length; console.log(`${f} · ${s} · ${theme}\n  ${[...v, ...layout].join("\n  ")}`); }
      if (shots && (theme === "light" || ["llenando", "datos", "resumen", "lista", "errores", "p2-error", "enviada"].includes(s))) {
        const base = `${f.slice(0, 2)}-${s}-${theme}`;
        await page.locator(".frame-d").screenshot({ path: join(here, "shots", `${base}-d.png`) });
        await page.locator(".ph").screenshot({ path: join(here, "shots", `${base}-m.png`) });
      }
    }
  }
  if (errs.length) { problems += errs.length; console.log(`${f} JS errors:\n  ${errs.join("\n  ")}`); }
  await ctx.close();
}
await browser.close();
console.log(problems ? `${problems} problems` : "0 problems");
