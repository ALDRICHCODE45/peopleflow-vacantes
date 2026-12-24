// Audit-only screenshot helper (unslop audit). Usage:
//   node shoot.mjs <jobs.json> [--state <storageState.json>]
// jobs.json: [{ "name": "mk-home", "url": "https://…", "widths": [1440, 390], "schemes": ["light","dark"], "full": true, "wait": 1500 }]
// Writes PNGs to ../shots/<name>-<width>-<scheme>.png and a metrics JSON (fonts, uppercase/tracked labels, etc.) to ../notes/metrics/.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = require("@playwright/test");

const args = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(resolve(args[0]), "utf8"));
const stateIdx = args.indexOf("--state");
const storageState = stateIdx >= 0 ? resolve(args[stateIdx + 1]) : undefined;
const shots = resolve(here, "../shots");
const metricsDir = resolve(here, "../notes/metrics");
mkdirSync(shots, { recursive: true });
mkdirSync(metricsDir, { recursive: true });

const browser = await chromium.launch();
try {
  for (const job of jobs) {
    for (const width of job.widths ?? [1440, 390]) {
      for (const scheme of job.schemes ?? ["light"]) {
        const ctx = await browser.newContext({
          viewport: { width, height: width < 600 ? 844 : 900 },
          deviceScaleFactor: 1,
          colorScheme: scheme,
          storageState,
          isMobile: width < 600,
          hasTouch: width < 600,
        });
        const page = await ctx.newPage();
        const file = join(shots, `${job.name}-${width}-${scheme}.png`);
        try {
          await page.goto(job.url, { waitUntil: "domcontentloaded", timeout: 120_000 });
          await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
          await page.waitForTimeout(job.wait ?? 1200);
          if (job.full !== false) {
            await page.evaluate(async () => {
              const pause = (ms) => new Promise((r) => setTimeout(r, ms));
              for (let i = 0; i < 25; i++) { window.scrollBy(0, window.innerHeight); await pause(120); }
              window.scrollTo(0, 0);
              await pause(400);
            });
          }
          await page.screenshot({ path: file, fullPage: job.full !== false });
          if (scheme === (job.schemes ?? ["light"])[0]) {
            const m = await page.evaluate(() => {
              const out = { url: location.href, title: document.title, fonts: {}, weights: {}, upperTracked: [], exclam: [], emoji: [], periods: [], gradients: 0, shadows: 0, pulses: [], transitionAll: 0, h1: [], sizes: {} };
              const emojiRe = /\p{Extended_Pictographic}/u;
              for (const el of document.querySelectorAll("body *")) {
                const cs = getComputedStyle(el);
                if (cs.display === "none" || cs.visibility === "hidden") continue;
                const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
                if (cs.backgroundImage.includes("gradient")) out.gradients++;
                if (cs.boxShadow !== "none") out.shadows++;
                if (cs.transitionProperty === "all" && cs.transitionDuration !== "0s") out.transitionAll++;
                if (cs.animationName !== "none" && cs.animationIterationCount === "infinite") out.pulses.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} ${cs.animationName}`);
                if (!own) continue;
                const fam = cs.fontFamily.split(",")[0].replace(/"/g, "");
                out.fonts[fam] = (out.fonts[fam] ?? 0) + 1;
                out.weights[cs.fontWeight] = (out.weights[cs.fontWeight] ?? 0) + 1;
                out.sizes[cs.fontSize] = (out.sizes[cs.fontSize] ?? 0) + 1;
                if (cs.textTransform === "uppercase" || (own.length > 3 && own === own.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(own))) out.upperTracked.push(`${own.slice(0, 50)} [${cs.fontSize} ls ${cs.letterSpacing}]`);
                if (/[!¡]/.test(own)) out.exclam.push(own.slice(0, 80));
                if (emojiRe.test(own)) out.emoji.push(own.slice(0, 60));
                if (/^[A-ZÁÉÍÓÚ¿][^.]{2,60}\.$/.test(own) && ["BUTTON", "A", "LABEL", "H1", "H2", "H3", "H4", "SPAN"].includes(el.tagName)) out.periods.push(`${el.tagName.toLowerCase()}: ${own}`);
                if (el.tagName === "H1") out.h1.push(`${own} [${cs.fontSize}/${cs.fontWeight} ls ${cs.letterSpacing}]`);
              }
              for (const k of ["upperTracked", "exclam", "emoji", "periods", "pulses"]) out[k] = [...new Set(out[k])].slice(0, 40);
              return out;
            });
            writeFileSync(join(metricsDir, `${job.name}-${width}.json`), JSON.stringify(m, null, 2));
          }
          console.log("ok", file, page.url());
        } catch (e) {
          console.log("FAIL", job.name, width, scheme, String(e).slice(0, 200));
        } finally {
          await ctx.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}
