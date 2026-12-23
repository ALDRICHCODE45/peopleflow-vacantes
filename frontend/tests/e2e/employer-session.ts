import { expect as baseExpect, type APIRequestContext, type Page } from "@playwright/test";

// A real employer sign-in against the mock Cognito and the fixture API (tests/fixtures/README.md «E2e stack»): a fresh
// owner with a fresh company, left on the dashboard. Shared by the employer panel specs.

const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const PASSWORD = "Mariposa!71";
// Dev-mode first compiles of the auth and panel routes are slow.
const expect = baseExpect.configure({ timeout: 30_000 });

export const OWNER_NAME = "Mariana Ortiz";

let sequence = 0;
const uniqueEmail = (label: string) => `${label}.${Date.now().toString(36)}${(sequence += 1)}@e2e.peopleflow.test`;
const uniqueRfc = () => `${Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("")}200101${String(Math.floor(Math.random() * 900) + 100)}`;

/** Creates a confirmed account and submits a login form; the caller waits for the page it lands on. */
export async function signInNewUser(page: Page, request: APIRequestContext, { label, name, login, emailLabel }: { label: string; name: string; login: string; emailLabel: string }) {
  const email = uniqueEmail(label);
  expect((await request.post(`${COGNITO}/__cognito/users`, { data: { email, password: PASSWORD, name } })).status()).toBe(201);
  await page.goto(login);
  await page.getByLabel(emailLabel, { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}

export async function signInOwner(page: Page, request: APIRequestContext) {
  await signInNewUser(page, request, { label: "mariana", name: OWNER_NAME, login: "/empresa/login", emailLabel: "Correo corporativo" });
  await page.waitForURL("**/empresa/registro/empresa**");
  await page.getByLabel("Nombre comercial").fill("Grupo Altavista");
  await page.getByLabel("RFC").fill(uniqueRfc());
  await page.getByRole("combobox", { name: "Industria", exact: true }).click();
  await page.getByRole("option", { name: "Tecnología", exact: true }).click();
  await page.getByRole("button", { name: "Crear empresa" }).click();
  await page.waitForURL("**/empresa/dashboard**");
}
