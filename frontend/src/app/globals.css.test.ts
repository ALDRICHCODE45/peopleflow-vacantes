import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Vitest runs from frontend/, so cwd-relative paths keep the assertions stable.
const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

// Every @font-face body in the stylesheet, in source order. The face for the
// heading role is asserted below so the declared family can never become an
// unresolved reference to a face nobody ships.
const fontFaceBlocks = [...css.matchAll(/@font-face\s*\{([^}]*)\}/gu)].map(
  (match) => match[1],
);

function cssBlock(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(
    start,
    `expected a ${selector} block in globals.css`,
  ).toBeGreaterThanOrEqual(0);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

// Approved palette contract: design/screens/assets/base.css reference tokens,
// consumed exactly (base, surface, surface2, elevated, line, ink, muted). The
// mapping into the shadcn semantic variables is documented in globals.css and
// asserted here so neither side can drift silently:
//
//   reference --base      -> --background           (page foundation)
//   reference --ink       -> --foreground           (+ *-foreground roles)
//   reference --surface   -> --card
//   reference --elevated  -> --popover
//   reference --surface2  -> --secondary / --muted / --accent
//   reference --line      -> --border / --input
//   reference --muted     -> --muted-foreground
//   reference --top-glow-alpha    -> --pf-glow-alpha
//   reference --grid-dot-alpha    -> --pf-grid-dot-alpha
//
// The violet accent family (primary, primary-foreground) is the single brand
// violet shared with the marketing site (asserted in «one brand violet» below);
// chart tokens stay neutral.
const REFERENCE_LIGHT = {
  base: "#F7F5FB",
  surface: "#FFFFFF",
  surface2: "#F1EEF7",
  elevated: "#FFFFFF",
  line: "#E4DFF0",
  ink: "#1A1626",
  muted: "#6B6480",
};

const REFERENCE_DARK = {
  base: "#0C0912",
  surface: "#15121F",
  surface2: "#171226",
  elevated: "#1A1626",
  line: "#262233",
  ink: "#F6F2FF",
  muted: "#A79FBF",
};

function expectBlockTokens(
  block: string,
  label: string,
  palette: typeof REFERENCE_LIGHT,
) {
  expect(block, `${label} background`).toContain(
    `--background: ${palette.base}`,
  );
  expect(block, `${label} foreground`).toContain(
    `--foreground: ${palette.ink}`,
  );
  expect(block, `${label} card`).toContain(`--card: ${palette.surface}`);
  expect(block, `${label} card foreground`).toContain(
    `--card-foreground: ${palette.ink}`,
  );
  expect(block, `${label} popover`).toContain(`--popover: ${palette.elevated}`);
  expect(block, `${label} popover foreground`).toContain(
    `--popover-foreground: ${palette.ink}`,
  );
  expect(block, `${label} secondary`).toContain(
    `--secondary: ${palette.surface2}`,
  );
  expect(block, `${label} secondary foreground`).toContain(
    `--secondary-foreground: ${palette.ink}`,
  );
  expect(block, `${label} muted`).toContain(`--muted: ${palette.surface2}`);
  expect(block, `${label} muted foreground`).toContain(
    `--muted-foreground: ${palette.muted}`,
  );
  expect(block, `${label} accent`).toContain(`--accent: ${palette.surface2}`);
  expect(block, `${label} accent foreground`).toContain(
    `--accent-foreground: ${palette.ink}`,
  );
  expect(block, `${label} border`).toContain(`--border: ${palette.line}`);
  expect(block, `${label} input`).toContain(`--input: ${palette.line}`);
}

describe("public vacancy reference presentation", () => {
  it("uses the foreground-strength brand token for public accent text in both themes", () => {
    expect(cssBlock(".pf-public-accent")).toContain("color: var(--brand-decorative-strong)");
    expect(cssBlock(".pf-public-title:hover")).toContain("color: var(--brand-decorative-strong)");
  });
  it("keeps anchor navigation scrollable, focusable and target-aware for every section", () => {
    expect(cssBlock(".pf-job-section-nav")).toContain("overflow-x: auto");
    expect(cssBlock(".pf-job-section-nav a:focus-visible")).toContain("outline:");
    for (const id of ["descripcion", "requisitos", "beneficios", "habilidades"]) {
      expect(css).toContain(`:has(#${id}:target) .pf-job-section-nav a[href=\"#${id}\"]`);
    }
    expect(css).toContain("border-bottom-color: var(--primary)");
  });
  it("styles rich bullet lists with check marks without changing ordered list numbering", () => {
    expect(cssBlock(".pf-job-description ul")).toContain("list-style: none");
    expect(cssBlock(".pf-job-description ul > li::before")).toContain('content: "✓"');
    expect(css).not.toContain(".pf-job-description ol {");
  });
});

describe("globals.css foundation tokens", () => {
  it("keeps the Tailwind v4 semantic token mapping", () => {
    expect(css).toContain('@import "tailwindcss"');
    expect(css).toContain("@theme inline");
    expect(css).toContain("--color-background: var(--background)");
    expect(css).toContain("--font-sans: var(--font-sans)");
  });

  it("documents the approved reference palette source", () => {
    // The reconciliation must name its authority so future edits know the
    // contract instead of silently drifting.
    expect(css).toContain("design/screens/assets/base.css");
  });

  it("defines light semantic tokens from the approved reference palette", () => {
    const root = cssBlock(":root");
    expectBlockTokens(root, "light", REFERENCE_LIGHT);
    // Brand identity (one violet, radius, focus ring).
    expect(root).toContain("--primary: #9336EA");
    expect(root).toContain("--primary-foreground: #FFFFFF");
    expect(root).toContain("--radius: 0.625rem");
    expect(root).toContain("--ring:");
    // Reference ambient intensities for the light scheme.
    expect(root).toContain("--pf-glow-alpha: 0.12");
    expect(root).toContain("--pf-grid-dot-alpha: 0.07");
  });

  it("defines dark semantic tokens from the approved reference palette", () => {
    const dark = cssBlock(".dark");
    expectBlockTokens(dark, "dark", REFERENCE_DARK);
    // The same brand violet as light: dark mode is never a deeper, dimmer fill.
    expect(dark).toContain("--primary: #9336EA");
    expect(dark).toContain("--primary-foreground: #FFFFFF");
    // Reference ambient intensities for the dark scheme.
    expect(dark).toContain("--pf-glow-alpha: 0.22");
    expect(dark).toContain("--pf-grid-dot-alpha: 0.11");
  });

  it("activates the approved dark palette from system preference without a toggle", () => {
    const mediaStart = css.indexOf("@media (prefers-color-scheme: dark)");
    expect(mediaStart).toBeGreaterThanOrEqual(0);
    const media = css.slice(mediaStart);
    expect(media).toContain("--background: #0C0912");
    expect(media).toContain("--pf-glow-alpha: 0.22");
    expect(media).toContain("--pf-grid-dot-alpha: 0.11");
  });

  it("keeps a visible safe focus ring", () => {
    expect(css).toContain("--ring:");
    expect(css).toContain("outline-ring");
  });

  // Audit A4 (design/ui-audit/README.md #6): the grey `--ring` (oklch .708, a 50 % halo ≈ 1.5:1 on the page) becomes the
  // violet text step (light #7B22C9 6.66:1 on the page, dark #A28CED 7.06:1), in every theme block, sidebar included,
  // and one 2 px outline utility replaces the translucent halos.
  it("points the focus ring tokens at the violet text step in every theme block", () => {
    const mediaStart = css.indexOf("@media (prefers-color-scheme: dark)");
    for (const block of [cssBlock(":root"), cssBlock(".dark"), css.slice(mediaStart, css.indexOf("}", css.indexOf("--ring:", mediaStart)))]) {
      expect(block).toMatch(/--ring: var\(--primary-text\);/u);
      expect(block).toMatch(/--sidebar-ring: var\(--primary-text\);/u);
      expect(block).not.toMatch(/--ring: oklch/u);
    }
  });

  it("defines one 2 px solid focus outline utility over --ring", () => {
    const start = css.indexOf("@utility pf-focus-outline {");
    expect(start).toBeGreaterThanOrEqual(0);
    const body = css.slice(start, css.indexOf("}", start));
    expect(body).toContain("outline: 2px solid var(--ring);");
    expect(body).toContain("outline-offset: 2px;");
  });

  it("applies the app face (Geist) to the body and to headings", () => {
    expect(css).toContain("--font-heading: var(--font-sans)");
    expect(css).toContain("--font-sans: var(--font-sans)");
    expect(css).toMatch(/html\s*{\s*@apply font-sans/);
  });

  it("keeps chart tokens neutral and the destructive token untouched", () => {
    const root = cssBlock(":root");
    expect(root).toContain("--chart-1: oklch(0.87 0 0)");
    expect(root).toContain("--chart-5: oklch(0.269 0 0)");
    expect(root).toContain("--destructive: oklch(0.577 0.245 27.325)");
  });
});

describe("pipeline reference presentation", () => {
  it("derives every stage tint from semantic tokens and adapts process contrast in both dark modes", () => {
    for (const [selector, token] of [[".stage-neutral", "muted-foreground"], [".stage-info", "status-info"], [".stage-review", "status-review"], [".stage-process", "primary"], [".stage-success", "status-success"], [".stage-danger", "status-danger"]]) {
      expect(cssBlock(selector)).toContain(`--stage: var(--${token})`);
    }
    expect(cssBlock(".stage-column")).toContain("color-mix(in oklch, var(--stage) 4%, var(--background))");
    expect(cssBlock(".dark .stage-process")).toContain("var(--primary) 60%, var(--foreground)");
    expect(cssBlock(":root:not([data-theme]) .stage-process")).toContain("var(--primary) 60%, var(--foreground)");
  });
  it("contains each column's vertical scroll without changing the board's horizontal snap", () => {
    expect(cssBlock('.pf-column-scroll > [data-slot="scroll-area-viewport"]')).toContain("overscroll-behavior-y: contain");
    expect(cssBlock('.pf-board-scroll > [data-slot="scroll-area-viewport"]')).toContain("scroll-snap-type: x proximity");
  });
  it("keeps structural card edges, scoped success progress and contained overlay scrolling", () => {
    expect(cssBlock('[data-slot="card"].pf-candidate-card')).toContain("border: 1px solid transparent");
    expect(cssBlock('.pf-board-coverage [data-slot="progress-track"]')).toContain("height: 4px");
    expect(cssBlock('.pf-board-coverage [data-slot="progress-indicator"]')).toContain("var(--status-success)");
    expect(cssBlock('.pf-sheet-scroll > [data-slot="scroll-area-viewport"]')).toContain("overscroll-behavior: contain");
    expect(css).not.toMatch(/\[data-slot=["']sheet-overlay["']\]\s*\{/u);
  });
});

describe("app typography", () => {
  it("uses the app face (Geist) for headings too; no Clash Display in the app", () => {
    expect(css).toContain("--font-heading: var(--font-sans)");
    expect(css).not.toContain("Clash Display");
    expect(fontFaceBlocks).toHaveLength(0);
  });

  it("maps the mono role to Geist Mono with a system monospace fallback; no JetBrains Mono", () => {
    expect(css).toMatch(/--font-mono: var\(--font-geist-mono\), ui-monospace,[^;]*monospace;/);
    expect(css).not.toMatch(/JetBrains/i);
  });

  it("names Geist, not Inter, as the app face in its comments", () => {
    expect(css).not.toMatch(/\bInter\b/u);
  });

  it("keeps no remote font dependency", () => {
    expect(css).not.toMatch(/https?:\/\//u);
    expect(css).not.toMatch(/fontshare|googleapis|gstatic|cdn\./iu);
  });
});

describe("ambient depth for the public vacancy list", () => {
  it("defines per-scheme ambient intensity tokens without touching preset identity", () => {
    const root = cssBlock(":root");
    expect(root).toContain("--pf-glow-alpha:");
    expect(root).toContain("--pf-grid-dot-alpha:");

    const mediaStart = css.indexOf("@media (prefers-color-scheme: dark)");
    expect(mediaStart).toBeGreaterThanOrEqual(0);
    const media = css.slice(mediaStart);
    expect(media).toContain("--pf-glow-alpha:");
    expect(media).toContain("--pf-grid-dot-alpha:");
  });

  it("drives the static top glow and masked dot grid from the semantic primary token", () => {
    const glow = cssBlock(".pf-top-glow");
    expect(glow).toContain("var(--primary)");
    expect(glow).toContain("radial-gradient");

    const grid = cssBlock(".pf-dot-grid");
    expect(grid).toContain("var(--primary)");
    expect(grid).toContain("radial-gradient");
    expect(grid).toContain("mask-image");
  });
});

describe("ambient depth for the public vacancy list", () => {
  it("defines per-scheme ambient intensity tokens without touching preset identity", () => {
    const root = cssBlock(":root");
    expect(root).toContain("--pf-glow-alpha:");
    expect(root).toContain("--pf-grid-dot-alpha:");

    const mediaStart = css.indexOf("@media (prefers-color-scheme: dark)");
    expect(mediaStart).toBeGreaterThanOrEqual(0);
    const media = css.slice(mediaStart);
    expect(media).toContain("--pf-glow-alpha:");
    expect(media).toContain("--pf-grid-dot-alpha:");
  });

  it("drives the static top glow and masked dot grid from the semantic primary token", () => {
    const glow = cssBlock(".pf-top-glow");
    expect(glow).toContain("var(--primary)");
    expect(glow).toContain("radial-gradient");

    const grid = cssBlock(".pf-dot-grid");
    expect(grid).toContain("var(--primary)");
    expect(grid).toContain("radial-gradient");
    expect(grid).toContain("mask-image");
  });
});

// WCAG 2.x relative luminance and contrast ratio for #RRGGBB values.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** sRGB mix of `a` over `b` at `weight` (a close stand-in for the oklab color-mix of a 10 % tint). */
function mixHex(a: string, b: string, weight: number): string {
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * weight + parseInt(b.slice(i, i + 2), 16) * (1 - weight)).toString(16).padStart(2, "0")).join("")}`;
}

describe("one brand violet shared with the marketing site (odd/tasks/ui-audit-fixes.md S3)", () => {
  const BRAND = "#9336EA";
  const TEXT_LIGHT = "#7B22C9";
  const tokens = readFileSync(join(process.cwd(), "../marketing/src/styles/tokens.css"), "utf8");
  const media = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));

  it("fills the primary action with the site's violet in light, dark and system dark", () => {
    // marketing `.btn-primary` is rgb(var(--pf-brand)) with #fff text.
    expect(tokens).toContain("--pf-brand: 147 54 234;");
    expect(BRAND.toLowerCase()).toBe(`#${[147, 54, 234].map((v) => v.toString(16).padStart(2, "0")).join("")}`);
    for (const block of [cssBlock(":root"), cssBlock(".dark"), media]) {
      expect(block).toContain(`--primary: ${BRAND}`);
      expect(block).toContain("--primary-foreground: #FFFFFF");
      expect(block).toContain("--sidebar-primary: var(--primary)");
    }
    expect(css).not.toMatch(/--primary: oklch/u);
  });

  it("mirrors the same violet in the marketing tokens (--primary is the brand channel in both themes)", () => {
    expect(tokens.match(/--primary: rgb\(var\(--pf-brand\)\);/gu)).toHaveLength(2);
    expect(tokens.match(/--primary-foreground: #ffffff;/giu)).toHaveLength(2);
    expect(tokens).not.toMatch(/--primary: oklch/u);
    expect(tokens).toContain(`--primary-text: ${TEXT_LIGHT};`);
  });

  it("takes small violet text from the deep brand step in light and the strong tone in dark", () => {
    const tones = (opening: string) => {
      const start = css.indexOf(opening);
      expect(start, opening).toBeGreaterThanOrEqual(0);
      return css.slice(start, css.indexOf("}", start));
    };
    expect(tones(":root {\n  --pf-tint-base")).toContain(`--primary-text: ${TEXT_LIGHT}`);
    expect(tones(".dark {\n  --pf-tint-base")).toContain("--primary-text: var(--brand-decorative-strong)");
  });

  it("keeps white on the violet and violet text on the light surfaces at AA (>= 4.5:1)", () => {
    expect(contrast("#FFFFFF", BRAND)).toBeGreaterThanOrEqual(4.5); // 5.31
    for (const surface of ["#F7F5FB", "#FFFFFF", "#F1EEF7", mixHex(BRAND, "#FFFFFF", 0.1), mixHex(BRAND, "#FFFFFF", 0.12)]) {
      expect(contrast(TEXT_LIGHT, surface), `${TEXT_LIGHT} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    // The fill itself reads as a 3:1 shape on both page backgrounds (dark: 3.72, the old dark fill was 2.15).
    expect(contrast(BRAND, "#F7F5FB")).toBeGreaterThanOrEqual(3);
    expect(contrast(BRAND, "#0C0912")).toBeGreaterThanOrEqual(3);
  });
});
