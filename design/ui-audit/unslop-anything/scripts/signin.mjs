// Sign in a fresh candidate and a fresh recruiter against the local e2e stack (mock Cognito + fixture API),
// mirroring tests/e2e/public-board-chrome.spec.ts. Storage states go to /tmp/pf-ua-logs (test-only fixture sessions).
import { createRequire } from "node:module";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const APP = "http://127.0.0.1:3610", COGNITO = "http://127.0.0.1:4611", PASSWORD = "Mariposa!71";
const which = process.argv[2] ?? "both";
const browser = await chromium.launch();
const stamp = Date.now().toString(36);
async function seed(email, name) {
  const r = await fetch(`${COGNITO}/__cognito/users`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD, name }) });
  if (r.status !== 201) throw new Error("seed " + r.status);
}
async function signIn(page, email, label) {
  await page.getByLabel(label, { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}
if (which !== "recruiter") {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  const email = `diego.${stamp}@e2e.peopleflow.test`; await seed(email, "Diego Ramírez Soto");
  await page.goto(`${APP}/candidato/login`, { timeout: 180000 }); await signIn(page, email, "Correo");
  await page.waitForURL("**/candidato/ingresar**", { timeout: 180000 });
  await page.getByRole("button", { name: "Crear mi cuenta de candidato" }).click();
  await page.waitForURL("**/candidato/dashboard**", { timeout: 180000 });
  await ctx.storageState({ path: "/tmp/pf-ua-logs/candidate.json" }); console.log("candidate ok", page.url()); await ctx.close();
}
if (which !== "candidate") {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  const email = `mariana.${stamp}@e2e.peopleflow.test`; await seed(email, "Mariana Ortiz");
  await page.goto(`${APP}/empresa/login`, { timeout: 180000 }); await signIn(page, email, "Correo corporativo");
  await page.waitForURL("**/empresa/registro/empresa**", { timeout: 180000 });
  await page.screenshot({ path: "/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend/design/ui-audit/unslop-anything/shots/loc-empresa-onboarding-1440-light.png", fullPage: true });
  await page.getByLabel("Nombre comercial").fill("Grupo Altavista");
  const rfc = "ALT" + "200101" + String(100 + Math.floor(Math.random() * 900));
  await page.getByLabel("RFC").fill(rfc);
  await page.getByRole("combobox", { name: "Industria", exact: true }).click();
  await page.getByRole("option", { name: "Tecnología", exact: true }).click();
  await page.getByRole("button", { name: "Crear empresa" }).click();
  await page.waitForURL("**/empresa/dashboard**", { timeout: 180000 });
  await ctx.storageState({ path: "/tmp/pf-ua-logs/recruiter.json" }); console.log("recruiter ok", page.url()); await ctx.close();
}
await browser.close();
