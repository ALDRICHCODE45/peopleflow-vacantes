import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type APIRequestContext, type Browser, type Locator, type Page } from "@playwright/test";

// odd/tasks/ui-audit-fixes.md T6 / S6 + L14 (+ L19: 03-A violet accents, «Nueva» apart, no empty skills row): the compact desktop card (design/board-desktop-card/01-compacta.html) on the
// board list from 768 px. Real layout in Chromium against the fixture API's edge cases (tests/fixtures/card-edge-cases.mjs,
// `?q=tarjeta-casos`): very long title/company/place, no salary, a huge USD range, an hourly amount, a legacy vacancy with the
// fewest fields, 0 / 1 / 3 / 6-of-9 skills and very long skill names, a logo that loads and one that fails. Every width ×
// theme (768, 1024, 1440 light/dark, 1440 and 1024 with 115 % text) checks the geometry rules, axe and overflow; then
// keyboard, hover, focus and pressed states, the visitor's save prompt, a candidate's result line and 50 results.
// PLAYWRIGHT_SHOTS_DIR, when set, receives the screenshots.

const SHOTS = process.env.PLAYWRIGHT_SHOTS_DIR;
const COGNITO = process.env.COGNITO_MOCK_ORIGIN ?? "http://127.0.0.1:4599";
const EDGE = "/vacantes?q=tarjeta-casos";
const PASSWORD = "Mariposa!71";
const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0f766e"/><path d="M14 44 32 16l18 28z" fill="#fff"/></svg>';

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

type Case = { width: number; theme: "light" | "dark"; text?: number };
const CASES: Case[] = [
  { width: 768, theme: "light" }, { width: 768, theme: "dark" }, { width: 1024, theme: "light" }, { width: 1024, theme: "dark" },
  { width: 1440, theme: "light" }, { width: 1440, theme: "dark" }, { width: 1440, theme: "light", text: 115 }, { width: 1024, theme: "light", text: 115 },
  { width: 768, theme: "light", text: 115 },
];
const label = ({ width, theme, text = 100 }: Case) => `${width}-${theme}${text === 100 ? "" : `-${text}`}`;

async function boardPage(browser: Browser, { width, theme, text = 100 }: Case, height = 900) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: "reduce" });
  await context.addInitScript(([mode, size]) => {
    localStorage.setItem("pf-theme", mode as string);
    if (size !== 100) {
      const apply = () => { document.documentElement.style.fontSize = `${size}%`; };
      if (document.documentElement) apply();
      document.addEventListener("DOMContentLoaded", apply);
    }
  }, [theme, text] as const);
  const page = await context.newPage();
  await page.route("https://logos.peopleflow.test/**", route => route.request().url().endsWith(".svg")
    ? route.fulfill({ contentType: "image/svg+xml", body: LOGO_SVG }) : route.fulfill({ status: 404, body: "" }));
  return { context, page };
}

const list = (page: Page) => page.getByRole("list", { name: "Listado de vacantes" });
const cards = (page: Page) => list(page).locator(":scope > li");

/** Opens the edge cases and waits for hydration: the first card's date turns relative («Hace 3 h»). */
async function openEdge(page: Page, path = EDGE) {
  await page.goto(path);
  await expect(list(page)).toBeVisible();
  await expect(cards(page).first().locator("[data-public-card-meta] time")).toHaveText("Hace 3 h");
}

async function shot(page: Page, name: string, target?: Locator) {
  if (!SHOTS) return;
  const box = await (target ?? list(page)).boundingBox();
  if (!box) return;
  const height = Math.ceil(box.y + box.height + 40);
  if (height > page.viewportSize()!.height) await page.setViewportSize({ width: page.viewportSize()!.width, height });
  const fresh = (await (target ?? list(page)).boundingBox())!;
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: 0, y: Math.max(0, fresh.y - 24), width: page.viewportSize()!.width, height: fresh.height + 48 } });
}

