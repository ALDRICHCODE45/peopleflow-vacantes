/* Self-checks + screenshots for design/board-signature: node design/board-signature/_src/audit.mjs
   (uses /tmp/pf-chrome/frontend's @playwright/test and @axe-core/playwright; Chromium with SwiftShader for WebGL). */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..");
const auditDir = join(dir, "audit");
const req = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = req("@playwright/test");
const AxeBuilder = req("@axe-core/playwright").default;
const manifest = JSON.parse(readFileSync(join(dir, "design.json"), "utf8"));
const files = manifest.artboards.map((a) => a.file);
const SYSTEM_HEX = new Set(["#F7F5FB", "#1A1626", "#FFFFFF", "#F1EEF7", "#6B6480", "#E4DFF0", "#0C0912", "#F6F2FF", "#15121F", "#1A1626", "#171226", "#A79FBF", "#262233", "#7008E7"]);
/* Brand hexes of the marketing site (marketing/src/styles/tokens.css channels, scripts/aurora/core.ts palettes). */
const MARKETING_HEX = new Set(["#B266FF", "#9336EA", "#C89BFF", "#7B22C9", "#5B1899"]);

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const report = {};
const bench = {};

for (const f of files) {
  console.error("auditing", f, new Date().toISOString());
  const n = f.slice(0, 2);
  const html = readFileSync(join(dir, f), "utf8");
  const r = (report[f] = {});
  /* static */
  r.bytes = html.length;
  r.externalRefs = [...html.matchAll(/(?:src|href)\s*=\s*"(?:https?:)?\/\/[^"]+"|url\((?!data:|#|var\()[^)]*\)|@import|<link\b/gi)].map((m) => m[0]);
  const hexes = [...new Set((html.replace(/data:[^)"]+/g, "").match(/#[0-9A-Fa-f]{6}\b/g) || []).map((h) => h.toUpperCase()))];
  r.hexOutsideTokens = hexes.filter((h) => !SYSTEM_HEX.has(h) && !MARKETING_HEX.has(h));
  r.hexUsed = hexes.sort();
  r.fontFamilies = [...new Set((html.match(/"(Geist|Geist Mono)"|ui-sans-serif|ui-monospace/g) || []))];
  r.scriptsParse = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => { try { new Function(m[1]); return "ok"; } catch (e) { return String(e); } });

  for (const motion of ["no-preference", "reduce"]) {
    const ctx = await browser.newContext({ viewport: { width: 1520, height: 1000 }, reducedMotion: motion, deviceScaleFactor: 1 });
    await ctx.addInitScript(() => {
      window.__raf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb); };
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errs.push(`${m.type()}: ${m.text()}`));
    await page.goto("file://" + join(dir, f));
    await page.waitForTimeout(3500);
    const m = (r[motion] = {});
    m.consoleErrors = errs.slice();
    m.effects = await page.evaluate(() => [...document.querySelectorAll(".fx")].map((h) => ({ frame: h.closest(".frame")?.querySelector(".cap-l")?.firstChild?.textContent.trim(), state: (h.dataset.state ? h : h.querySelector("[data-state]") || h).dataset.state || "(sin estado)", canvas: !!h.querySelector("canvas"), box: `${Math.round(h.offsetWidth)}x${Math.round(h.offsetHeight)}` })));
    const r0 = await page.evaluate(() => window.__raf);
    await page.waitForTimeout(1000);
    m.rafPerSecondAfterSettle = (await page.evaluate(() => window.__raf)) - r0;

    if (motion === "no-preference") {
      r.height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
      /* GPU relative cost (SwiftShader: CPU emulation, only for comparing the directions). */
      m.bench = await page.evaluate(() => (window.PFX?.instances || []).map((e) => { const i = e.get(); return { frame: e.host.closest(".frame")?.querySelector(".cap-l")?.firstChild?.textContent.trim(), kind: i.kind, probe: i.probe ?? null, bench: i.bench ? i.bench(8) : null }; }));
      /* DOM checks */
      m.dom = await page.evaluate(() => {
        const out = {};
        const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
        out.dupIds = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
        out.forbidden = ["ilustrativa", "de ejemplo", "Vista de candidato", "Estás viendo", "lorem"].filter((t) => document.body.innerText.toLowerCase().includes(t.toLowerCase()));
        out.phoneOverflow = [];
        out.smallTargets = [];
        document.querySelectorAll(".w390").forEach((ph, i) => {
          const pr = ph.getBoundingClientRect();
          ph.querySelectorAll("*").forEach((el) => {
            if (el.closest(".fx") || el.closest(".sr-only")) return;
            const r = el.getBoundingClientRect();
            if (!r.width) return;
            if (r.right > pr.right + 0.5 || r.left < pr.left - 0.5) out.phoneOverflow.push(`390 #${i}: ${el.tagName}.${el.className?.baseVal ?? el.className} ${Math.round(r.left - pr.left)}→${Math.round(r.right - pr.left)}`);
          });
          ph.querySelectorAll("a,button,input").forEach((el) => {
            const r = el.getBoundingClientRect();
            if (!r.width || el.closest(".sr-only")) return;
            const t = el.tagName === "INPUT" ? el.closest("label").getBoundingClientRect() : r;
            if (t.height < 40 && !el.closest(".vc-ben") ) out.smallTargets.push(`${el.tagName} «${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}» ${Math.round(t.width)}×${Math.round(t.height)}`);
          });
          out[`scrollWidth390_${i}`] = ph.scrollWidth;
        });
        return out;
      });
      /* axe (WCAG 2 A/AA) */
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      m.axe = { violations: axe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map((x) => x.target.join(" ")) })), incomplete: axe.incomplete.map((v) => ({ id: v.id, nodes: v.nodes.length })) };
      /* per-mock screenshots and contrast, one mock in the viewport at a time (IntersectionObserver pauses the rest) */
      await page.setViewportSize({ width: 1520, height: 1400 });
      const names = ["1440-oscuro", "1440-claro", "390-oscuro", "390-oscuro-vacio"];
      const count = await page.$$eval(".mock", (x) => x.length);
      m.contrastOverEffect = [];
      await page.addStyleTag({ content: "html.hide-text .pg *{color:transparent!important;text-decoration-color:transparent!important}html.hide-text .pg input::placeholder{color:transparent!important}" });
      for (let i = 0; i < count; i++) {
        const top = await page.evaluate((i) => { const el = document.querySelectorAll(".mock")[i]; const t = el.getBoundingClientRect().top + scrollY; scrollTo(0, t); return t; }, i);
        await page.waitForTimeout(1500);
        const box = await page.evaluate((i) => { const r = document.querySelectorAll(".mock")[i].getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }, i);
        await page.screenshot({ path: join(auditDir, `${n}-${names[i]}.png`), clip: { x: box.x, y: Math.max(0, box.y), width: box.width, height: Math.min(box.height, 1400 - Math.max(0, box.y)) }, timeout: 120000 });
        const texts = await page.evaluate((i) => {
          const mock = document.querySelectorAll(".mock")[i];
          const hosts = [...mock.querySelectorAll(".fx")].map((h) => h.getBoundingClientRect());
          const toRgb = (c) => { const cv = document.createElement("canvas"); cv.width = cv.height = 1; const x = cv.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const out = [];
          mock.querySelectorAll(".pg *").forEach((el) => {
            if (el.closest(".fx")) return;
            if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) return;
            const range = document.createRange();
            range.selectNodeContents(el);
            const r = range.getBoundingClientRect();
            if (!r.width || !r.height || r.top < 0 || r.bottom > innerHeight) return;
            if (!hosts.some((h) => r.left < h.right && r.right > h.left && r.top < h.bottom && r.bottom > h.top)) return;
            const cs = getComputedStyle(el);
            out.push({ text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 40), frame: mock.closest(".frame")?.querySelector(".cap-l")?.firstChild?.textContent.trim(), x: r.left, y: r.top, w: r.width, h: r.height, rgb: toRgb(cs.color), size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight, 10) });
          });
          return out;
        }, i);
        if (!texts.length) continue;
        await page.evaluate(() => document.documentElement.classList.add("hide-text"));
        const shots = [];
        for (const wait of [300, 1200, 1200]) {
          await page.waitForTimeout(wait);
          shots.push((await page.screenshot({ timeout: 120000 })).toString("base64"));
        }
        await page.evaluate(() => document.documentElement.classList.remove("hide-text"));
        const an = await browser.newPage();
        const res = await an.evaluate(async ({ shots, texts }) => {
          const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
          const imgs = await Promise.all(shots.map((s) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = "data:image/png;base64," + s; })));
          const ctxs = imgs.map((im) => { const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0); return x; });
          return texts.map((t) => {
            let worst = Infinity;
            for (const x of ctxs) {
              const d = x.getImageData(Math.floor(t.x), Math.floor(t.y), Math.max(1, Math.ceil(t.w)), Math.max(1, Math.ceil(t.h))).data;
              for (let k = 0; k < d.length; k += 4) { const c = ratio(t.rgb, [d[k], d[k + 1], d[k + 2]]); if (c < worst) worst = c; }
            }
            const large = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700);
            const need = large ? 3 : 4.5;
            return { frame: t.frame, text: t.text, size: t.size, worst: Math.round(worst * 100) / 100, need, pass: worst >= need };
          });
        }, { shots, texts });
        await an.close();
        m.contrastOverEffect.push(...res);
      }
      /* whole artboard; if the live effects are too slow for SwiftShader, the static (reduced) frame */
      await page.evaluate(() => scrollTo(0, 0));
      try {
        await page.screenshot({ path: join(auditDir, `${n}-artboard.png`), fullPage: true, timeout: 45000 });
        m.artboardShot = "animado";
      } catch {
        await page.evaluate(() => window.PFX && PFX.force(true));
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(auditDir, `${n}-artboard.png`), fullPage: true, timeout: 180000 });
        m.artboardShot = "fotograma fijo (SwiftShader no alcanza con los cuatro efectos vivos)";
      }
    } else {
      await page.screenshot({ path: join(auditDir, `${n}-reducido-1440-oscuro.png`), clip: { x: 0, y: 0, width: 1520, height: 1400 } });
    }
    await ctx.close();
  }
  const bk = (report[f]["no-preference"].bench || []).filter((x) => x.frame === "1440 · oscuro · con vacantes")[0];
  if (bk) bench[{ "01": "aurora", "02": "aurora-card", "04": "rays", "05": "threads" }[n]] = bk.probe !== null && bk.probe !== undefined ? `sondeo ${bk.probe} ms a 504 × 266` : bk.bench ? `${bk.bench.ms} ms por cuadro a ${bk.bench.buffer}` : "n/d";
}
await browser.close();

