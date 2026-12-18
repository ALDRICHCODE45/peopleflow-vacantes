import { expect as baseExpect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

// odd/tasks/public-board-chrome.md S7 against a production build (`next dev` always answers no-store): the public board's
// documents and RSC payloads carry the shared CDN header, every viewer gets the same bytes, and the layout-only role hint
// read in the browser keeps the detail's title row still.
//
// Run against `pnpm build && pnpm start` (PLAYWRIGHT_APP_ORIGIN) whose API is the fixture API. Real sessions come from a
// second server of the same build started with NODE_ENV=test (PLAYWRIGHT_SIGNIN_ORIGIN, mock Cognito allowed there, refused
// in production); cookies are per host, not per port, so the browser sends them to both. Both servers share NEXTAUTH_SECRET,
// so the production server accepts those sessions (checked through /api/auth/session).
//   COGNITO_MOCK_ORIGIN, JOBS_FIXTURE_ORIGIN: the stack both servers use. PLAYWRIGHT_SHIFT_REPORT=1 prints the measurements.

const APP = process.env.PLAYWRIGHT_APP_ORIGIN;
const SIGNIN = process.env.PLAYWRIGHT_SIGNIN_ORIGIN;
const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const FIXTURE_API = process.env.JOBS_FIXTURE_ORIGIN ?? "http://127.0.0.1:4010";
const SHARED = "public, s-maxage=60, stale-while-revalidate=86400";
const NOT_SHARED = "private, no-cache, no-store, max-age=0, must-revalidate";
const ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const OWNED_ID = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d92";
const MISSING_ID = "0198f5a2-7c1b-7ddd-9c2e-000000000000";
const PASSWORD = "Mariposa!71";
const ROLE_HINT = "peopleflow.role-hint";
const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };
const RSC = { rsc: "1", "next-router-state-tree": encodeURIComponent(JSON.stringify(["", { children: ["__PAGE__", {}] }, null, null, true])) };

test.skip(!APP, "needs a production server: PLAYWRIGHT_APP_ORIGIN (next dev always sends no-store)");
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

let sequence = 0;
const uniqueEmail = (label: string) => `${label}.${Date.now().toString(36)}${(sequence += 1)}@e2e.peopleflow.test`;
const uniqueRfc = () => `${Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("")}200101${String(Math.floor(Math.random() * 900) + 100)}`;
const at = (path: string) => new URL(path, APP).toString();

async function seedUser(request: APIRequestContext, email: string, name: string) {
  const response = await request.post(`${COGNITO}/__cognito/users`, { data: { email, password: PASSWORD, name } });
  expect(response.status()).toBe(201);
}

