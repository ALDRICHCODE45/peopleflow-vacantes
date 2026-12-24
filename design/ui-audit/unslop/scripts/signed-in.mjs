// Audit-only: signs up a fixture candidate and a fixture employer through the real screens against the local
// e2e stack (mock Cognito :4511, fixture API :4510, Next :3510), screenshots every step, then walks the signed-in
// routes. Sessions live only in memory (no storage-state files). Fixture-only credentials, never real ones.
// Usage: node signed-in.mjs candidate|employer
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = require("@playwright/test");
const APP = "http://127.0.0.1:3510";
const COGNITO = "http://127.0.0.1:4511";
const shots = resolve(here, "../shots");
const metricsDir = resolve(here, "../notes/metrics");
mkdirSync(metricsDir, { recursive: true });
const role = process.argv[2];
const PASSWORD = "Mariposa!71";
const email = `${role}.${Date.now().toString(36)}@e2e.peopleflow.test`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
const page = await ctx.newPage();
page.setDefaultTimeout(90_000);
const log = [];

async function snap(name, { full = true } = {}) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(900);
  const file = join(shots, `${name}-1440-light.png`);
  await page.screenshot({ path: file, fullPage: full });
  log.push(`${name} -> ${page.url()}`);
  console.log("ok", name, page.url());
}

async function code(kind) {
  for (let i = 0; i < 60; i++) {
    const r = await (await fetch(`${COGNITO}/__cognito/codes?email=${encodeURIComponent(email)}`)).json();
    if (r[kind]) return r[kind];
    await new Promise((d) => setTimeout(d, 500));
  }
  throw new Error("no code");
}

async function typeCode(value) {
  await page.getByRole("textbox", { name: "Dígito 1 de 6" }).click();
  await page.keyboard.type(value);
}

