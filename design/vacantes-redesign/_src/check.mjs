// node design/vacantes-redesign/_src/check.mjs [--shots] [--only=01]
// Chromium from frontend/node_modules (@playwright/test). Per artboard, in light and dark: JS errors, duplicate ids,
// horizontal overflow of each frame, clipped text, phone targets < 44 px and desktop targets < 24 px.
// --shots writes PNGs of every frame to _src/shots/ (inside design/vacantes-redesign/, never elsewhere).
import { createRequire } from "node:module";
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const req = createRequire(join(here, "../../../frontend/package.json"));
const { chromium } = req("@playwright/test");
const shots = process.argv.includes("--shots");
const only = process.argv.find(a => a.startsWith("--only="))?.slice(7);
if (shots) mkdirSync(join(here, "shots"), { recursive: true });

const files = readdirSync(root).filter(f => /^\d\d-.*\.html$/.test(f)).filter(f => !only || f.startsWith(only));
const browser = await chromium.launch();
let problems = 0;
for (const f of files) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await page.goto(pathToFileURL(join(root, f)).href);
  for (const theme of ["light", "dark"]) {
    await page.evaluate(t => document.documentElement.classList.toggle("dark", t === "dark"), theme);
    const out = await page.evaluate(() => {
      const o = [];
      const ids = {}; document.querySelectorAll("[id]").forEach(e => { ids[e.id] = (ids[e.id] || 0) + 1; });
      Object.entries(ids).filter(([, n]) => n > 1).slice(0, 5).forEach(([id, n]) => o.push(`duplicate id ${id} ×${n}`));
      document.querySelectorAll("[data-frame]").forEach((fr, i) => {
        const r = fr.getBoundingClientRect();
        const ph = fr.classList.contains("ph");
        for (const el of fr.querySelectorAll("*")) {
          if (el.closest(".sr") || el.closest(".m-chips") || el.closest("svg")) continue;
          const b = el.getBoundingClientRect();
          if (b.width && b.right > r.left + fr.clientWidth + 1 && getComputedStyle(el).position !== "fixed") { o.push(`frame ${i} overflow: ${el.tagName}.${el.className} right=${Math.round(b.right - r.left)}`); break; }
        }
        for (const el of fr.querySelectorAll("*")) {
          const cs = getComputedStyle(el);
          if (el.closest(".sr") || cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none" || el.closest(".m-chips")) continue;
          if (el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 1 && cs.overflow !== "visible" && cs.display !== "inline") o.push(`frame ${i} clipped: ${el.tagName}.${el.className} «${el.textContent.trim().slice(0, 30)}»`);
        }
        for (const el of fr.querySelectorAll("button, a, summary, input")) {
          if (el.closest(".sr") || el.closest(".vc-ben") || el.closest(".side-cta")) continue;
          const b = el.getBoundingClientRect();
          if (!b.width) continue;
          if (el.tagName === "INPUT" && el.parentElement.getBoundingClientRect().height >= (ph ? 43.5 : 39.5)) continue;
          const min = ph ? 43.5 : 23.5;
          if (b.height < min && !(el.closest(".tag"))) o.push(`frame ${i} target ${Math.round(b.height)}px: ${el.tagName}.${el.className} «${(el.textContent.trim() || el.getAttribute("aria-label") || "").slice(0, 24)}»`);
        }
      });
      return [...new Set(o)];
    });
    if (out.length) { problems += out.length; console.log(`${f} · ${theme}\n  ${out.join("\n  ")}`); }
    if (shots && theme === "light") {
      const frames = await page.$$("[data-frame]");
      for (let i = 0; i < frames.length; i++) await frames[i].screenshot({ path: join(here, "shots", `${f.slice(0, 2)}-f${i}.png`) });
    }
  }
  if (errs.length) { problems += errs.length; console.log(`${f} JS errors:\n  ${errs.join("\n  ")}`); }
  await ctx.close();
}
await browser.close();
console.log(problems ? `${problems} problems` : "0 problems");
