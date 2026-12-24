/* Self-checks + screenshots: node design/board-desktop-card/_src/audit.mjs
   Uses /tmp/pf-chrome/frontend's @playwright/test and @axe-core/playwright. Writes audit/*.png and audit/checks.json. */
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
/* design/system.md hexes (globals.css light/dark). */
const SYSTEM_HEX = new Set(["#F7F5FB", "#1A1626", "#FFFFFF", "#F1EEF7", "#6B6480", "#E4DFF0", "#0C0912", "#F6F2FF", "#15121F", "#171226", "#A79FBF", "#262233", "#7008E7"]);
const browser = await chromium.launch();
const report = {};
for (const a of manifest.artboards) {
  const f = a.file, n = f.slice(0, 2);
  const html = readFileSync(join(dir, f), "utf8");
  const r = (report[f] = {});
  r.bytes = html.length;
  r.externalRefs = [...html.matchAll(/(?:src|href)\s*=\s*"(?:https?:)?\/\/[^"]+"|url\((?!data:|#|var\()[^)]*\)|@import|<link\b/gi)].map((m) => m[0]);
  const hexes = [...new Set((html.replace(/data:[^)"]+/g, "").match(/#[0-9A-Fa-f]{6}\b/g) || []).map((h) => h.toUpperCase()))];
  r.hexOutsideTokens = hexes.filter((h) => !SYSTEM_HEX.has(h));
  r.fontFamilies = [...new Set(html.match(/"Geist(?: Mono)?"|ui-sans-serif|ui-monospace/g) || [])];

  for (const motion of ["no-preference", "reduce"]) {
    const ctx = await browser.newContext({ viewport: { width: a.width, height: 1000 }, reducedMotion: motion, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errs.push(`${m.type()}: ${m.text()}`));
    await page.goto("file://" + join(dir, f));
    await page.waitForTimeout(500);
    const m = (r[motion] = {});
    m.consoleErrors = errs;
    if (motion === "reduce") { await ctx.close(); continue; }
    m.docSize = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
    m.measure = await page.evaluate(() => window.__measure);
    /* overflow: any element inside a frame wider than its card / frame, or text clipped horizontally */
    m.overflow = await page.evaluate(() => {
      const bad = [];
      document.querySelectorAll("[data-frame]").forEach((fr) => {
        const fb = fr.getBoundingClientRect();
        fr.querySelectorAll("[data-card] *, .hd *, .hero *, .lh *, .pager *").forEach((el) => {
          const b = el.getBoundingClientRect();
          if (b.width === 0 || el.closest(".sr-only")) return;
          if (b.right > fb.right + 0.5 || b.left < fb.left - 0.5) bad.push({ frame: fr.closest("section").querySelector("h2").id, el: el.className.baseVal ?? el.className, text: (el.textContent || "").slice(0, 40) });
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible") bad.push({ clipped: el.className, text: (el.textContent || "").slice(0, 40) });
        });
        fr.querySelectorAll("[data-card]").forEach((c) => {
          const cb = c.getBoundingClientRect();
          c.querySelectorAll("*").forEach((el) => { if (el.closest(".sr-only")) return; const b = el.getBoundingClientRect(); if (b.width && (b.right > cb.right + 0.5 || b.left < cb.left - 0.5)) bad.push({ inCard: el.className.baseVal ?? el.className, text: (el.textContent || "").slice(0, 40) }); });
        });
      });
      return bad.slice(0, 20);
    });
    /* targets: every a/button inside frames, except inline title links (WCAG 2.5.8 inline exception) */
    m.smallTargets = await page.evaluate(() => [...document.querySelectorAll("[data-frame] a, [data-frame] button")]
      .filter((el) => !el.closest(".ttl"))
      .map((el) => { const b = el.getBoundingClientRect(); return { t: (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30), w: Math.round(b.width), h: Math.round(b.height) }; })
      .filter((x) => x.w < 44 || x.h < 44));
    /* accessible names of the card actions */
    m.actionNames = await page.evaluate(() => {
      const fr = document.querySelector("[data-frame]");
      const fr2 = document.querySelectorAll("[data-frame]")[1];
      const names = (root) => [...root.querySelector("[data-card]").querySelectorAll("a, button")].map((el) => `${el.tagName.toLowerCase()}: ${el.getAttribute("aria-label") || el.textContent.trim().replace(/\s+/g, " ")}${el.hasAttribute("aria-pressed") ? ` [pressed=${el.getAttribute("aria-pressed")}]` : ""}`);
      return { candidate: names(fr), recruiter: names(fr2) };
    });
    /* solid violet fills per frame (computed background equals --brand-solid) */
    m.solidFills = await page.evaluate(() => [...document.querySelectorAll("[data-frame]")].map((fr) => {
      const pg = fr.querySelector(".pg"); const probe = document.createElement("span"); probe.style.background = "var(--brand-solid)"; pg.appendChild(probe);
      const solid = getComputedStyle(probe).backgroundColor; probe.remove();
      const hits = [...fr.querySelectorAll("*")].filter((el) => getComputedStyle(el).backgroundColor === solid).map((el) => el.textContent.trim().slice(0, 20));
      return { frame: fr.closest("section").querySelector("h2").id, solids: hits };
    }));
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    m.axe = axe.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map((x) => x.target.join(" ")) }));
    await page.screenshot({ path: join(dir, `audit/${n}-artboard.png`), fullPage: true });
    const secs = await page.$$("section.sec");
    const names = ["1440-claro", "1440-oscuro", "1024-claro", "1024-oscuro", "768-claro"];
    for (let i = 0; i < secs.length; i++) {
      const fr = await secs[i].$("[data-frame]");
      await fr.screenshot({ path: join(dir, `audit/${n}-${names[i]}.png`) });
    }
    /* first screen of the full 1440 frame, at 1:1 */
    const fr0 = await secs[0].$("[data-frame]");
    const abs = (h) => h.evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.x + scrollX, y: b.y + scrollY, width: b.width, height: b.height }; });
    const bb = await abs(fr0);
    await page.screenshot({ path: join(dir, `audit/${n}-1440-claro-pliegue.png`), clip: { x: bb.x, y: bb.y, width: 1440, height: 900 }, fullPage: true });
    /* keyboard focus on the first «Ver vacante» */
    const link = page.locator("[data-frame] [data-card] a.btn").first();
    await link.focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
    const cb = await abs(await page.$("[data-frame] [data-card]"));
    await page.screenshot({ path: join(dir, `audit/${n}-foco.png`), clip: { x: cb.x - 8, y: cb.y - 8, width: cb.width + 16, height: cb.height + 16 }, fullPage: true });
    m.focusOutline = await link.evaluate((el) => getComputedStyle(el).outlineStyle + " " + getComputedStyle(el).outlineWidth);
    await ctx.close();
  }
}
writeFileSync(join(dir, "audit/checks.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, (k, v) => (k === "heights" ? v.join(",") : v), 1));
await browser.close();