async function signUp(name, emailLabel, submit) {
  await page.getByLabel("Nombre completo", { exact: true }).fill(name);
  await page.getByLabel(emailLabel, { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("checkbox", { name: "Acepto los Términos y el Aviso de privacidad." }).check();
  await page.getByRole("button", { name: submit, exact: true }).click();
}

async function signIn(emailLabel) {
  const field = page.getByLabel(emailLabel, { exact: true });
  if ((await field.inputValue()) !== email) await field.fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}

async function walk(prefix, routes) {
  const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
  for (const [name, path] of routes) {
    if (only && !only.includes(name)) continue;
    try {
      await page.goto(APP + path, { waitUntil: "domcontentloaded" });
      await snap(`${prefix}-${name}`);
      for (const scheme of ["dark"]) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(shots, `${prefix}-${name}-1440-${scheme}.png`), fullPage: true });
        await page.emulateMedia({ colorScheme: "light" });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(shots, `${prefix}-${name}-390-light.png`), fullPage: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      const m = await page.evaluate(() => {
        const out = { url: location.href, h: [], upper: [], exclam: [], weights: {}, sizes: {}, radii: {}, iconColors: {}, gradients: 0, loops: [] };
        for (const el of document.querySelectorAll("body *")) {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") continue;
          if (cs.backgroundImage.includes("gradient")) out.gradients++;
          if (cs.animationName !== "none" && cs.animationIterationCount === "infinite") out.loops.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} ${cs.animationName}`);
          if (["BUTTON", "A"].includes(el.tagName) && cs.borderRadius !== "0px") out.radii[cs.borderRadius] = (out.radii[cs.borderRadius] ?? 0) + 1;
          if (el.tagName === "svg" && el.getBoundingClientRect().width > 0) { const k = `${Math.round(el.getBoundingClientRect().width)}px ${cs.color}`; out.iconColors[k] = (out.iconColors[k] ?? 0) + 1; }
          const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
          if (!own) continue;
          out.weights[cs.fontWeight] = (out.weights[cs.fontWeight] ?? 0) + 1;
          out.sizes[cs.fontSize] = (out.sizes[cs.fontSize] ?? 0) + 1;
          if (/^H[1-3]$/.test(el.tagName)) out.h.push(`${el.tagName} ${own.slice(0, 60)} [${cs.fontSize}/${cs.fontWeight}]`);
          if (cs.textTransform === "uppercase") out.upper.push(`${own.slice(0, 40)} [${cs.fontSize} ls ${cs.letterSpacing}]`);
          if (/[!¡]/.test(own)) out.exclam.push(own.slice(0, 80));
        }
        for (const k of ["upper", "exclam", "loops"]) out[k] = [...new Set(out[k])].slice(0, 30);
        out.text = document.body.innerText.slice(0, 1500);
        return out;
      });
      writeFileSync(join(metricsDir, `${prefix}-${name}.json`), JSON.stringify(m, null, 2));
    } catch (e) {
      console.log("FAIL", name, String(e).slice(0, 200));
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  }
}

try {
  if (role === "candidate") {
    await page.goto(APP + "/candidato/registro");
    await snap("auth-cand-registro", { full: false });
    await signUp("Ximena Robles", "Correo", "Crear perfil");
    await page.waitForURL("**/candidato/verificar");
    await snap("auth-cand-verificar", { full: false });
    await typeCode(await code("confirmation"));
    await page.getByRole("button", { name: "Verificar", exact: true }).click();
    await page.waitForURL("**/candidato/login");
    await snap("auth-cand-login-verificado", { full: false });
    await signIn("Correo");
    await page.waitForURL("**/candidato/ingresar**");
    await snap("auth-cand-onboarding", { full: false });
    await page.getByRole("button", { name: "Crear mi cuenta de candidato" }).click();
    await page.waitForURL("**/candidato/dashboard**");
    await walk("cand", [
      ["dashboard", "/candidato/dashboard"],
      ["postulaciones", "/candidato/postulaciones"],
      ["cvs", "/candidato/cvs"],
      ["perfil", "/candidato/perfil"],
      ["guardadas", "/candidato/guardadas"],
      ["configuracion", "/candidato/configuracion"],
      ["notificaciones", "/candidato/configuracion/notificaciones"],
      ["vacante-detalle", "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e"],
      ["postular", "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e/postular"],
    ]);
  } else {
    await page.goto(APP + "/empresa/registro");
    await snap("auth-emp-registro", { full: false });
    await signUp("Laura Méndez", "Correo corporativo", "Continuar");
    await page.waitForURL("**/empresa/verificar");
    await snap("auth-emp-verificar", { full: false });
    await typeCode(await code("confirmation"));
    await page.getByRole("button", { name: "Verificar", exact: true }).click();
    await page.waitForURL("**/empresa/login");
    await signIn("Correo corporativo");
    await page.waitForURL("**/empresa/registro/empresa**");
    await snap("auth-emp-tu-empresa", { full: false });
    await page.getByLabel("Nombre comercial").fill("Andamios del Norte");
    await page.getByLabel("RFC").fill(`ADN${String(Math.floor(Math.random()*900000)+100000)}AB${Math.floor(Math.random()*10)}`);
    const industry = page.getByRole("combobox", { name: "Industria", exact: true });
    await industry.click();
    await page.getByRole("option", { name: "Tecnología", exact: true }).click();
    await page.getByRole("button", { name: "Crear empresa" }).click();
    await page.waitForURL("**/empresa/dashboard**");
    const J = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
    await walk("emp", [
      ["dashboard", "/empresa/dashboard"],
      ["vacantes", "/empresa/vacantes"],
      ["vacante-nueva", "/empresa/vacantes/nueva"],
      ["pipeline", `/empresa/vacantes/${J}/pipeline`],
      ["vacante-config", `/empresa/vacantes/${J}/configuracion`],
      ["documentos", `/empresa/vacantes/${J}/documentos`],
      ["metricas", "/empresa/metricas"],
      ["equipo", "/empresa/equipo"],
      ["auditoria", "/empresa/auditoria"],
      ["configuracion", "/empresa/configuracion"],
      ["notificaciones", "/empresa/configuracion/notificaciones"],
      ["sitio", "/empresa/sitio"],
      ["talento", "/empresa/talento"],
      ["mi-historial", "/empresa/mi-historial"],
      ["board-signed-in", "/vacantes"],
      ["stakeholder", "/empresa/stakeholder/vacantes"],
      ["detalle-recruiter", `/vacantes/${J}`],
    ]);
  }
} catch (e) {
  console.log("FLOW FAIL", String(e).slice(0, 400));
  await page.screenshot({ path: join(shots, `zz-${role}-flow-fail.png`) }).catch(() => {});
} finally {
  writeFileSync(join(metricsDir, `walk-${role}.log`), log.join("\n"));
  await browser.close();
}
