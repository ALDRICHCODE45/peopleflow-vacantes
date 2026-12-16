/* Self-checks + screenshots: node design/public-board-chrome/_src/shoot.mjs (uses frontend's @playwright/test). */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..");
const req = createRequire(resolve(here, "../../../frontend/package.json"));
const { chromium } = req("@playwright/test");
const files = ["01-barra-de-bolsa.html", "02-busqueda-en-la-barra.html", "03-marca-minima.html"];
const report = {};
const browser = await chromium.launch();
for (const f of files) {
  const n = f.slice(0, 2);
  const html = readFileSync(join(dir, f), "utf8");
  const r = (report[f] = {});
  // static: external URLs, colours, fonts, scripts parse
  r.externalUrls = [...html.matchAll(/(?:src|href)="(https?:)?\/\/[^"]+"|url\((?!#)[^)]*\)|@import/g)].map(m => m[0]);
  r.hex = [...new Set(html.match(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b(?![0-9A-Fa-f])/g))].filter(h => !/^#(i-|u\d)/.test(h)).sort();
  r.rgb = [...new Set(html.match(/rgb\([^)]*\)/g))];
  r.oklch = [...new Set(html.match(/oklch\([^)]*\)/g))];
  r.fonts = [...new Set(html.match(/"(Geist|Geist Mono|Inter)"/g))];
  r.gradients = (html.match(/(linear|radial|conic)-gradient\(/g) || []).length;
  r.animations = (html.match(/@keyframes|animation:/g) || []).length;
  r.scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => { try { new Function(m[1]); return "ok"; } catch (e) { return String(e); } });
  const page = await browser.newPage({ viewport: { width: 1520, height: 1000 } });
  const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && errs.push(m.text()));
  await page.goto("file://" + join(dir, f));
  r.dom = await page.evaluate(() => {
    const out = {};
    const ids = [...document.querySelectorAll("[id]")].map(e => e.id);
    out.dupIds = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
    const name = el => (el.getAttribute("aria-label") || (el.getAttribute("aria-labelledby") || "").split(/\s+/).map(i => document.getElementById(i)?.textContent || "").join("") || el.textContent || el.getAttribute("title") || (el.tagName === "INPUT" && el.labels && el.labels[0]?.textContent) || "").trim();
    out.unnamed = [...document.querySelectorAll("a,button,input,[role=menuitem],[role=radio]")].filter(e => !name(e)).map(e => e.outerHTML.slice(0, 120));
    out.brokenRefs = [...document.querySelectorAll("[aria-controls],[aria-labelledby]")].flatMap(e => ["aria-controls", "aria-labelledby"].flatMap(a => (e.getAttribute(a) || "").split(/\s+/).filter(Boolean).filter(i => !document.getElementById(i)).map(i => `${a}=${i}`)));
    out.forbidden = ["Vista de candidato", "estás viendo", "Estás viendo", "ilustrativa", "de ejemplo", "Tu empresa"].filter(t => document.body.innerText.includes(t));
    // 390: overflow inside every phone
    out.phoneOverflow = [];
    out.smallTargets = [];
    document.querySelectorAll(".phone").forEach((ph, i) => {
      const pr = ph.getBoundingClientRect();
      ph.querySelectorAll("*").forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || getComputedStyle(el).visibility === "hidden") return;
        if (el.closest(".sr-only")) return;
        if (r.right > pr.right + 0.5 || r.left < pr.left - 0.5) out.phoneOverflow.push(`phone ${i}: ${el.tagName}.${el.className?.baseVal ?? el.className} ${Math.round(r.left - pr.left)}→${Math.round(r.right - pr.left)}`);
      });
      ph.querySelectorAll("a,button,input").forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || r.top > pr.bottom || r.bottom < pr.top) return;
        if (el.closest("[hidden]") || el.closest(".vc-ben") || el.closest(".vc-t") || el.closest(".dhero .co") || el.closest(".sfield")) return;
        if (r.height < 43.5 || r.width < 43.5) out.smallTargets.push(`phone ${i}: ${(el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      });
    });
    out.phones = document.querySelectorAll(".phone").length;
    out.frames = document.querySelectorAll(".frame-body").length;
    out.height = document.documentElement.scrollHeight;
    return out;
  });
  // interaction check: Escape closes an open menu and focus returns to its trigger
  r.escape = await page.evaluate(() => {
    const t = document.querySelector('.phone [data-disclosure][aria-expanded="false"]');
    t.click(); const opened = t.getAttribute("aria-expanded");
    const panel = document.getElementById(t.getAttribute("aria-controls"));
    const shown = !panel.hidden;
    t.focus(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return { opened, shown, closed: t.getAttribute("aria-expanded") === "false" && panel.hidden, focusBack: document.activeElement === t };
  });
  await page.reload();
  r.errors = errs;
  await page.screenshot({ path: join(dir, "audit", `shot-${f.replace(".html", "")}.jpg`), fullPage: true, type: "jpeg", quality: 72 });
  await (await page.$("header.intro")).screenshot({ path: join(dir, "audit", `s${n}-intro.png`) });
  const frames = await page.$$(".frame-body");
  for (let i = 0; i < frames.length; i++) await frames[i].screenshot({ path: join(dir, "audit", `s${n}-f${String(i + 1).padStart(2, "0")}.png`) });
  const rows = await page.$$(".phones");
  for (let i = 0; i < rows.length; i++) await rows[i].screenshot({ path: join(dir, "audit", `s${n}-phones${i + 1}.png`) });
  await page.close();
}
await browser.close();
writeFileSync(join(dir, "audit", "checks.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
