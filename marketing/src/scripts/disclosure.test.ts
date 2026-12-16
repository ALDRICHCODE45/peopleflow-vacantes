// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initDisclosures } from './disclosure';

let cleanup: () => void;

function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

function key(name: string) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
}

beforeEach(() => {
  document.body.innerHTML = `
    <button id="jobs" type="button" data-disclosure aria-expanded="false" aria-controls="jobs-panel">Busca empleo</button>
    <div id="jobs-panel" hidden><a id="opt" href="/candidatos">Buscar empleo</a></div>
    <button id="signin" type="button" data-disclosure aria-expanded="false" aria-controls="signin-panel">Ingresar</button>
    <div id="signin-panel" hidden><a id="cand" href="#c">Candidato</a></div>
    <p id="outside">fuera</p>
    <a id="next" href="#n">Siguiente</a>`;
  cleanup = initDisclosures(document);
});

afterEach(() => cleanup());

describe('initDisclosures', () => {
  it('toggles aria-expanded and the panel on click', () => {
    $('#jobs').click();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('true');
    expect($('#jobs-panel').hidden).toBe(false);
    $('#jobs').click();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('false');
    expect($('#jobs-panel').hidden).toBe(true);
  });

  it('keeps a single disclosure open at a time', () => {
    $('#jobs').click();
    $('#signin').click();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('false');
    expect($('#jobs-panel').hidden).toBe(true);
    expect($('#signin').getAttribute('aria-expanded')).toBe('true');
  });

  it('closes on Escape and returns focus to its button', () => {
    $('#jobs').click();
    $('#opt').focus();
    key('Escape');
    expect($('#jobs').getAttribute('aria-expanded')).toBe('false');
    expect($('#jobs-panel').hidden).toBe(true);
    expect(document.activeElement).toBe($('#jobs'));
  });

  it('ignores Escape when nothing is open', () => {
    $('#outside').setAttribute('tabindex', '-1');
    $('#outside').focus();
    key('Escape');
    expect(document.activeElement).toBe($('#outside'));
  });

  it('closes on a click outside without moving focus', () => {
    $('#signin').click();
    $('#outside').click();
    expect($('#signin').getAttribute('aria-expanded')).toBe('false');
    expect($('#signin-panel').hidden).toBe(true);
  });

  it('stays open on a click inside its panel that is not a link', () => {
    $('#jobs').click();
    $('#jobs-panel').click();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('true');
  });

  it('closes after following a link in the panel', () => {
    $('#signin').click();
    $('#cand').click();
    expect($('#signin').getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when keyboard focus leaves the button and its panel (Tab past the last option)', () => {
    $('#signin').click();
    $('#cand').focus();
    $('#next').focus();
    expect($('#signin').getAttribute('aria-expanded')).toBe('false');
    expect($('#signin-panel').hidden).toBe(true);
    expect(document.activeElement).toBe($('#next'));
  });

  it('closes when focus moves from its button to something else outside the panel', () => {
    $('#jobs').click();
    $('#jobs').focus();
    $('#next').focus();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('false');
  });

  it('stays open while focus moves between its button and its panel', () => {
    $('#jobs').click();
    $('#jobs').focus();
    $('#opt').focus();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('true');
    $('#jobs').focus();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('true');
  });

  it('stays open when focus leaves to nowhere (tab switch, click on a non-focusable spot is handled by click)', () => {
    $('#jobs').click();
    $('#opt').focus();
    $('#opt').blur();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('true');
  });

  it('stops listening after cleanup', () => {
    cleanup();
    $('#jobs').click();
    expect($('#jobs').getAttribute('aria-expanded')).toBe('false');
    cleanup = () => {};
  });
});
