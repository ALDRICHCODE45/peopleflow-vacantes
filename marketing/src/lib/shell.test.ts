/**
 * Header guards (odd/tasks/public-board-chrome.md S8, L18): «Vacantes» sits after «Busca empleo» in the desktop nav and
 * the phone menu (as on the board's header) and is never current here; the floating capsule is exactly as wide as the
 * page content (`.container`'s content box) at every breakpoint, from one pair of tokens the app's board mirrors
 * (frontend/src/components/public-board/board-frame.ts). Playwright measures the rendered edges (S8 evidence).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const read = (path: string) =>
  readFileSync(join(SRC, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '');

const header = read('components/Header.astro');
const mobile = read('components/MobileMenu.astro');
const tokens = read('styles/tokens.css');
const global = read('styles/global.css');

/** The opening tag of the element whose attributes contain `marker`. */
function tagWith(source: string, marker: string): string {
  const at = source.indexOf(marker);
  expect(at, `missing ${marker}`).toBeGreaterThan(-1);
  return source.slice(source.lastIndexOf('<', at), source.indexOf('>', at) + 1);
}

/** The body of the first CSS rule for `selector` inside `source` (optionally after `from`). */
function rule(source: string, selector: string, from = 0): string {
  const start = source.indexOf(`${selector} {`, from);
  expect(start, `missing rule ${selector}`).toBeGreaterThan(-1);
  return source.slice(start, source.indexOf('}', start));
}

describe('«Vacantes» in the site header (S8)', () => {
  it('desktop: after the «Busca empleo» dropdown, inside the main nav, never aria-current', () => {
    const board = header.indexOf('href={nav.board.href}');
    expect(board).toBeGreaterThan(header.indexOf('id="nav-jobs"'));
    expect(board).toBeLessThan(header.indexOf('</nav>'));
    expect(tagWith(header, 'href={nav.board.href}')).not.toMatch(/aria-current/);
  });

  it('phone menu: after the «Busca empleo» group, before «Ingresar», never aria-current', () => {
    const board = mobile.indexOf('href={nav.board.href}');
    expect(board).toBeGreaterThan(mobile.indexOf('nav.jobs.options'));
    expect(board).toBeLessThan(mobile.indexOf('id="m-group-signin"'));
    expect(tagWith(mobile, 'href={nav.board.href}')).not.toMatch(/aria-current/);
  });
});

describe('one content width (S8)', () => {
  it('tokens: 1216 px of content, 32 px gutters (20 px below 640)', () => {
    expect(rule(tokens, ':root')).toMatch(/--content-width:\s*1216px;/);
    expect(rule(tokens, ':root')).toMatch(/--gutter:\s*32px;/);
    expect(tokens).toMatch(/@media \(max-width: 639\.98px\) \{\s*:root \{\s*--gutter:\s*20px;/);
  });

  it('.container = content width + gutters', () => {
    const container = rule(global, '.container');
    expect(container).toMatch(/max-width:\s*calc\(var\(--content-width\) \+ 2 \* var\(--gutter\)\);/);
    expect(container).toMatch(/padding:\s*0 var\(--gutter\);/);
    // No per-breakpoint override of the gutter outside the token.
    expect(global).not.toMatch(/\.container \{\s*padding:\s*0 20px/);
  });

  it('the capsule spans the same box: gutter padding on the header, content width on the capsule, at every breakpoint', () => {
    expect(header).not.toMatch(/1180px/);
    expect(rule(header, '.capsule')).toMatch(/max-width:\s*var\(--content-width\);/);
    const headerRules = [...header.matchAll(/\.site-header \{([^}]*)\}/g)].map((m) => m[1] ?? '');
    expect(headerRules.length).toBeGreaterThan(0);
    for (const body of headerRules) {
      const padding = body.match(/padding:\s*([^;]+);/)?.[1];
      if (padding) expect(padding).toMatch(/^\d+px var\(--gutter\) 0$/);
    }
  });

  it('the phone menu lines up with the capsule', () => {
    const menu = rule(mobile, '.m-menu');
    expect(menu).toMatch(/left:\s*var\(--gutter\);/);
    expect(menu).toMatch(/right:\s*var\(--gutter\);/);
  });
});
