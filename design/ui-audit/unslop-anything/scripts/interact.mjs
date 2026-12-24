// Read-only interaction checks on the local stack (visitor): keyboard order and focus, Escape, phone menu,
// viewport-only phone shots, 320 px and 200 % zoom reflow, back button after filtering, login form errors.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const OUT = "/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend/design/ui-audit/unslop-anything";
const APP = process.argv[2] ?? "http://127.0.0.1:3610";
const J = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const out = {};
const browser = await chromium.launch();
const ctxOf = (o = {}) => browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", locale: "es-MX", ...o });
const focusInfo = () => {
  const e = document.activeElement; if (!e || e === document.body) return { tag: "body" };
  const s = getComputedStyle(e); const r = e.getBoundingClientRect();
  const name = (e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 40);
  return { tag: e.tagName.toLowerCase(), name, outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, shadow: s.boxShadow === "none" ? "none" : s.boxShadow.slice(0, 60), visible: r.width > 0 && r.height > 0, y: Math.round(r.top) };
};
async function tabs(page, n) { const seq = []; for (let i = 0; i < n; i++) { await page.keyboard.press("Tab"); seq.push(await page.evaluate(focusInfo)); } return seq; }

// 1. Board keyboard path at 1440
{
  const ctx = await ctxOf(); const page = await ctx.newPage();
  await page.goto(`${APP}/vacantes`, { timeout: 180000 }); await page.waitForTimeout(1500);
  const seq = await tabs(page, 24);
  out.boardTabs = seq;
  out.boardTabsToFirstResult = seq.findIndex(s => /Ver vacante|Ingeniera Frontend/.test(s.name)) + 1;
  // open a filter group popover with keyboard and Escape
  const btn = page.getByRole("button", { name: /Ubicación/ }).first();
  await btn.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(600);
  out.popoverOpen = await page.evaluate(() => !!document.querySelector("[role=dialog], [data-slot=popover-content]"));
  await page.screenshot({ path: `${OUT}/shots/int-board-ubicacion-popover-1440.png` });
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  out.popoverFocusReturn = await page.evaluate(focusInfo);
  // modality filter then back button
  await page.getByRole("radio", { name: /Remoto/ }).first().click().catch(e => out.modalityErr = String(e).slice(0, 120));
  await page.waitForTimeout(2500); out.afterFilterUrl = page.url();
  await page.goBack(); await page.waitForTimeout(2500); out.afterBackUrl = page.url();
  await ctx.close();
}
// 2. Phone: viewport-only shots, menu, filters sheet
{
  const ctx = await ctxOf({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const page = await ctx.newPage();
  await page.goto(`${APP}/vacantes`, { timeout: 180000 }); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/shots/int-board-390-viewport.png` });
  out.phoneFirstResultY = await page.evaluate(() => { const a = [...document.querySelectorAll("a, h2, h3")].find(e => /Ingeniera Frontend/.test(e.textContent)); return a ? Math.round(a.getBoundingClientRect().top) : null; });
  await page.getByRole("button", { name: "Menú", exact: true }).click(); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/shots/int-board-390-menu.png` });
  await page.keyboard.press("Escape"); await page.waitForTimeout(300); out.phoneMenuFocusReturn = await page.evaluate(focusInfo);
  await page.getByRole("button", { name: /^Filtros/ }).first().click().catch(e => out.phoneFiltersErr = String(e).slice(0, 120));
  await page.waitForTimeout(800); await page.screenshot({ path: `${OUT}/shots/int-board-390-filtros.png` });
  await page.keyboard.press("Escape");
  await page.goto(`${APP}/vacantes/${J}`); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/shots/int-detalle-390-viewport.png` });
  await page.mouse.wheel(0, 1400); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/shots/int-detalle-390-scrolled.png` });
  await ctx.close();
}
// 3. Reflow: 320 px and 200 % zoom (720 CSS px at DPR 2)
for (const [label, vp, dpr] of [["320", { width: 320, height: 640 }, 1], ["zoom200", { width: 720, height: 450 }, 2]]) {
  const ctx = await ctxOf({ viewport: vp, deviceScaleFactor: dpr }); const page = await ctx.newPage();
  for (const path of ["/vacantes", `/vacantes/${J}`, "/candidato/login", "/empresas/nexo-labs"]) {
    try { await page.goto(`${APP}${path}`, { timeout: 180000 }); } catch (e) { out[`overflow-${label}-${path}`] = "goto failed: " + String(e).slice(0, 60); continue; } await page.waitForTimeout(1200);
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    out[`overflow-${label}-${path}`] = ov;
    if (path === "/vacantes" || path === `/vacantes/${J}`) await page.screenshot({ path: `${OUT}/shots/int-${label}${path.replaceAll("/", "-").slice(0, 20)}.png` });
  }
  await ctx.close();
}
// 4. Login form: empty submit and wrong password
{
  const ctx = await ctxOf(); const page = await ctx.newPage();
  await page.goto(`${APP}/candidato/login`, { timeout: 180000 }); await page.waitForTimeout(800);
  out.loginInputs = await page.evaluate(() => [...document.querySelectorAll("input")].map(i => ({ type: i.type, name: i.name, ac: i.autocomplete, label: i.labels?.[0]?.textContent?.trim(), required: i.required })));
  await page.getByRole("button", { name: "Ingresar", exact: true }).click(); await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/shots/int-login-vacio-1440.png` });
  out.loginEmptyErrors = await page.evaluate(() => [...document.querySelectorAll("[role=alert], [data-slot=field-error], [aria-invalid=true]")].map(e => (e.textContent || e.getAttribute("name") || e.id).trim().slice(0, 80)));
  await page.getByLabel("Correo", { exact: true }).fill("nadie@e2e.peopleflow.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("incorrecta123");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click(); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/shots/int-login-error-1440.png` });
  out.loginWrongErrors = await page.evaluate(() => [...document.querySelectorAll("[role=alert]")].map(e => e.textContent.trim().slice(0, 120)));
  out.loginEmailKept = await page.getByLabel("Correo", { exact: true }).inputValue();
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${OUT}/data/interact.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1).slice(0, 6000));
