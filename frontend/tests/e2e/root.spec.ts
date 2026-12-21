import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { assertUiPrimitiveInventory } from "../support/assert-ui-primitive-inventory";

// The app root has no page of its own: the marketing landing that lived here
// was deleted (odd/tasks/static-marketing-site.md T8, L46). What stays is the
// foundation's preset identity, probed from the project configuration.

const FRONTEND_ROOT = process.cwd();

function readFrontendFile(relativePath: string): string {
  return readFileSync(join(FRONTEND_ROOT, relativePath), "utf8");
}

// Handwritten composition files owned by this foundation slice.
const COMPOSITION_FILES = [
  "src/app/layout.tsx",
  "src/components/brand/logo.tsx",
] as const;

// ---------------------------------------------------------------------------
// App root: login or panel, decided on the server (L46/L47).
// ---------------------------------------------------------------------------

test.describe("app root", () => {
  test("redirects a visitor to the employer login before rendering anything", async ({ request, page }) => {
    const response = await request.get("/", { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/empresa/login");
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(await response.text()).toBe("");

    await page.goto("/");
    await expect(page).toHaveURL(/\/empresa\/login$/);
  });
});

// ---------------------------------------------------------------------------
// Exact b27M1Ev2 preset identity and absence of ad hoc overrides.
// ---------------------------------------------------------------------------

test.describe("preset b27M1Ev2 triangulation", () => {
  test("project configuration keeps the exact decoded preset identity", () => {
    const componentsJson = JSON.parse(readFrontendFile("components.json"));
    expect(componentsJson.style).toBe("base-rhea"); // Rhea style on Base UI
    expect((componentsJson.tailwind as Record<string, unknown>).baseColor).toBe(
      "neutral",
    );
    expect(componentsJson.iconLibrary).toBe("lucide");
    expect(componentsJson.menuColor).toBe("default");
    expect(componentsJson.menuAccent).toBe("subtle");
    expect((componentsJson.aliases as Record<string, string>).ui).toBe(
      "@/components/ui",
    );

    const tsconfig = JSON.parse(readFrontendFile("tsconfig.json"));
    expect(
      (tsconfig.compilerOptions as Record<string, unknown>).paths,
    ).toMatchObject({ "@/*": ["./src/*"] });

    const pkg = JSON.parse(readFrontendFile("package.json"));
    const deps = {
      ...(pkg.dependencies as Record<string, string>),
      ...(pkg.devDependencies as Record<string, string>),
    };
    expect(deps.tailwindcss).toMatch(/^4\./); // Tailwind CSS v4
    expect(deps["@base-ui/react"]).toEqual(expect.any(String)); // explicit Base UI
    expect(deps["lucide-react"]).toEqual(expect.any(String)); // Lucide icons
    // Recharts 3.x is intentionally adopted by the employer dashboard charts;
    // this preset slice pins that adopted major instead of forbidding charts.
    expect(deps.recharts).toMatch(/^3\./);
  });

  test("globals.css keeps Violet theme, Neutral chart tokens, and Default radius", () => {
    const css = readFrontendFile("src/app/globals.css");

    // Violet theme: every --primary stop stays in the violet hue range.
    const primaryHues = [
      ...css.matchAll(/--primary:\s*oklch\(\s*[\d.]+\s+[\d.]+\s+([\d.]+)/g),
    ].map((match) => Number.parseFloat(match[1]));
    expect(primaryHues.length).toBeGreaterThanOrEqual(2);
    for (const hue of primaryHues) {
      expect(hue).toBeGreaterThan(280);
      expect(hue).toBeLessThan(310);
    }

    // Neutral chart tokens: zero chroma across all five stops per scheme block
    // (5 stops × :root + .dark + system-dark media block = 15 declarations).
    const chartStops = [
      ...css.matchAll(
        /--chart-\d:\s*oklch\(\s*[\d.]+\s+([\d.]+)\s+[\d.]+\s*\)/g,
      ),
    ];
    expect(chartStops).toHaveLength(15);
    for (const stop of chartStops) {
      expect(Number.parseFloat(stop[1])).toBe(0);
    }

    // Default radius anchor from the preset.
    expect(css).toContain("--radius: 0.625rem");
  });

  test("composition files carry no raw colors, custom radius, or scope-expanding primitives", () => {
    for (const relativePath of COMPOSITION_FILES) {
      const source = readFrontendFile(relativePath);
      expect(source, relativePath).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, relativePath).not.toMatch(
        /\[\s*(?:oklch|rgb|hsl|#[0-9a-fA-F])/,
      );
      expect(source, relativePath).not.toMatch(
        /(?:text|bg|border|ring|outline|fill|stroke|shadow|decoration|accent|caret)-\[/,
      );
      expect(source, relativePath).not.toMatch(/rounded-\[/);
      expect(source, relativePath).not.toMatch(
        /(?:from|import)\s+["']recharts/i,
      );
      expect(source, relativePath).not.toMatch(
        /(?:DropdownMenu|Menubar|ContextMenu|NavigationMenu)/,
      );
    }
  });

  test("enforces the required generic UI primitive inventory", () => {
    assertUiPrimitiveInventory(FRONTEND_ROOT);
  });
});