async function signIn(page: Page, email: string, emailLabel: string) {
  await page.getByLabel(emailLabel, { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}

async function signInCandidate(page: Page, request: APIRequestContext) {
  const email = uniqueEmail("diego");
  await seedUser(request, email, "Diego Ramírez Soto");
  await page.goto(new URL("/candidato/login", SIGNIN).toString());
  await signIn(page, email, "Correo");
  await page.waitForURL("**/candidato/ingresar**");
  await page.getByRole("button", { name: "Crear mi cuenta de candidato" }).click();
  await page.waitForURL("**/candidato/dashboard**");
  await expect.poll(async () => (await page.context().cookies()).find(cookie => cookie.name === ROLE_HINT)?.value).toBe("candidate");
}

async function signInRecruiter(page: Page, request: APIRequestContext) {
  const email = uniqueEmail("mariana");
  await seedUser(request, email, "Mariana Ortiz");
  await page.goto(new URL("/empresa/login", SIGNIN).toString());
  await signIn(page, email, "Correo corporativo");
  await page.waitForURL("**/empresa/registro/empresa**");
  await page.getByLabel("Nombre comercial").fill("Grupo Altavista");
  await page.getByLabel("RFC").fill(uniqueRfc());
  await page.getByRole("combobox", { name: "Industria", exact: true }).click();
  await page.getByRole("option", { name: "Tecnología", exact: true }).click();
  await page.getByRole("button", { name: "Crear empresa" }).click();
  await page.waitForURL("**/empresa/dashboard**");
  await expect.poll(async () => (await page.context().cookies()).find(cookie => cookie.name === ROLE_HINT)?.value).toBe("recruiter");
}

/** The Cookie header a browser context sends to the app, as a raw request would carry it. */
async function cookieHeader(context: BrowserContext) {
  return (await context.cookies(APP)).map(cookie => `${cookie.name}=${cookie.value}`).join("; ");
}

/** Proves the cookies are a live session for the production server, not inert strings. */
async function expectSession(request: APIRequestContext, cookie: string) {
  const session = await (await request.get(at("/api/auth/session"), { headers: { cookie } })).json();
  expect(session?.user?.email).toMatch(/@e2e\.peopleflow\.test$/);
}

const viewers: { visitor: string; candidate?: string; recruiter?: string } = { visitor: "" };

/**
 * An RSC payload keys its metadata boundary with a fresh random id per request (two visitor requests differ there too), and
 * its rows stream in the order their async reads settle, so rows are compared as a sorted list; documents compare as is.
 */
function normalize(body: string) {
  const requestId = /\["\$","\$1","([\w-]{21})v",/.exec(body)?.[1];
  if (!requestId) return body;
  return body.replaceAll(requestId, "<per-request id>").split("\n").sort().join("\n");
}

test.describe("S7 CDN cache for the public board", () => {
  test.skip(!SIGNIN, "needs PLAYWRIGHT_SIGNIN_ORIGIN: the same build with NODE_ENV=test for real mock-Cognito sessions");

  test("real candidate and recruiter sessions (signed in once, reused below)", async ({ browser, request }) => {
    const candidate = await browser.newContext();
    await signInCandidate(await candidate.newPage(), request);
    viewers.candidate = `${await cookieHeader(candidate)}; sidebar_state=false`;
    await expectSession(request, viewers.candidate);
    await candidate.close();
    const recruiter = await browser.newContext();
    await signInRecruiter(await recruiter.newPage(), request);
    viewers.recruiter = await cookieHeader(recruiter);
    await expectSession(request, viewers.recruiter);
    await recruiter.close();
    expect(viewers.candidate).toContain(`${ROLE_HINT}=candidate`);
    expect(viewers.recruiter).toContain(`${ROLE_HINT}=recruiter`);
  });

  test("documents and RSC payloads of /vacantes and /vacantes/<id> are shared; postular, 404s and private areas are not", async ({ request }) => {
    const header = async (path: string, headers: Record<string, string> = {}) => {
      const response = await request.get(at(path), { headers, maxRedirects: 0 });
      return [response.status(), response.headers()["cache-control"] ?? null] as const;
    };
    expect(await header("/vacantes")).toEqual([200, SHARED]);
    expect(await header("/vacantes?q=x")).toEqual([200, SHARED]);
    expect(await header(`/vacantes/${ID}`)).toEqual([200, SHARED]);
    expect(await header(`/vacantes/${ID}?origen=sitio`)).toEqual([200, SHARED]);
    expect(await header(`/vacantes/${ID}?_rsc=s7x`, RSC)).toEqual([200, SHARED]);
    expect(await header("/vacantes?q=x&_rsc=s7x", RSC)).toEqual([200, SHARED]);
    // A flight request without `_rsc` must never land on the document's cache key.
    expect(await header(`/vacantes/${ID}`, RSC)).toEqual([200, NOT_SHARED]);
    expect(await header(`/vacantes/${ID}/postular`)).toEqual([200, NOT_SHARED]);
    expect(await header(`/vacantes/${ID}/postular?_rsc=s7x`, RSC)).toEqual([200, NOT_SHARED]);
    expect(await header("/vacantes/not-a-uuid")).toEqual([404, NOT_SHARED]);
    expect(await header("/vacante-no-encontrada")).toEqual([404, NOT_SHARED]);
    // A well-formed id the API does not know: Next keeps the preset header whatever the status (see the S7 report).
    expect(await header(`/vacantes/${MISSING_ID}`)).toEqual([404, SHARED]);
    for (const path of ["/candidato/login", "/empresa/login", "/candidato/dashboard", "/empresa/dashboard"]) {
      const [, cacheControl] = await header(path);
      expect(cacheControl ?? "", path).not.toMatch(/public|s-maxage/);
    }
  });

  test("a client navigation from the list to a vacancy uses a shared RSC payload and renders the detail", async ({ page }) => {
    await page.goto(at("/vacantes"));
    const flight = page.waitForResponse(response => response.url().includes(`/vacantes/${ID}?`) && response.url().includes("_rsc="));
    await page.locator(`main a[href="/vacantes/${ID}"]`).first().click();
    const response = await flight;
    expect(response.headers()["content-type"]).toContain("text/x-component");
    expect(response.headers()["cache-control"]).toBe(SHARED);
    await page.waitForURL(`**/vacantes/${ID}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ingeniera Frontend");
  });

  test("visitor, candidate and recruiter get byte-identical documents and RSC payloads", async ({ request }) => {
    test.skip(!viewers.candidate || !viewers.recruiter, "needs the sessions from the first test");
    // The one per-request value: two anonymous RSC reads differ only by that id.
    const anonymous = async () => (await request.get(at(`/vacantes/${ID}?_rsc=s7x`), { headers: RSC })).text();
    const [one, two] = [await anonymous(), await anonymous()];
    expect(one).not.toBe(two);
    expect(normalize(one)).toBe(normalize(two));
    for (const [path, headers] of [["/vacantes", {}], ["/vacantes?q=react", {}], [`/vacantes/${ID}`, {}], [`/vacantes/${OWNED_ID}`, {}], [`/vacantes/${ID}?_rsc=s7x`, RSC]] as const) {
      const bodies: Record<string, string> = {};
      for (const [viewer, cookie] of Object.entries(viewers)) {
        const response = await request.get(at(path), { headers: { ...headers, ...(cookie ? { cookie } : {}) } });
        expect(response.status(), `${viewer} ${path}`).toBe(200);
        expect(response.headers()["cache-control"]).toBe(SHARED);
        expect(response.headers()["set-cookie"], `${viewer} ${path}`).toBeUndefined();
        bodies[viewer] = normalize(await response.text());
      }
      expect(bodies.candidate, `candidate ${path}`).toBe(bodies.visitor);
      expect(bodies.recruiter, `recruiter ${path}`).toBe(bodies.visitor);
      // Nothing of either account is in the shared bytes.
      expect(bodies.visitor).not.toMatch(/e2e\.peopleflow\.test|Diego|Mariana|Grupo Altavista/);
      // S10: the Side Rays layer is client-only; the shared bytes carry none of it (no layer, no canvas, no state).
      expect(bodies.visitor).not.toMatch(/data-board-rays|<canvas|data-state="(?:live|static|off)"/);
    }
  });
});

test.describe("S7 an API failure never answers 200, so the CDN keeps the last good copy (L16 follow-up)", () => {
  const failWith = async (request: APIRequestContext, kind: "5xx" | "schema") => expect((await request.get(`${FIXTURE_API}/__failure?kind=${kind}`)).status()).toBe(200);
  const recover = async (request: APIRequestContext) => expect((await request.get(`${FIXTURE_API}/__recover`)).status()).toBe(200);

  test("list and detail: API 5xx or an unrecognized payload → 500 with the retry UI; API 404 → 404; recovered → 200", async ({ request, page }) => {
    const status = async (path: string, headers: Record<string, string> = {}) => (await request.get(at(path), { headers, maxRedirects: 0 })).status();
    expect(await status("/vacantes")).toBe(200);
    try {
      for (const kind of ["5xx", "schema"] as const) {
        await failWith(request, kind);
        expect(await status("/vacantes"), `${kind} /vacantes`).toBe(500);
        expect(await status("/vacantes?q=react"), `${kind} /vacantes?q=react`).toBe(500);
        expect(await status(`/vacantes/${ID}`), `${kind} /vacantes/<id>`).toBe(500);
        // Documents only: Next 15 answers an RSC payload 200 whatever the page threw (the error travels in the stream), so a
        // flight request cannot be made non-200 from the page; see the L16 follow-up report.
      }
      // The person still gets the board's frame and a way to retry.
      await page.goto(at("/vacantes"));
      await expect(page.getByRole("alert").filter({ hasText: "No se pudieron cargar las vacantes" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
      await expect(page.locator("header[data-pf-board-header]")).toHaveCount(1);
    } finally {
      await recover(request);
    }
    expect(await status(`/vacantes/${MISSING_ID}`)).toBe(404);
    expect(await status("/vacantes")).toBe(200);
    expect(await status(`/vacantes/${ID}`)).toBe(200);
  });
});

/** Layout shifts and the owner slot's presence from navigation start until the session has resolved. */
async function measureDetail(page: Page, id: string) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shifts: { value: number; nodes: string[] }[] };
    w.__shifts = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Element }[] }[]) {
        if (!entry.hadRecentInput) w.__shifts.push({ value: entry.value, nodes: (entry.sources ?? []).map(source => source.node ? `${source.node.nodeName.toLowerCase()}${source.node.getAttribute?.("data-owner-actions") !== null && source.node.getAttribute ? `[data-owner-actions=${source.node.getAttribute("data-owner-actions")}]` : ""}` : "?") });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(at(`/vacantes/${id}`));
  const titleTop = async () => page.getByRole("heading", { level: 1 }).evaluate(node => Math.round(node.getBoundingClientRect().top));
  const titleWidth = async () => page.getByRole("heading", { level: 1 }).evaluate(node => Math.round(node.getBoundingClientRect().width));
  const first = { top: await titleTop(), width: await titleWidth(), hint: await page.evaluate(() => document.documentElement.getAttribute("data-pf-role-hint")) };
  // The session, /v2/me and the owner read settle within a few seconds against the fixture API.
  await page.waitForLoadState("load");
  await page.waitForTimeout(4000);
  const last = { top: await titleTop(), width: await titleWidth() };
  const shifts = await page.evaluate(() => (window as unknown as { __shifts: { value: number; nodes: string[] }[] }).__shifts);
  const cls = Number(shifts.reduce((sum, entry) => sum + entry.value, 0).toFixed(4));
  const slot = await page.evaluate(() => document.querySelector("[data-owner-actions]")?.getAttribute("data-owner-actions") ?? null);
  return { first, last, cls, shifts, slot };
}

test.describe("S7 the role hint read in the browser keeps the title row still", () => {
  test.skip(!SIGNIN, "needs PLAYWRIGHT_SIGNIN_ORIGIN for real sessions");

  for (const viewport of [DESKTOP, PHONE]) {
    test(`visitor, candidate and recruiter at ${viewport.width}`, async ({ browser, request }) => {
      const report: Record<string, unknown> = {};
      const visitor = await browser.newContext({ viewport });
      report.visitor = await measureDetail(await visitor.newPage(), ID);
      await visitor.close();

      const candidate = await browser.newContext({ viewport });
      await signInCandidate(await candidate.newPage(), request);
      report.candidate = await measureDetail(await candidate.newPage(), ID);
      await candidate.close();

      const recruiter = await browser.newContext({ viewport });
      await signInRecruiter(await recruiter.newPage(), request);
      report.recruiterOtherVacancy = await measureDetail(await recruiter.newPage(), ID);
      const arm = await request.get(`${FIXTURE_API}/__vacancy-ownership?ids=${OWNED_ID}&delay=0`);
      expect(arm.status()).toBe(200);
      report.recruiterOwnVacancy = await measureDetail(await recruiter.newPage(), OWNED_ID);
      await recruiter.close();

      if (process.env.PLAYWRIGHT_SHIFT_REPORT) console.log(`S7 shift report ${viewport.width}: ${JSON.stringify(report, null, 1)}`);
      type Measure = Awaited<ReturnType<typeof measureDetail>>;
      const { visitor: v, candidate: c, recruiterOtherVacancy: ro, recruiterOwnVacancy: rw } = report as Record<string, Measure>;
      // Visitors and known candidates: the pre-paint script hid the reserved slot; the title never moves or narrows.
      for (const [name, m, hint] of [["visitor", v, "none"], ["candidate", c, "candidate"]] as const) {
        expect(m.first.hint, name).toBe(hint);
        expect(m.slot, name).toBeNull();
        expect(m.last, name).toEqual({ top: m.first.top, width: m.first.width });
      }
      expect(ro.first.hint).toBe("recruiter");
      expect(rw.first.hint).toBe("recruiter");
      expect(rw.slot).toBe("");
      if (viewport === DESKTOP) {
        // From `sm` up a recruiter keeps the slot's footprint: the title keeps its width from the first paint.
        expect(ro.last).toEqual({ top: ro.first.top, width: ro.first.width });
        expect(rw.last).toEqual({ top: rw.first.top, width: rw.first.width });
      }
    });
  }
});
