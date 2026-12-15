/**
 * Colour budget (design/system.md «Presupuesto de color», odd/tasks/static-marketing-site.md L32): /talento opts into
 * the quiet palette first; `/` and `/candidatos` keep the default palette until the user approves the change.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

describe('quiet palette', () => {
  it('is opted into by /talento only', () => {
    expect(read('pages/talento.astro')).toMatch(/<BaseLayout[^>]*\bpalette="quiet"/);
    for (const page of ['pages/index.astro', 'pages/candidatos.astro', 'pages/404.astro']) {
      expect(read(page)).not.toMatch(/palette=/);
    }
  });

  it('is scoped to <main> and loaded with the global styles', () => {
    expect(read('layouts/BaseLayout.astro')).toMatch(/<main[^>]*data-palette=\{palette\}/);
    expect(read('styles/global.css')).toContain("@import './palette-quiet.css';");
  });

  it('keeps the rules: no literal colours, no glows, gradients only for rails and the closing corner wash', () => {
    const css = read('styles/palette-quiet.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    // Literal channels only for neutral black shadows.
    expect(css).not.toMatch(/rgb\(\s*(?!0 0 0 \/)\d/);
    expect(css).not.toMatch(/text-shadow|drop-shadow|conic-gradient/);
    // Linear gradients: only the single-colour (solid) connector rails.
    for (const gradient of css.match(/linear-gradient\([^;]*\)/g) ?? []) {
      expect(gradient).toBe('linear-gradient(rgb(var(--pf-tint) / 0.5), rgb(var(--pf-tint) / 0.5))');
    }
    // Radial gradients: only the closing card's corner wash.
    const radials = css.match(/^.*radial-gradient.*$/gm) ?? [];
    expect(radials.length).toBe(2);
    const blocks = css.split('}').filter((block) => block.includes('radial-gradient'));
    for (const block of blocks) expect(block).toMatch(/\.cta-shell::before\s*\{/);
  });

  it('has no gradient text and no magenta hue', () => {
    const css = read('styles/palette-quiet.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/--pf-text-gradient:\s*none;/);
    expect(css).toMatch(/--pf-magenta:\s*var\(--pf-tint\);/);
  });
});