/* heights back into the manifest */
for (const a of manifest.artboards) a.height = report[a.file].height || a.height;
writeFileSync(join(dir, "design.json"), JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(join(auditDir, "checks.json"), JSON.stringify(report, null, 2) + "\n");
writeFileSync(join(auditDir, "bench.json"), JSON.stringify(bench, null, 2) + "\n");
const contrast = Object.fromEntries(Object.entries(report).map(([f, r]) => [f, r["no-preference"].contrastOverEffect || []]));
writeFileSync(join(auditDir, "contrast.json"), JSON.stringify(contrast, null, 2) + "\n");

/* summary */
for (const [f, r] of Object.entries(report)) {
  const a = r["no-preference"], z = r.reduce;
  const fails = (a.contrastOverEffect || []).filter((c) => !c.pass);
  console.log(`\n${f} h=${r.height} ext=${r.externalRefs.length} hexOut=${r.hexOutsideTokens.join(",") || "-"} scripts=${r.scriptsParse.join(",")}`);
  console.log(`  errors: ${a.consoleErrors.length} / reduce ${z.consoleErrors.length} ${[...a.consoleErrors, ...z.consoleErrors].slice(0, 3).join(" | ")}`);
  console.log(`  effects: ${a.effects.map((e) => `${e.frame}=${e.state}`).join("; ")}`);
  console.log(`  reduce effects: ${z.effects.map((e) => `${e.state}`).join("; ")}  raf/s anim=${a.rafPerSecondAfterSettle} reduce=${z.rafPerSecondAfterSettle}`);
  console.log(`  dom: dup=${a.dom.dupIds.length} forbidden=${a.dom.forbidden.join(",") || "-"} overflow=${a.dom.phoneOverflow.length} small=${a.dom.smallTargets.length} ${a.dom.smallTargets.slice(0, 4).join(" | ")}`);
  console.log(`  axe: ${a.axe.violations.map((v) => `${v.id}(${v.nodes}) ${v.sample.join(" ; ")}`).join(" | ") || "0 violations"}`);
  console.log(`  contrast over effect: ${(a.contrastOverEffect || []).length} texts, ${fails.length} fail ${fails.slice(0, 6).map((c) => `[${c.frame}] «${c.text}» ${c.worst}<${c.need}`).join(" | ")}`);
  console.log(`  bench: ${JSON.stringify(a.bench)}`);
}