/** Geometry of every card (CSS px); `rem` is the root font size, so the rules scale with the reader's text size. */
function measure(page: Page) {
  return list(page).evaluate(ul => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const r = (node: Element | null) => node ? node.getBoundingClientRect().toJSON() as DOMRect : null;
    return { rem, cards: [...ul.querySelectorAll(":scope > li")].map(li => {
      const card = li.querySelector('[data-slot="card"]')!;
      const link = card.querySelector("h3 a") as HTMLElement;
      const company = card.querySelector('[data-slot="card-description"]') as HTMLElement;
      const where = card.querySelector("[data-public-card-where]") as HTMLElement;
      const style = getComputedStyle(card);
      return {
        title: link.textContent!, linkName: link.textContent, card: r(card), padRight: parseFloat(style.paddingRight),
        tile: r(card.querySelector("[data-company-logo-tile]")), link: r(link), lineHeight: parseFloat(getComputedStyle(link).lineHeight),
        clamped: link.scrollHeight > link.clientHeight + 1, badge: r(card.querySelector('[data-slot="card-action"] [data-slot="badge"]')),
        titleCell: r(card.querySelector('[data-slot="card-title"]')),
        company: r(company), companyLine: parseFloat(getComputedStyle(company).lineHeight), companyCut: company.scrollWidth > company.clientWidth,
        meta: r(card.querySelector("[data-public-card-meta]")), where: r(where), whereCut: where.scrollWidth > where.clientWidth,
        time: card.querySelector("[data-public-card-meta] time")?.textContent ?? null,
        salary: r(card.querySelector("[data-public-salary-slot]")), salaryPad: parseFloat(getComputedStyle(card.querySelector("[data-public-salary-slot]")!).paddingLeft), salaryText: card.querySelector("[data-public-salary-slot]")!.textContent,
        amountParts: [...card.querySelectorAll("[data-salary-part]")].map(part => r(part)!),
        skills: r(card.querySelector("[data-public-card-skills]")),
        chips: [...card.querySelectorAll("[data-skill]")].map(chip => {
          const text = chip.firstElementChild as HTMLElement;
          return { ...(r(chip)!), cut: text.scrollWidth > text.clientWidth, natural: text.scrollWidth + chip.getBoundingClientRect().width - text.clientWidth };
        }),
        more: card.querySelector("[data-skills-more]")?.textContent ?? null, moreBox: r(card.querySelector("[data-skills-more]")),
        actions: r(card.querySelector("[data-public-card-actions]")), view: r(card.querySelector('a[href^="/vacantes/"]:not(h3 a)')),
        bookmark: r(card.querySelector('[data-public-card-actions] button')),
        amount: r(card.querySelector("[data-public-salary] > span")), noSkills: card.hasAttribute("data-public-card-no-skills"),
      };
    }) };
  });
}

