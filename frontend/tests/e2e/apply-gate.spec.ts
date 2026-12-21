import { expect as baseExpect, test, type APIRequestContext, type Page } from "@playwright/test";

// S5 (odd/tasks/public-board-chrome.md) — the apply gate never loses the vacancy: a visitor on
// /vacantes/<id>/postular chooses «Crear perfil y continuar», signs up, verifies the email, signs in, completes the
// candidate account and lands back on the same application step. Same stack as embedded-auth.spec.ts: the mock
// Cognito (codes read from its test-only control endpoint) and the fixture API, started by playwright.config.ts.

const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const FIXTURE_ORIGIN = (process.env.PLAYWRIGHT_FIXTURE_ORIGIN ?? "http://127.0.0.1:4010").replace(/\/$/u, "");
const MAIN_ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const APPLICATION_PATH = `/vacantes/${MAIN_ID}/postular`;
const NEXT = `next=${encodeURIComponent(APPLICATION_PATH)}`;
const PASSWORD = "Mariposa!71";

test.use({ viewport: { width: 1280, height: 800 } });
// Dev-mode first compiles of each auth route are slow; the flow itself is short.
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

test.beforeEach(async ({ request }) => {
  await request.get(`${FIXTURE_ORIGIN}/__reset`);
});

async function waitForConfirmationCode(request: APIRequestContext, email: string): Promise<string> {
  let value: string | null = null;
  await expect.poll(async () => {
    const response = await request.get(`${COGNITO}/__cognito/codes`, { params: { email } });
    value = ((await response.json()) as { confirmation: string | null }).confirmation;
    return value;
  }, { message: "confirmation code for the account" }).toMatch(/^\d{6}$/);
  return value!;
}

async function typeCode(page: Page, code: string) {
  await page.getByRole("textbox", { name: "Dígito 1 de 6" }).click();
  await page.keyboard.type(code);
  await expect(page.getByRole("textbox", { name: "Dígito 6 de 6" })).toHaveValue(code[5]!);
}

test("visitor → «Crear perfil y continuar» → sign-up → verify → login → account → back on /postular", async ({ page, request }) => {
  const email = `postulante.${Date.now().toString(36)}@e2e.peopleflow.test`;

  await page.goto(APPLICATION_PATH);
  await expect(page.getByRole("heading", { name: "Crea tu perfil para postularte" })).toBeVisible();
  await expect(page.getByText("Así sigues el estado de tu postulación y reutilizas tu CV en otras vacantes. Te traemos de vuelta aquí al terminar.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ya tengo perfil · Ingresar" })).toHaveAttribute("href", `/candidato/login?${NEXT}`);
  const signUpLink = page.getByRole("link", { name: "Crear perfil y continuar" });
  await expect(signUpLink).toHaveAttribute("href", `/candidato/registro?${NEXT}`);
  await signUpLink.click();

  // The SIGN-UP opens (not the login), with the vacancy kept.
  await page.waitForURL(`**/candidato/registro?${NEXT}`);
  await expect(page.getByRole("heading", { level: 1, name: "Crea tu perfil" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ingresa", exact: true })).toHaveAttribute("href", `/candidato/login?${NEXT}`);
  await page.getByLabel("Nombre completo", { exact: true }).fill("Renata Salas");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("checkbox", { name: "Acepto los Términos y el Aviso de privacidad." }).check();
  await page.getByRole("button", { name: "Crear perfil", exact: true }).click();

  await page.waitForURL(`**/candidato/verificar?${NEXT}`);
  await expect(page.getByRole("heading", { level: 1, name: "Verifica tu correo" })).toBeVisible();
  await expect(page.getByText("Último paso para postularte a Ingeniera Frontend", { exact: true })).toBeVisible();
  const code = await waitForConfirmationCode(request, email);
  await typeCode(page, code);
  await page.getByRole("button", { name: "Verificar", exact: true }).click();

  await page.waitForURL(`**/candidato/login?${NEXT}`);
  await expect(page.getByRole("main").getByRole("status")).toContainText("Tu correo quedó verificado. Ingresa para continuar.");
  await expect(page.getByLabel("Correo", { exact: true })).toHaveValue(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();

  // No role yet: the account is completed at /candidato/ingresar, still carrying the vacancy.
  await page.waitForURL(`**/candidato/ingresar?${NEXT}`);
  await expect(page.getByRole("heading", { name: "Crear mi cuenta de candidato" })).toBeVisible();
  await expect(page.getByLabel("Nombre completo")).toHaveValue("Renata Salas");
  await page.getByRole("button", { name: "Crear mi cuenta de candidato" }).click();

  await page.waitForURL((url) => url.pathname === APPLICATION_PATH && url.search === "");
  await expect(page.getByRole("heading", { level: 1, name: "Postularme" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Crea tu perfil para postularte" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Tu sesión es de empresa" })).toHaveCount(0);
});
