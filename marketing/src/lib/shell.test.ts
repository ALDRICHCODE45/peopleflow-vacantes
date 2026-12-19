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
  it('tokens: 1216 px of content, 32 px gutters (20 px below 640); in rem on phones like the board (S11)', () => {
    expect(rule(tokens, ':root')).toMatch(/--content-width:\s*1216px;/);
    expect(rule(tokens, ':root')).toMatch(/--gutter:\s*32px;/);
    // The board's gutters are Tailwind's px-5 / sm:px-8 (rem): same 20 / 32 px at default text, grow with large text.
    expect(tokens).toMatch(/@media \(max-width: 767\.98px\) \{\s*:root \{\s*--gutter:\s*2rem;/);
    expect(tokens).toMatch(/@media \(max-width: 639\.98px\) \{\s*:root \{\s*--gutter:\s*1\.25rem;/);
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
      if (padding) expect(padding).toMatch(/^[\d.]+(px|rem) var\(--gutter\) 0$/);
    }
  });

  it('the phone menu lines up with the capsule', () => {
    const menu = rule(mobile, '.m-menu');
    expect(menu).toMatch(/left:\s*var\(--gutter\);/);
    expect(menu).toMatch(/right:\s*var\(--gutter\);/);
  });
});

/**
 * S11 phones (L27 «Barra en sitio: Sí, en los dos»): below 768 px the site's header and menu are the board's
 * (frontend/src/components/public-board/board-header.tsx `max-md:` classes and board-phone-menu.tsx). Playwright compares
 * the rendered boxes with the board's; these guards keep the structure, labels, a11y attributes and rem sizing.
 */
const phoneMenu = read('components/PhoneMenu.astro');

/** Every `@media (max-width: 767.98px) { … }` block of a source (balanced braces). */
function phoneBlocks(source: string): string[] {
  const blocks: string[] = [];
  let at = source.indexOf('@media (max-width: 767.98px)');
  while (at > -1) {
    let depth = 0;
    let end = source.indexOf('{', at);
    for (let i = end; i < source.length; i++) {
      if (source[i] === '{') depth++;
      if (source[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    blocks.push(source.slice(at, end + 1));
    at = source.indexOf('@media (max-width: 767.98px)', end);
  }
  return blocks;
}

describe('phone header (S11)', () => {
  it('«Menú»: a 44 px button with icon + label that opens the phone dialog', () => {
    const tag = tagWith(header, 'data-phone-menu-open');
    expect(tag).toMatch(/<button/);
    expect(tag).toMatch(/type="button"/);
    expect(tag).toMatch(/aria-label="Menú"/);
    expect(tag).toMatch(/aria-expanded="false"/);
    expect(tag).toMatch(/aria-controls="phone-menu"/);
    const body = header.slice(header.indexOf('data-phone-menu-open'), header.indexOf('</button>', header.indexOf('data-phone-menu-open')));
    expect(body).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(body).toMatch(/>\s*Menú\s*$/);
  });

  it('renders the phone dialog inside the header, after the S6 panel', () => {
    expect(header).toMatch(/import PhoneMenu from '\.\/PhoneMenu\.astro';/);
    expect(header.indexOf('<PhoneMenu')).toBeGreaterThan(header.indexOf('<MobileMenu'));
    expect(header.indexOf('<PhoneMenu')).toBeLessThan(header.indexOf('</header>'));
  });

  it('phone geometry in rem: 6 px + gutter, 50 px capsule, 24 px logo in a 44 px link, theme hidden, S6 button and panel hidden', () => {
    const css = phoneBlocks(header).join('\n');
    expect(css).toMatch(/\.site-header \{[^}]*padding:\s*0\.375rem var\(--gutter\) 0;/);
    const capsule = css.match(/\.capsule \{([^}]*)\}/)?.[1] ?? '';
    expect(capsule).toMatch(/height:\s*3\.125rem;/);
    expect(capsule).toMatch(/min-height:\s*0;/);
    expect(capsule).toMatch(/gap:\s*0\.25rem;/);
    expect(capsule).toMatch(/padding:\s*0\.1875rem 0\.1875rem 0\.1875rem 0\.75rem;/);
    expect(capsule).toMatch(/border-radius:\s*var\(--radius-2xl\);/);
    expect(css).toMatch(/\.brand \{[^}]*min-height:\s*2\.75rem;/);
    expect(css).toMatch(/\.brand :global\(\.pf-logo img\) \{[^}]*height:\s*1\.5rem;/);
    expect(css).toMatch(/\.capsule :global\(\.theme\),\s*\.menu-btn,\s*:global\(#mobile-menu\) \{[^}]*display:\s*none !important;/);
    // Lengths in rem; only hairlines and the shadow (px on the board too) stay in px.
    expect(css.replace(/@media \([^)]*\)/g, '').replace(/box-shadow:[^;]*;/g, '')).not.toMatch(/\b(?!1px)\d+px\b/);
  });

  it('the «Menú» button is hidden from 768 px (S6 keeps its own icon button there)', () => {
    expect(rule(header, '.phone-menu-btn')).toMatch(/display:\s*none;/);
    const css = phoneBlocks(header).join('\n');
    expect(css).toMatch(/\.phone-menu-btn \{[^}]*display:\s*inline-flex;/);
  });
});

describe('phone menu dialog (S11)', () => {
  it('is a modal dialog labelled «Menú», hidden until opened, with the background colour over the viewport', () => {
    const tag = tagWith(phoneMenu, 'id="phone-menu"');
    expect(tag).toMatch(/role="dialog"/);
    expect(tag).toMatch(/aria-modal="true"/);
    expect(tag).toMatch(/aria-label="Menú"/);
    expect(tag).toMatch(/\shidden[\s>]/);
    const dialog = rule(phoneMenu, '.p-menu');
    expect(dialog).toMatch(/position:\s*fixed;/);
    expect(dialog).toMatch(/inset:\s*0;/);
    expect(dialog).toMatch(/background:\s*var\(--background\);/);
    expect(dialog).toMatch(/overflow:\s*hidden;/);
  });

  it('repeats the header row: the logo link and «✕ Cerrar» (aria-label «Cerrar menú») first', () => {
    const logo = tagWith(phoneMenu, 'class="p-brand"');
    expect(logo).toMatch(/href="\/"/);
    expect(logo).toMatch(/aria-label="PeopleFlow, inicio"/);
    const close = tagWith(phoneMenu, 'data-phone-menu-close');
    expect(close).toMatch(/aria-label="Cerrar menú"/);
    const body = phoneMenu.slice(phoneMenu.indexOf('data-phone-menu-close'), phoneMenu.indexOf('</button>', phoneMenu.indexOf('data-phone-menu-close')));
    expect(body).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(body).toMatch(/>\s*Cerrar\s*$/);
    expect(phoneMenu.indexOf('class="p-brand"')).toBeLessThan(phoneMenu.indexOf('aria-label="Sitio"'));
  });

  it('order: nav «Sitio» (nav.phone, aria-current) · group «Ingresar» (Candidato / Empresa) · «Tema» with the theme button; no CTA', () => {
    const site = phoneMenu.indexOf('aria-label="Sitio"');
    const signin = phoneMenu.indexOf('id="p-group-signin"');
    const theme = phoneMenu.indexOf('<ThemeToggle');
    expect(site).toBeGreaterThan(-1);
    expect(signin).toBeGreaterThan(site);
    expect(theme).toBeGreaterThan(signin);
    expect(phoneMenu).toMatch(/nav\.phone\.map/);
    expect(phoneMenu).toMatch(/aria-current=\{item\.current \? 'page' : undefined\}/);
    expect(tagWith(phoneMenu, 'role="group"')).toMatch(/aria-labelledby="p-group-signin"/);
    expect(phoneMenu).toMatch(/<span id="p-group-signin"[^>]*>Ingresar<\/span>/);
    expect(phoneMenu).toMatch(/nav\.signIn\.map/);
    expect(phoneMenu).toMatch(/>Tema</);
    expect(phoneMenu).not.toMatch(/nav\.cta/);
  });

  it('rows, buttons and dividers in rem: 48 px rows, 44 px outlined buttons, 12 px list, 20 px divider inset', () => {
    const row = rule(phoneMenu, '.p-row');
    expect(row).toMatch(/min-height:\s*3rem;/);
    expect(row).toMatch(/padding:\s*0 0\.75rem;/);
    expect(row).toMatch(/border-radius:\s*var\(--radius-xl\);/);
    expect(row).toMatch(/font:\s*500 1rem\/1\.5rem /);
    expect(rule(phoneMenu, '.p-list')).toMatch(/padding:\s*0\.5rem 0\.75rem;/);
    expect(rule(phoneMenu, '.p-sep')).toMatch(/margin:\s*0\.5rem 1\.25rem;/);
    const outline = rule(phoneMenu, '.p-outline');
    expect(outline).toMatch(/min-height:\s*2\.75rem;/);
    expect(outline).toMatch(/padding:\s*0 1rem;/);
    expect(phoneMenu.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/@media \([^)]*\)/g, '')).not.toMatch(/\b(?!1px)\d+px\b/);
  });

  it('gives each nav.phone row the board\'s Tabler icon; «Buscar empleo» the briefcase (IconBriefcase)', () => {
    const icons = phoneMenu.slice(phoneMenu.indexOf('const ICONS = {'), phoneMenu.indexOf('} as const;'));
    expect(icons.match(/^\s{2}(\w+):/gm)?.map((k) => k.trim().slice(0, -1))).toEqual(['board', 'jobs', 'talent', 'employers']);
    expect(icons).toMatch(/jobs:\s*'<path d="M3 9a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -9"\/><path d="M8 7v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2"\/><path d="M12 12l0 \.01"\/><path d="M3 13a20 20 0 0 0 18 0"\/>'/);
  });

  it('is never shown from 768 px', () => {
    expect(phoneMenu).toMatch(/@media \(min-width: 768px\) \{\s*\.p-menu \{\s*display:\s*none !important;/);
  });

  it('wires the behaviour script', () => {
    expect(phoneMenu).toMatch(/import \{ initPhoneMenu \} from '\.\.\/scripts\/phone-menu';/);
  });
});
