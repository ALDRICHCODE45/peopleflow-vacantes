import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Audit A4 (design/ui-audit/README.md #6, design/system.md «Brand purple» rule 6): one visible focus ring everywhere, a
// 2 px solid outline in `--ring` 2 px out (`pf-focus-outline`), instead of translucent `ring-ring/30–50` halos (≈ 1.5:1).
const root = join(process.cwd(), "src");
const sources = (readdirSync(root, { recursive: true }) as string[])
  .filter(file => file.endsWith(".tsx") && !/\.test\.tsx$/u.test(file))
  .map(file => ({ file, text: readFileSync(join(root, file), "utf8") }));

describe("focus ring", () => {
  it("leaves no translucent ring-ring halo on a focus state anywhere in the app", () => {
    // Any variant chain that mentions focus (focus-visible, focus-within, has-[:focus-visible], data-[focused=true]).
    const halo = /[^\s"'`]*focus[^\s"'`]*:ring-ring\/\d+/gu;
    const offenders = sources.flatMap(({ file, text }) => [...text.matchAll(halo)].map(match => `${file}: ${match[0]}`));
    expect(sources.length).toBeGreaterThan(100);
    expect(offenders).toEqual([]);
  });

  it.each([
    "components/ui/button.tsx", "components/ui/input.tsx", "components/ui/textarea.tsx", "components/ui/select.tsx",
    "components/ui/checkbox.tsx", "components/ui/radio-group.tsx", "components/ui/switch.tsx", "components/ui/tabs.tsx",
    "components/ui/toggle.tsx", "components/ui/badge.tsx", "components/ui/input-group.tsx", "components/ui/combobox.tsx",
    "components/company-dashboard/ui/button.tsx", "components/public-board/board-header.tsx", "components/public-board/board-phone-menu.tsx",
  ])("%s focuses with the shared 2 px outline", file => {
    const text = sources.find(source => source.file === file)!.text;
    expect(text).toMatch(/(focus-visible|focus-within|:focus-visible\]):pf-focus-outline/u);
    expect(text).not.toMatch(/focus-visible:border-ring/u);
  });
});
