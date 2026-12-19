/* Self-checks + screenshots for design/board-mobile: node design/board-mobile/_src/audit.mjs
   (uses /tmp/pf-chrome/frontend's @playwright/test and @axe-core/playwright; Chromium + SwiftShader for WebGL2). */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..");
const req = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = req("@playwright/test");
const AxeBuilder = req("@axe-core/playwright").default;
const manifest = JSON.parse(readFileSync(join(dir, "design.json"), "utf8"));
/* design/system.md hexes (globals.css light/dark + Brand purple) and the S10 ray colours (marketing palette). */
const SYSTEM_HEX = new Set(["#F7F5FB", "#1A1626", "#FFFFFF", "#F1EEF7", "#6B6480", "#E4DFF0", "#0C0912", "#F6F2FF", "#15121F", "#171226", "#A79FBF", "#262233", "#7008E7"]);
const S10_HEX = new Set(["#B266FF", "#9336EA", "#7B22C9", "#5B1899"]);
/* Defaults inside the React Bits source (fx-siderays.js), overridden by data-props, never painted. */
const PORT_DEFAULTS = new Set(["#FFC46B", "#96C8FF"]);
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const report = {};
for (const a of manifest.artboards) {
  const f = a.file, n = f.slice(0, 2);
  const html = readFileSync(join(dir, f), "utf8");
  const r = (report[f] = {});
  r.bytes = html.length;
  r.externalRefs = [...html.matchAll(/(?:src|href)\s*=\s*"(?:https?:)?\/\/[^"]+"|url\((?!data:|#|var\()[^)]*\)|@import|<link\b/gi)].map((m) => m[0]);
  const hexes = [...new Set((html.replace(/data:[^)"]+/g, "").match(/#[0-9A-Fa-f]{6}\b/g) || []).map((h) => h.toUpperCase()))];
  r.hexOutsideTokens = hexes.filter((h) => !SYSTEM_HEX.has(h) && !S10_HEX.has(h) && !PORT_DEFAULTS.has(h));
  r.fontFamilies = [...new Set(html.match(/"Geist(?: Mono)?"|ui-sans-serif|ui-monospace/g) || [])];
  r.scriptsParse = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => { try { new Function(m[1]); return "ok"; } catch (e) { return String(e); } });

  for (const motion of ["no-preference", "reduce"]) {
    const ctx = await browser.newContext({ viewport: { width: 1660, height: 1000 }, reducedMotion: motion, deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { window.__raf = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb); }; });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errs.push(`${m.type()}: ${m.text()}`));
    await page.goto("file://" + join(dir, f));
    await page.waitForTimeout(3000);
    const m = (r[motion] = {});
    m.consoleErrors = errs.slice();
    m.rays = await page.evaluate(() => [...document.querySelectorAll(".fx-rays")].map((h) => `${h.closest(".ph").dataset.frame}:${h.dataset.state}`));
    const r0 = await page.evaluate(() => window.__raf); await page.waitForTimeout(1000);
    m.rafPerSecond = (await page.evaluate(() => window.__raf)) - r0;
    if (motion === "reduce") {
      r.height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
      r.pageHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      r.dom = await page.evaluate(() => {
        const out = { dupIds: [], forbidden: [], frames: {} };
        const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
        out.dupIds = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
        out.forbidden = ["lorem", "Avísame", "alerta", "Vista de candidato", "ilustrativa"].filter((t) => [...document.querySelectorAll(".ph")].map((x) => x.innerText).join(" ").toLowerCase().includes(t.toLowerCase()));
        const ctx2 = document.createElement("canvas").getContext("2d");
        document.querySelectorAll(".ph").forEach((ph) => {
          const fr = (out.frames[ph.dataset.frame] = { size: `${ph.offsetWidth}x${ph.offsetHeight}`, rem: getComputedStyle(ph).getPropertyValue("--rem").trim(), firstY: ph.dataset.firstY ? +ph.dataset.firstY : null, overflowX: [], smallTargets: [], exceptions: [], truncated: [] });
          const pr = ph.getBoundingClientRect();
          const scrollerOf = (el) => el.parentElement && el.parentElement.closest(".chips,.applied");
          ph.querySelectorAll("*").forEach((el) => {
            if (el.closest(".fx,.sr-only") || el.closest("svg") && el.tagName !== "svg") return;
            const b = el.getBoundingClientRect();
            if (!b.width || !b.height) return;
            const sc = scrollerOf(el);
            if (sc) { const s = sc.getBoundingClientRect(); if (s.right > pr.right + 0.5) fr.overflowX.push(`scroller ${sc.className}`); return; }
            if (b.right > pr.right + 0.5 || b.left < pr.left - 0.5) fr.overflowX.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(" ")[0]} ${Math.round(b.left - pr.left)}→${Math.round(b.right - pr.left)}`);
          });
          /* targets: visible inside the phone viewport and not under a modal (inert page) */
          ph.querySelectorAll("a,button,input,[role=radio]").forEach((el) => {
            if (el.closest(".sr-only,[inert]")) return;
            const b = el.getBoundingClientRect();
            if (!b.width || b.bottom <= pr.top || b.top >= pr.bottom) return;
            let t = b;
            if (el.tagName === "INPUT") t = (el.closest(".capf,.f,.fld") || el).getBoundingClientRect();
            const name = (el.getAttribute("aria-label") || el.textContent || el.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 32);
            if (t.height < 43.5 || t.width < 43.5) {
              const inline = el.closest(".vc-t");
              (inline ? fr.exceptions : fr.smallTargets).push(`${name} ${Math.round(t.width)}x${Math.round(t.height)}${inline ? " (enlace de texto del título; el objetivo de 44 px es «Ver vacante»)" : ""}`);
            }
          });
          ph.querySelectorAll("input").forEach((el) => {
            if (el.closest("[inert]")) return;
            const cs = getComputedStyle(el); ctx2.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            const txt = el.value || el.placeholder; const w = ctx2.measureText(txt).width;
            if (w > el.clientWidth + 0.5) fr.truncated.push(`«${txt}» ${Math.round(w)} > ${el.clientWidth}`);
          });
          ph.querySelectorAll(".chip,.btn,.mbtn,.sortb,h1,h2,h3,b").forEach((el) => {
            if (el.closest("[inert],.sr-only")) return;
            if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== "visible") fr.truncated.push(`${el.textContent.trim().slice(0, 30)} (clip)`);
          });
        });
        return out;
      });
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      r.axe = axe.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 3).map((x) => x.target.join(" ") + " — " + (x.failureSummary || "").split("\n")[1]) }));
      const fr = await page.$$eval(".ph", (els) => els.map((e) => e.dataset.frame));
      for (const id of fr) await page.locator(`.ph[data-frame="${id}"]`).screenshot({ path: join(dir, "audit", `${n}-${id}.png`) });
      await page.screenshot({ path: join(dir, "audit", `${n}-artboard.png`), fullPage: true });
    }
    await ctx.close();
  }
  a.height = r.height;
  console.error("done", f);
}
writeFileSync(join(dir, "audit/checks.json"), JSON.stringify(report, null, 2) + "\n");
writeFileSync(join(dir, "design.json"), JSON.stringify(manifest, null, 2) + "\n");
await browser.close();
/* summary */
for (const [f, r] of Object.entries(report)) {
  const fr = r.dom.frames;
  console.log(f, JSON.stringify({ ext: r.externalRefs.length, hexOut: r.hexOutsideTokens, fonts: r.fontFamilies, parse: r.scriptsParse, pageOverflowX: r.pageHorizontalOverflow, errors: [...r["no-preference"].consoleErrors, ...r.reduce.consoleErrors], raysLive: r["no-preference"].rays, raysReduced: r.reduce.rays, rafReduced: r.reduce.rafPerSecond, dupIds: r.dom.dupIds, forbidden: r.dom.forbidden, axe: r.axe }));
  for (const [id, x] of Object.entries(fr)) console.log("  ", id, x.size, x.rem, "y1=" + x.firstY, "ovX", x.overflowX.slice(0, 4), "small", x.smallTargets.slice(0, 6), "trunc", x.truncated, "exc", x.exceptions.length);
}
