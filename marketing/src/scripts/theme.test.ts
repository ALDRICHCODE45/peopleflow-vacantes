// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { THEME_BOOT_SCRIPT, THEME_COLORS, THEME_STORAGE_KEY, initThemeToggle, readStoredTheme } from './theme';

const themeColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
const withThemeColorMeta = () => {
  document.head.innerHTML = `<meta name="theme-color" content="${THEME_COLORS.dark}">`;
};

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

const throwingStorage = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('blocked');
  },
} as unknown as Storage;

describe('readStoredTheme', () => {
  it('defaults to dark', () => {
    expect(readStoredTheme(memoryStorage())).toBe('dark');
  });
  it('returns a stored light theme', () => {
    expect(readStoredTheme(memoryStorage({ [THEME_STORAGE_KEY]: 'light' }))).toBe('light');
  });
  it('ignores unknown values and blocked storage', () => {
    expect(readStoredTheme(memoryStorage({ [THEME_STORAGE_KEY]: 'sepia' }))).toBe('dark');
    expect(readStoredTheme(throwingStorage)).toBe('dark');
  });
});

describe('THEME_BOOT_SCRIPT', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('applies the stored theme before paint', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('keeps dark when nothing is stored', () => {
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('sets the browser theme-color to the page background of the stored theme', () => {
    withThemeColorMeta();
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    new Function(THEME_BOOT_SCRIPT)();
    expect(themeColor()).toBe(THEME_COLORS.light);
    localStorage.clear();
    new Function(THEME_BOOT_SCRIPT)();
    expect(themeColor()).toBe(THEME_COLORS.dark);
  });

  it('uses the token page backgrounds (tokens.css --background)', () => {
    expect(THEME_COLORS).toEqual({ dark: '#0c0912', light: '#f7f5fb' });
  });
});

describe('initThemeToggle', () => {
  let storage: Storage;
  let cleanup: () => void;

  beforeEach(() => {
    document.documentElement.dataset.theme = 'dark';
    document.body.innerHTML = `
      <button type="button" data-theme-toggle id="a"></button>
      <button type="button" data-theme-toggle id="b"></button>`;
    storage = memoryStorage();
    cleanup = initThemeToggle(document, storage);
  });

  afterEach(() => cleanup());

  it('labels every toggle with the action it performs', () => {
    for (const id of ['a', 'b']) {
      expect(document.getElementById(id)?.getAttribute('aria-label')).toBe('Cambiar a modo claro');
    }
  });

  it('flips the theme, persists it and relabels every toggle', () => {
    document.getElementById('a')?.click();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.getElementById('b')?.getAttribute('aria-label')).toBe('Cambiar a modo oscuro');

    document.getElementById('b')?.click();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('keeps the browser theme-color in step with the toggle', () => {
    withThemeColorMeta();
    document.getElementById('a')?.click();
    expect(themeColor()).toBe(THEME_COLORS.light);
    document.getElementById('a')?.click();
    expect(themeColor()).toBe(THEME_COLORS.dark);
  });

  it('still switches when storage is blocked', () => {
    cleanup();
    cleanup = initThemeToggle(document, throwingStorage);
    document.getElementById('a')?.click();
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
