// @vitest-environment happy-dom
/**
 * Phone menu behaviour (odd/tasks/public-board-chrome.md S11, L27): the board's full-screen modal menu
 * (frontend/src/components/public-board/board-phone-menu.tsx + board-header.tsx) mirrored on the site.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initPhoneMenu, PHONE_QUERY } from './phone-menu';

let cleanup: () => void;
let media: FakeMedia;

class FakeMedia {
  matches = true;
  private listeners = new Set<(event: { matches: boolean }) => void>();
  addEventListener(_: 'change', listener: (event: { matches: boolean }) => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_: 'change', listener: (event: { matches: boolean }) => void) {
    this.listeners.delete(listener);
  }
  set(matches: boolean) {
    this.matches = matches;
    for (const listener of this.listeners) listener({ matches });
  }
  get count() {
    return this.listeners.size;
  }
}

function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

function key(target: Element, name: string, shiftKey = false) {
  const event = new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

const open = () => $('#menu').click();
const dialog = () => $('#phone-menu');

beforeEach(() => {
  document.documentElement.style.overflow = '';
  document.body.style.overflow = 'clip';
  document.body.innerHTML = `
    <a id="before" href="#b">Antes</a>
    <button id="menu" type="button" data-phone-menu-open aria-expanded="false" aria-controls="phone-menu" aria-label="Menú">Menú</button>
    <div id="phone-menu" role="dialog" aria-modal="true" aria-label="Menú" hidden>
      <a id="logo" href="/">PeopleFlow</a>
      <button id="close" type="button" data-phone-menu-close aria-label="Cerrar menú">Cerrar</button>
      <a id="talento" href="/talento">Deja tu CV</a>
      <button id="disabled" type="button" disabled>Nada</button>
      <button id="theme" type="button" data-theme-toggle>Tema</button>
    </div>
    <a id="after" href="#a">Después</a>`;
  media = new FakeMedia();
  cleanup = initPhoneMenu(document, media);
});

afterEach(() => cleanup());

describe('initPhoneMenu', () => {
  it('uses the board\'s phone range (below 768 px)', () => {
    expect(PHONE_QUERY).toBe('(max-width: 767.98px)');
  });

  it('opens the dialog from «Menú»: expanded, visible, «Cerrar» focused first', () => {
    open();
    expect($('#menu').getAttribute('aria-expanded')).toBe('true');
    expect(dialog().hidden).toBe(false);
    expect(document.activeElement).toBe($('#close'));
  });

  it('locks the page scroll on html and body and restores the previous values on close', () => {
    open();
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.body.style.overflow).toBe('hidden');
    $('#close').click();
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.body.style.overflow).toBe('clip');
  });

  it('«Cerrar» closes and returns focus to «Menú»', () => {
    open();
    $('#close').click();
    expect(dialog().hidden).toBe(true);
    expect($('#menu').getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe($('#menu'));
  });

  it('Escape closes and returns focus to «Menú»', () => {
    open();
    $('#talento').focus();
    const event = key($('#talento'), 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(dialog().hidden).toBe(true);
    expect(document.activeElement).toBe($('#menu'));
    expect(document.body.style.overflow).toBe('clip');
  });

  it('keeps Tab inside: the last control wraps to the first, Shift+Tab from the first to the last (disabled skipped)', () => {
    open();
    $('#theme').focus();
    expect(key($('#theme'), 'Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe($('#logo'));
    expect(key($('#logo'), 'Tab', true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe($('#theme'));
  });

  it('lets Tab move normally between inner controls', () => {
    open();
    $('#close').focus();
    expect(key($('#close'), 'Tab').defaultPrevented).toBe(false);
  });

  it('a second «Menú» click (or a second init) never stacks locks', () => {
    open();
    open();
    $('#close').click();
    expect(document.body.style.overflow).toBe('clip');
  });

  it('leaving the phone range closes the menu and releases the lock (no focus move)', () => {
    open();
    media.set(false);
    expect(dialog().hidden).toBe(true);
    expect($('#menu').getAttribute('aria-expanded')).toBe('false');
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.body.style.overflow).toBe('clip');
  });

  it('following a link inside closes the menu (an in-page anchor would otherwise stay covered)', () => {
    open();
    $('#talento').click();
    expect(dialog().hidden).toBe(true);
    expect(document.body.style.overflow).toBe('clip');
  });

  it('the theme button does not close the menu', () => {
    open();
    $('#theme').click();
    expect(dialog().hidden).toBe(false);
  });

  it('Escape with the menu closed does nothing', () => {
    $('#before').focus();
    expect(key($('#before'), 'Escape').defaultPrevented).toBe(false);
    expect(document.activeElement).toBe($('#before'));
  });

  it('cleanup removes the listeners and releases an open lock', () => {
    open();
    cleanup();
    expect(document.body.style.overflow).toBe('clip');
    expect(media.count).toBe(0);
    $('#menu').click();
    expect(dialog().hidden).toBe(true);
    cleanup = () => {};
  });
});