for (const scenario of CASES) {
  test(`compact card rules @${label(scenario)}: clamp, one-line company and place, chips, salary placement, targets, no overflow, axe`, async ({ browser }) => {
    const { context, page } = await boardPage(browser, scenario);
    try {
      await openEdge(page);
      const { rem, cards: all } = await measure(page);
      // Wide layout (salary column) from the 64 rem `lg` breakpoint. Media queries measure rem against the initial font size
      // (16 px), not the root's, so with this 115 % simulation 1024 px is still wide; narrower: salary under the facts.
      const wide = scenario.width >= 1024;
      test.info().annotations.push({ type: `card heights @${label(scenario)}`, description: JSON.stringify(all.map(card => Math.round(card.card!.height))) });
      expect(all).toHaveLength(6);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      for (const [index, card] of all.entries()) {
        const where = `card ${index + 1} @${label(scenario)}`;
        // Title: two lines at most; tile 3 rem + 1 rem gap before it.
        expect(card.link!.height, `${where} title lines`).toBeLessThanOrEqual(2 * card.lineHeight + 1);
        expect(Math.abs(card.titleCell!.left - (card.tile!.left + 4 * rem)), `${where} title after tile`).toBeLessThanOrEqual(1);
        // Company and place: one line each.
        expect(card.company!.height, `${where} company one line`).toBeLessThanOrEqual(card.companyLine + 1);
        expect(card.where!.height, `${where} place one line`).toBeLessThanOrEqual(1.5 * rem);
        // «Nueva» right after the title track, on its first line.
        if (card.badge) {
          expect(card.badge.left, `${where} badge after title`).toBeGreaterThanOrEqual(card.titleCell!.right - 1);
          expect(card.badge.left - card.titleCell!.right, `${where} badge hugs title`).toBeLessThanOrEqual(0.75 * rem);
          expect(card.badge.top, `${where} badge on the first line`).toBeLessThan(card.link!.top + card.lineHeight);
        }
        // Skills: at most 3 chips, each at most 10 rem and never squeezed below min(3 rem, its own width), aligned with the
        // title, one line (the 44 px buttons' line).
        if (card.skills) {
          expect(card.chips.length, `${where} chips`).toBeLessThanOrEqual(3);
          for (const chip of card.chips) {
            expect(chip.width, `${where} chip width`).toBeLessThanOrEqual(10 * rem + 1);
            expect(chip.width, `${where} chip min width`).toBeGreaterThanOrEqual(Math.min(3 * rem, chip.natural) - 1);
            expect(chip.right, `${where} chip inside the row`).toBeLessThanOrEqual(card.skills.right + 0.5);
          }
          expect(Math.abs(card.chips[0].left - card.titleCell!.left), `${where} skills aligned with the title`).toBeLessThanOrEqual(1);
          expect(card.skills.height, `${where} chips one line`).toBeLessThanOrEqual(2.75 * rem + 1);
          if (card.more) expect(card.moreBox!.right, `${where} «+N» visible`).toBeLessThanOrEqual(card.skills.right + 0.5);
        }
        // Salary: right column (top-aligned with the title, flush right) from 1024; under the facts, aligned with the title, below.
        if (wide) {
          expect(Math.abs(card.salary!.right - (card.card!.right - card.padRight)), `${where} salary flush right`).toBeLessThanOrEqual(1);
          expect(card.salary!.top, `${where} salary top`).toBeLessThan(card.link!.top + card.lineHeight);
        } else {
          expect(card.salary!.top, `${where} salary under the facts`).toBeGreaterThanOrEqual(card.meta!.bottom - 1);
          expect(Math.abs(card.salary!.left + card.salaryPad - card.titleCell!.left), `${where} salary aligned`).toBeLessThanOrEqual(1);
        }
        // Each end of a range on one line.
        for (const part of card.amountParts) expect(part.height, `${where} amount part one line`).toBeLessThanOrEqual(2 * rem);
        // Targets: «Ver vacante» 44 px; the bookmark (40 px from 768, save-control) ≥ 24 px (WCAG 2.5.8).
        expect(card.view!.height, `${where} Ver vacante`).toBeGreaterThanOrEqual(44);
        if (card.bookmark) expect(card.bookmark.height, `${where} bookmark`).toBeGreaterThanOrEqual(40);
        // Nothing of the card spills out of it.
        for (const box of [card.link, card.company, card.meta, card.salary, card.skills, card.actions]) if (box) {
          expect(box.left, `${where} inside left`).toBeGreaterThanOrEqual(card.card!.left);
          expect(box.right, `${where} inside right`).toBeLessThanOrEqual(card.card!.right + 0.5);
        }
      }
      const [reference, long, place, hourly, legacy, unbroken] = all;
      // Reference card ≈ the artboard (172 px at 1440; 768 stacks the salary).
      if (scenario.width === 1440 && !scenario.text) expect(reference.card!.height).toBeLessThanOrEqual(185);
      expect(reference.more).toContain("+1");
      expect(reference.time).toBe("Hace 3 h");
      // A 200-character title (the product maximum): clamped to two lines below 1440 (at 1440 it may just fit), full
      // accessible name; the long company is cut with «…» at every width.
      if (scenario.width < 1440 || scenario.text) expect(long.clamped).toBe(true);
      await expect(cards(page).nth(1).getByRole("heading", { level: 3 })).toHaveAccessibleName(/guardias rotativas, viajes cortos$/u);
      expect(long.companyCut).toBe(true);
      expect(long.salaryText).toBe("Salario no publicado");
      expect(long.more).toContain("+6");
      expect(long.time).toBe("Hace 4 días");
      // Long skill names cut with «…».
      expect(place.chips.slice(0, 2).every(chip => chip.cut)).toBe(true);
      expect(place.salaryText).toContain("$1,234,567 – $98,765,432");
      expect(hourly.salaryText).toContain("Por hora · Neto");
      expect(hourly.skills).toBeNull();
      expect(hourly.time).toMatch(/^\d{1,2} de \p{L}+ de \d{4}$/u);
      expect(legacy.salaryText).toBe("Salario no publicado");
      expect(legacy.skills).toBeNull();
      // No skills (L19, 03 `.vc.nosk`): no empty row. From 1024 the 44 px buttons centre on the «place · date» line, 8 px under the
      // salary; at 768–1023 salary and buttons share the last row (the amount centred on the buttons, never touching them).
      for (const [name, card] of [["hourly", hourly], ["legacy", legacy]] as const) {
        const where = `${name} no skills @${label(scenario)}`;
        expect(card.noSkills, where).toBe(true);
        const viewMid = card.view!.top + card.view!.height / 2;
        if (wide) {
          expect(Math.abs(viewMid - (card.meta!.top + card.meta!.height / 2)), `${where} buttons on the meta line`).toBeLessThanOrEqual(1);
          expect(card.view!.top - card.salary!.bottom, `${where} salary → buttons`).toBeGreaterThanOrEqual(8 - 0.5);
        } else {
          const line = card.amount ?? card.salary!;
          expect(Math.abs(viewMid - (line.top + line.height / 2)), `${where} salary on the buttons' line`).toBeLessThanOrEqual(1.5);
          expect(card.salary!.top, `${where} salary under the facts`).toBeGreaterThanOrEqual(card.meta!.bottom - 1);
          expect(card.salary!.right, `${where} salary left of the actions`).toBeLessThanOrEqual(card.actions!.left + 0.5);
        }
      }
      // Without the empty row a no-skills card is 128–140 px at 1440 (174 px with skills).
      if (scenario.width === 1440 && !scenario.text) for (const card of [hourly, legacy]) expect(card.card!.height).toBeLessThanOrEqual(140);
      for (const card of [reference, long, place, unbroken]) expect(card.noSkills).toBe(false);
      expect(unbroken.link!.right).toBeLessThanOrEqual(unbroken.card!.right);
      expect(unbroken.more).toContain("+11");
      // The logo loads in one card; the failed one falls back to initials.
      await expect(cards(page).first().locator("[data-company-logo-tile] img")).toBeVisible();
      await expect(cards(page).nth(1).locator('[data-slot="avatar-fallback"]')).toHaveText("SC");
      const axe = await new AxeBuilder({ page }).include('ul[aria-label="Listado de vacantes"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(axe.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(" ")).join(", ")}`)).toEqual([]);
      await shot(page, `card-${label(scenario)}`);
    } finally {
      await context.close();
    }
  });
}

test("keyboard, focus, hover and pressed: title → «Ver vacante» → save, visible rings, violet title on hover (1440 light)", async ({ browser }) => {
  const { context, page } = await boardPage(browser, { width: 1440, theme: "light" });
  try {
    await openEdge(page);
    const first = cards(page).first();
    const title = first.getByRole("heading", { level: 3 }).getByRole("link");
    const view = first.getByRole("link", { name: "Ver vacante" });
    const save = first.getByRole("button", { name: /^Guardar / });
    // Keyboard focus (Tab from the element before), so :focus-visible applies.
    await page.locator("body").click({ position: { x: 2, y: 2 } });
    await title.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(title).toBeFocused();
    expect(await title.evaluate(node => getComputedStyle(node).outlineStyle)).not.toBe("none");
    await shot(page, "card-1440-focus-title", first);
    await page.keyboard.press("Tab");
    await expect(view).toBeFocused();
    // The app's one focus ring: a 2 px solid outline (design/ui-audit/README.md #6).
    // Polled: the button's transition runs the width from the initial 3 px to 2 px.
    await expect.poll(() => view.evaluate(node => { const style = getComputedStyle(node); return `${style.outlineStyle} ${style.outlineWidth}`; })).toBe("solid 2px");
    await shot(page, "card-1440-focus-ver-vacante", first);
    await page.keyboard.press("Tab");
    await expect(save).toBeFocused();
    // Hover: the title turns the brand's violet text token (L19, 03-A); «Ver vacante» gets the muted fill.
    const before = await title.evaluate(node => getComputedStyle(node).color);
    await title.hover();
    const strong = await page.evaluate(() => { const probe = document.createElement("span"); probe.style.color = "var(--primary-text)"; document.body.append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value; });
    await expect.poll(() => title.evaluate(node => getComputedStyle(node).color)).toBe(strong);
    expect(strong).not.toBe(before);
    await shot(page, "card-1440-hover-title", first);
    const rest = await view.evaluate(node => getComputedStyle(node).backgroundColor);
    await view.hover();
    await expect.poll(() => view.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe(rest);
    await shot(page, "card-1440-hover-ver-vacante", first);
    // Pressed: the shared button press (1 px down); leaving before release cancels the navigation.
    await page.mouse.down();
    await expect.poll(() => view.evaluate(node => getComputedStyle(node).translate)).toBe("0px 1px");
    await shot(page, "card-1440-pressed-ver-vacante", first);
    await page.mouse.move(2, 2);
    await page.mouse.up();
    await expect(page).toHaveURL(/q=tarjeta-casos/u);
    // A visitor's save opens the sign-in prompt; Escape closes it and focus returns to the bookmark.
    await save.click();
    const prompt = page.locator("[data-visitor-save]");
    await expect(prompt).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/card-1440-visitor-save-prompt.png` });
    await page.keyboard.press("Escape");
    await expect(prompt).toBeHidden();
    await expect(save).toBeFocused();
  } finally {
    await context.close();
  }
});

let sequence = 0;
async function signInCandidate(page: Page, request: APIRequestContext) {
  const email = `diego.card.${Date.now().toString(36)}${(sequence += 1)}@e2e.peopleflow.test`;
  expect((await request.post(`${COGNITO}/__cognito/users`, { data: { email, password: PASSWORD, name: "Diego Ramírez Soto" } })).status()).toBe(201);
  await page.goto("/candidato/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page.waitForURL("**/candidato/ingresar**");
  await page.getByRole("button", { name: "Crear mi cuenta de candidato" }).click();
  await page.waitForURL("**/candidato/dashboard**");
}

test("a candidate's result line sits under the actions, reaches left under the skills, and never moves the title or the buttons (768 @115 %, 1440)", async ({ browser, request }) => {
  for (const scenario of [{ width: 1440, theme: "light" }, { width: 768, theme: "light", text: 115 }] as Case[]) {
    const visitor = await boardPage(browser, scenario);
    const candidate = await boardPage(browser, scenario);
    try {
      await openEdge(visitor.page);
      const before = await measure(visitor.page);
      await signInCandidate(candidate.page, request);
      await openEdge(candidate.page);
      // The fixture API has no saved-vacancies read: every card shows the real read-error line with «Reintentar».
      const status = cards(candidate.page).nth(2).getByRole("status");
      await expect(status).toContainText("No pudimos cargar tus guardadas");
      const after = await measure(candidate.page);
      for (const [index, card] of after.cards.entries()) {
        const where = `card ${index + 1} @${label(scenario)}`;
        expect(card.titleCell!.width, `${where} title width`).toBeCloseTo(before.cards[index].titleCell!.width, 0);
        expect(card.view!.left, `${where} Ver vacante x`).toBeCloseTo(before.cards[index].view!.left, 0);
        expect(card.view!.top - card.card!.top, `${where} Ver vacante y`).toBeCloseTo(before.cards[index].view!.top - before.cards[index].card!.top, 0);
      }
      // A card without skills (the hourly one): the line stays under its buttons, clear of the salary and the meta line.
      const bare = await cards(candidate.page).nth(3).evaluate(li => {
        const status = li.querySelector('[role="status"]')!.getBoundingClientRect();
        const others = ["[data-public-salary-slot] p", "[data-public-card-meta]"].flatMap(selector => [...li.querySelectorAll(selector)]).map(node => node.getBoundingClientRect());
        const card = li.querySelector('[data-slot="card"]')!.getBoundingClientRect();
        return { overlaps: others.filter(box => box.right > status.left && box.left < status.right && box.bottom > status.top && box.top < status.bottom).length, inside: status.left >= card.left && status.right <= card.right && status.bottom <= card.bottom };
      });
      expect(bare, `no-skills card @${label(scenario)}`).toEqual({ overlaps: 0, inside: true });
      // The line never runs into the skills row (which is top-aligned with the buttons) and stays inside the card.
      const geometry = await cards(candidate.page).nth(2).evaluate(li => {
        const status = li.querySelector('[role="status"]')!.getBoundingClientRect();
        const chips = [...li.querySelectorAll("[data-skill], [data-skills-more]")].map(chip => chip.getBoundingClientRect());
        const card = li.querySelector('[data-slot="card"]')!.getBoundingClientRect();
        return { overlaps: chips.filter(chip => chip.right > status.left && chip.left < status.right && chip.bottom > status.top && chip.top < status.bottom).length, inside: status.left >= card.left && status.right <= card.right };
      });
      await shot(candidate.page, `card-${label(scenario)}-candidate-status`);
      expect(geometry).toEqual({ overlaps: 0, inside: true });
    } finally {
      await visitor.context.close();
      await candidate.context.close();
    }
  }
});

test("many results: 50 cards of the same data share one height, ~4–5 per 1440 × 900 screen", async ({ browser }) => {
  const { context, page } = await boardPage(browser, { width: 1440, theme: "light" });
  try {
    await page.goto("/vacantes?q=catalogo-paginado&por_pagina=50");
    await expect(cards(page)).toHaveCount(50);
    const heights = await cards(page).evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
    expect(heights[0]).toBeLessThanOrEqual(185);
    // Cards fully visible in one 900 px screen once the list reaches the top (16 px gap).
    expect(Math.floor((900 + 16) / (heights[0] + 16))).toBeGreaterThanOrEqual(4);
    await expect(cards(page).first().getByRole("button", { name: /^Guardar / })).toBeVisible();
    // One 1440 × 900 screen with the list at the top, as a reader scrolls it.
    await cards(page).nth(10).evaluate(node => window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY - 120));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/card-1440-light-50-results.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  } finally {
    await context.close();
  }
});
