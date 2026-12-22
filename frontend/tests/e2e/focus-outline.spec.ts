import { expect as baseExpect, test, type Page } from "@playwright/test";

// The app-wide focus indicator (odd/tasks/ui-audit-fixes.md S7, design/ui-audit/README.md #6), measured in the browser.

// Dev-mode first compiles are slow; the check itself is short.
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });

/** The focused element's indicator: a solid outline of ≥ 2 px, or null; its colour against the page background. */
const focusPaint = (page: Page) => page.evaluate(() => {
  const element = document.activeElement as HTMLElement | null;
  if (!element || element === document.body) return null;
  // The ring may sit on the control or on its input-group frame (the inner input draws none).
  const target = element.closest<HTMLElement>("[data-slot=input-group]") ?? element;
  const style = getComputedStyle(target);
  const canvas = document.createElement("canvas").getContext("2d")!;
  const rgb = (color: string) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = "#000"; canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const luminance = (color: string) => { const [r, g, b] = rgb(color).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const page = getComputedStyle(document.body).backgroundColor;
  const [a, b] = [luminance(style.outlineColor), luminance(page)].sort((x, y) => y - x);
  return { name: (element.getAttribute("aria-label") || element.textContent || element.getAttribute("placeholder") || "").trim().slice(0, 30), style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth), contrast: (a + 0.05) / (b + 0.05) };
});

// Audit A4 (README #6): buttons, header links and fields showed a grey 3 px halo at ≈ 1.5:1; the filters a violet outline.
test("one visible focus ring: a 2 px solid outline at ≥ 3:1 on every stop of the board header, search and filters, light and dark", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ colorScheme, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto("/vacantes");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const weak: string[] = [];
    for (let stop = 0; stop < 14; stop += 1) {
      await page.keyboard.press("Tab");
      const paint = await focusPaint(page);
      if (paint && (paint.style !== "solid" || paint.width < 2 || paint.contrast < 3)) weak.push(`${paint.name}: ${paint.style} ${paint.width}px ${paint.contrast.toFixed(2)}:1`);
    }
    expect(weak, colorScheme).toEqual([]);
    await context.close();
  }
});
