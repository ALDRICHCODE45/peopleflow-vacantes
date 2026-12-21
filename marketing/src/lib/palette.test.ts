/**
 * Colour budget, site-wide (design/system.md «Presupuesto de color»; odd/tasks/static-marketing-site.md L32–L37):
 * tinted neutrals, violet / violet tonal, cyan only for the current state, green only for real success, no magenta,
 * no gradient text, no glows besides the hero aurora and the closing corner wash, no visible illustrative tags.
 * Scans every stylesheet the site loads (global.css and its imports, plus the ones components link) and every
 * component and page.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(path, 'utf8');
const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');

function walk(dir: string, ext: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path, ext);
    return path.endsWith(ext) ? [path] : [];
  });
}

const astroFiles = walk(SRC, '.astro');

/** global.css and its @imports (recursively), plus stylesheets that components import by path. */
function loadedStylesheets(): string[] {
  const seen = new Set<string>();
  const visit = (path: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    for (const [, spec] of read(path).matchAll(/@import\s+'([^']+)'/g)) visit(join(dirname(path), spec!));
  };
  visit(join(SRC, 'styles/global.css'));
  for (const file of astroFiles) {
    for (const [, spec] of read(file).matchAll(/from '([^']+\.css)(?:\?url)?'/g)) visit(join(dirname(file), spec!));
  }
  return [...seen];
}

const sources = [...loadedStylesheets(), ...astroFiles].map((path) => ({
  path: relative(SRC, path),
  text: stripComments(read(path)),
}));

/** `property: value;` declarations of a source (CSS or Astro <style>, plus inline styles). */
function declarations(text: string): string[] {
  return [...text.matchAll(/([-a-z]+)\s*:\s*([^;{}]+);/g)].map(([, prop, value]) => `${prop}: ${value!.trim()}`);
}

const ACCENT = /--pf-(brand|cyan|grass|glow)\b|text-brand|tonal/;

describe('colour budget (site-wide)', () => {
  it('has no per-page palette opt-in left', () => {
    for (const { path, text } of sources) {
      expect(text, path).not.toMatch(/data-palette|palette=/);
    }
  });

  it('has no gradient text and no magenta', () => {
    for (const { path, text } of sources) {
      expect(text, path).not.toMatch(/background-clip:\s*text|class="grad"|\.grad\b/);
      expect(text, path).not.toMatch(/magenta|217 70 239|#d946ef|#e879f9/i);
    }
  });

  it('has no glows: no coloured blurred shadows, no text-shadow, no coloured drop-shadow', () => {
    for (const { path, text } of sources) {
      for (const decl of declarations(text)) {
        if (decl.startsWith('text-shadow')) throw new Error(`${path}: ${decl}`);
        if (decl.startsWith('box-shadow') || decl.startsWith('filter')) {
          // Each shadow layer: a blur radius > 0 combined with an accent colour is a glow.
          for (const layer of decl.split(/,(?![^(]*\))/)) {
            const blurred = /(-?\d+(?:\.\d+)?px\s+){2}[1-9]\d*px/.test(layer) || /drop-shadow\(\s*\S+\s+\S+\s+[1-9]/.test(layer);
            expect(blurred && ACCENT.test(layer), `${path}: ${decl}`).toBe(false);
          }
        }
      }
    }
  });

  it('keeps the light to the hero aurora and the closing corner wash: no other accent gradient', () => {
    for (const { path, text } of sources) {
      for (const decl of declarations(text)) {
        if (/^(-webkit-)?mask-image/.test(decl)) continue;
        if (!/gradient\(/.test(decl)) continue;
        const accent = ACCENT.test(decl) || /#[0-9a-f]{3,8}\b|rgb\(\s*\d/i.test(decl.replace(/rgb\(0 0 0 \/[^)]*\)|#000\b/g, ''));
        if (!accent) continue;
        // The only accent gradient allowed is ClosingCta's static violet corner wash.
        expect(path, decl).toBe('components/ClosingCta.astro');
        expect(decl, path).toMatch(/^background: radial-gradient\(55% 65% at 100% 0%, rgb\(var\(--pf-brand\) \/ 0\.\d+\), transparent 72%\)$/);
      }
    }
  });

  it('uses tinted neutrals, never a pure gray literal', () => {
    for (const { path, text } of sources) {
      for (const [, r, g, b] of text.matchAll(/rgb\(\s*(\d+)\s+(\d+)\s+(\d+)/g)) {
        const gray = r === g && g === b && r !== '0' && r !== '255';
        expect(gray, `${path}: rgb(${r} ${g} ${b})`).toBe(false);
      }
      for (const [hex] of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
        const h = hex.slice(1).toLowerCase();
        const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
        const gray = full.slice(0, 2) === full.slice(2, 4) && full.slice(2, 4) === full.slice(4) && !['00', 'ff'].includes(full.slice(0, 2));
        expect(gray, `${path}: ${hex}`).toBe(false);
      }
    }
    const tokens = read(join(SRC, 'styles/tokens.css'));
    expect(tokens).toMatch(/--pf-tint:\s*\d+ \d+ \d+;/);
  });

  it('paints mocks with the state colours, not literal hues', () => {
    for (const { path, text } of sources.filter((s) => /^(pages|components\/home)\//.test(s.path))) {
      expect(text, path).not.toMatch(/#[0-9a-f]{6}\b/i);
    }
    for (const page of ['pages/index.astro', 'pages/candidatos.astro', 'pages/talento.astro']) {
      // One cyan «current» node per stage at most.
      expect((read(join(SRC, page)).match(/tone: 'cy'/g) ?? []).length, page).toBeLessThanOrEqual(1);
    }
  });

  it('shows no visible illustrative tags or captions on mocks (L36–L37)', () => {
    for (const { path, text } of sources) {
      expect(text, path).not.toMatch(/tag-demo|stage-note|stepper-note|class="pnote"/);
      expect(text, path).not.toMatch(/\btag="|\bnote=\{/);
      expect(text, path).not.toMatch(/>\s*(Vista de ejemplo|Vista ilustrativa|Ilustrativa|Ejemplo)\s*</);
    }
  });
});
