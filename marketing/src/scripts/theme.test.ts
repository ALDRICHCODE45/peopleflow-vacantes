// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_BOOT_SCRIPT,
  THEME_COLORS,
  THEME_REVEAL_MS,
  THEME_STORAGE_KEY,
  initThemeToggle,
  readStoredMode,
  resolveTheme,
  type ThemeWindow,
} from './theme';

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const root = () => document.documentElement;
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
  removeItem() {
    throw new Error('blocked');
  },
} as unknown as Storage;

type Listener = () => void;

/**
 * Window double: OS colour scheme and reduced motion answer independently and can change live; animation frames run
 * on demand so the transition-suppression window is observable.
 */
function fakeWindow(options: { dark?: boolean; reducedMotion?: boolean; width?: number; height?: number } = {}) {
  const state = { dark: options.dark ?? true, reducedMotion: options.reducedMotion ?? false };
  const listeners = new Map<string, Set<Listener>>();
  const frames: Array<() => void> = [];
  const win = {
    innerWidth: options.width ?? 1000,
    innerHeight: options.height ?? 400,
    matchMedia: vi.fn((query: string) => ({
      get matches() {
        return query === REDUCED_MOTION_QUERY ? state.reducedMotion : state.dark;
      },
      addEventListener: (_type: string, listener: Listener) => {
        if (!listeners.has(query)) listeners.set(query, new Set());
        listeners.get(query)?.add(listener);
      },
      removeEventListener: (_type: string, listener: Listener) => listeners.get(query)?.delete(listener),
    })),
    requestAnimationFrame: (callback: () => void) => {
      frames.push(callback);
      return frames.length;
    },
  };
  return {
    win: win as unknown as ThemeWindow,
    setSystemDark(next: boolean) {
      state.dark = next;
      for (const listener of listeners.get(SYSTEM_DARK_QUERY) ?? []) listener();
    },
    setReducedMotion(next: boolean) {
      state.reducedMotion = next;
    },
    runFrames() {
      for (const frame of frames.splice(0)) frame();
    },
    listenerCount: () => listeners.get(SYSTEM_DARK_QUERY)?.size ?? 0,
  };
}

function deferred() {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** View Transitions double: the test plays the browser (runs the update callback, settles `ready` / `finished`). */
function stubViewTransition() {
  const ready = deferred();
  const finished = deferred();
  const callbacks: Array<() => void> = [];
  const startViewTransition = vi.fn((callback: () => void) => {
    callbacks.push(callback);
    return { ready: ready.promise, finished: finished.promise, updateCallbackDone: Promise.resolve() };
  });
  Reflect.set(document, 'startViewTransition', startViewTransition);
  const animation = { cancel: vi.fn() };
  const animate = vi.fn(() => animation);
  Reflect.set(root(), 'animate', animate);
  return {
    startViewTransition,
    animate,
    animation,
    runCallback() {
      const callback = callbacks.shift();
      if (!callback) throw new Error('startViewTransition was never called');
      callback();
    },
    resolveReady: () => ready.resolve(),
    rejectReady: () => ready.reject(new Error('ready rejected')),
    resolveFinished: () => finished.resolve(),
    rejectFinished: () => finished.reject(new Error('finished rejected')),
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function stubRect(element: Element, rect: { left: number; top: number; width: number; height: number }) {
  element.getBoundingClientRect = () =>
    ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
}

function resetRoot() {
  for (const name of ['data-theme', 'data-theme-mode', 'data-pf-theme-vt', 'data-theme-switching', 'style']) {
    root().removeAttribute(name);
  }
  Reflect.deleteProperty(document, 'startViewTransition');
  Reflect.deleteProperty(root(), 'animate');
}

describe('readStoredMode / resolveTheme', () => {
  it('follows the system when nothing is stored (same contract as the app)', () => {
    expect(readStoredMode(memoryStorage())).toBe('system');
  });
  it('returns an explicit light or dark choice', () => {
    expect(readStoredMode(memoryStorage({ [THEME_STORAGE_KEY]: 'light' }))).toBe('light');
    expect(readStoredMode(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }))).toBe('dark');
  });
  it('treats unknown values and blocked storage as system', () => {
    expect(readStoredMode(memoryStorage({ [THEME_STORAGE_KEY]: 'sepia' }))).toBe('system');
    expect(readStoredMode(throwingStorage)).toBe('system');
  });
  it('resolves system from the OS preference and keeps explicit choices', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});

describe('THEME_BOOT_SCRIPT', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    resetRoot();
  });

  const boot = (systemDark: boolean) => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: query === SYSTEM_DARK_QUERY ? systemDark : false })),
    );
    new Function(THEME_BOOT_SCRIPT)();
  };

  it('applies a stored choice before paint, whatever the OS says', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    boot(true);
    expect(root().dataset.theme).toBe('light');
    expect(root().dataset.themeMode).toBe('light');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    boot(false);
    expect(root().dataset.theme).toBe('dark');
    expect(root().dataset.themeMode).toBe('dark');
  });

  it('follows the OS preference when nothing is stored', () => {
    boot(false);
    expect(root().dataset.theme).toBe('light');
    expect(root().dataset.themeMode).toBe('system');
    boot(true);
    expect(root().dataset.theme).toBe('dark');
    expect(root().dataset.themeMode).toBe('system');
  });

  it('sets the browser theme-color to the page background of the resolved theme', () => {
    withThemeColorMeta();
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    boot(true);
    expect(themeColor()).toBe(THEME_COLORS.light);
    localStorage.clear();
    boot(true);
    expect(themeColor()).toBe(THEME_COLORS.dark);
    boot(false);
    expect(themeColor()).toBe(THEME_COLORS.light);
  });

  it('uses the token page backgrounds (tokens.css --background)', () => {
    expect(THEME_COLORS).toEqual({ dark: '#0c0912', light: '#f7f5fb' });
  });
});

describe('initThemeToggle', () => {
  let storage: Storage;
  let cleanup: () => void = () => {};

  const start = (options: Parameters<typeof fakeWindow>[0] & { stored?: 'light' | 'dark' } = {}) => {
    const fake = fakeWindow(options);
    storage = memoryStorage(options.stored ? { [THEME_STORAGE_KEY]: options.stored } : {});
    const mode = options.stored ?? 'system';
    root().dataset.themeMode = mode;
    root().dataset.theme = resolveTheme(mode, options.dark ?? true);
    cleanup = initThemeToggle(document, storage, fake.win);
    return fake;
  };
  const click = (id = 'a') => document.getElementById(id)?.click();

  beforeEach(() => {
    document.body.innerHTML = `
      <button type="button" data-theme-toggle id="a"></button>
      <button type="button" data-theme-toggle id="b"></button>`;
  });

  afterEach(() => {
    cleanup();
    resetRoot();
  });

  describe('states (system default, then binary light/dark, as in the app)', () => {
    it('leaves system for the opposite of the OS theme: OS dark → light', () => {
      start({ dark: true });
      click();
      expect(root().dataset.theme).toBe('light');
      expect(root().dataset.themeMode).toBe('light');
      expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    });

    it('leaves system for the opposite of the OS theme: OS light → dark', () => {
      start({ dark: false });
      click();
      expect(root().dataset.theme).toBe('dark');
      expect(root().dataset.themeMode).toBe('dark');
      expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    });

    it('then alternates light ↔ dark and never returns to system', () => {
      start({ stored: 'light' });
      click();
      expect(root().dataset.themeMode).toBe('dark');
      click('b');
      expect(root().dataset.themeMode).toBe('light');
      expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    });

    it('follows live OS changes only while in system mode', () => {
      const fake = start({ dark: true });
      fake.setSystemDark(false);
      expect(root().dataset.theme).toBe('light');
      expect(root().dataset.themeMode).toBe('system');
      click();
      expect(root().dataset.theme).toBe('dark');
      fake.setSystemDark(true);
      fake.setSystemDark(false);
      expect(root().dataset.theme).toBe('dark');
    });

    it('stops following the OS after cleanup', () => {
      const fake = start({ dark: true });
      expect(fake.listenerCount()).toBe(1);
      cleanup();
      expect(fake.listenerCount()).toBe(0);
    });
  });

  describe('labels, theme-color and storage', () => {
    it('labels every toggle with the action it performs, without a tooltip (the app shows none)', () => {
      start({ dark: true });
      for (const id of ['a', 'b']) {
        expect(document.getElementById(id)?.getAttribute('aria-label')).toBe('Cambiar a modo claro');
        expect(document.getElementById(id)?.hasAttribute('title')).toBe(false);
      }
      click();
      expect(document.getElementById('b')?.getAttribute('aria-label')).toBe('Cambiar a modo oscuro');
    });

    it('keeps the browser theme-color in step', () => {
      withThemeColorMeta();
      start({ dark: true });
      click();
      expect(themeColor()).toBe(THEME_COLORS.light);
      click();
      expect(themeColor()).toBe(THEME_COLORS.dark);
    });

    it('still switches when storage is blocked', () => {
      const fake = fakeWindow({ dark: true });
      root().dataset.themeMode = 'system';
      root().dataset.theme = 'dark';
      cleanup = initThemeToggle(document, throwingStorage, fake.win);
      click();
      expect(root().dataset.theme).toBe('light');
    });

    it('suppresses CSS transitions while the theme flips, until the next frame', () => {
      const fake = start({ dark: true, reducedMotion: true });
      click();
      expect(root().hasAttribute('data-theme-switching')).toBe(true);
      fake.runFrames();
      expect(root().hasAttribute('data-theme-switching')).toBe(false);
    });
  });

  describe('change animation (View Transitions circular reveal from the button, as in the app)', () => {
    it('applies immediately, without a view transition, under reduced motion', () => {
      const vt = stubViewTransition();
      start({ dark: true, reducedMotion: true });
      click();
      expect(vt.startViewTransition).not.toHaveBeenCalled();
      expect(root().dataset.theme).toBe('light');
      expect(root().hasAttribute('data-pf-theme-vt')).toBe(false);
    });

    it('applies immediately when the browser has no View Transitions API', () => {
      start({ dark: true });
      click();
      expect(root().dataset.theme).toBe('light');
      expect(root().hasAttribute('data-pf-theme-vt')).toBe(false);
    });

    it('changes the theme inside the transition callback, scoped by a transient root flag', () => {
      const vt = stubViewTransition();
      start({ dark: true });
      click();
      expect(vt.startViewTransition).toHaveBeenCalledTimes(1);
      expect(root().dataset.theme).toBe('dark');
      expect(root().dataset.pfThemeVt).toBe('active');
      expect(root().style.getPropertyValue('--pf-theme-vt-duration')).toBe(`${THEME_REVEAL_MS}ms`);
      vt.runCallback();
      expect(root().dataset.theme).toBe('light');
      expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    });

    it('expands a 400 ms ease-in-out circle from the centre of the clicked button', async () => {
      const vt = stubViewTransition();
      start({ dark: true, width: 1000, height: 400 });
      stubRect(document.getElementById('a') as Element, { left: 300, top: 100, width: 40, height: 40 });
      click();
      expect(root().style.getPropertyValue('--pf-theme-vt-clip-from')).toBe('circle(0% at 32% 30%)');
      vt.runCallback();
      vt.resolveReady();
      await flush();
      expect(vt.animate).toHaveBeenCalledTimes(1);
      const [keyframes, timing] = vt.animate.mock.calls[0] as unknown as [{ clipPath: string[] }, KeyframeAnimationOptions];
      expect(THEME_REVEAL_MS).toBe(400);
      expect(timing).toEqual({
        duration: 400,
        easing: 'ease-in-out',
        fill: 'forwards',
        pseudoElement: '::view-transition-new(root)',
      });
      // Farthest corner from (320, 120) is (1000, 400): hypot(680, 280) over hypot(1000, 400) / √2.
      const radius = (Math.hypot(680, 280) / (Math.hypot(1000, 400) / Math.SQRT2)) * 100;
      expect(keyframes.clipPath).toEqual(['circle(0% at 32% 30%)', `circle(${radius}% at 32% 30%)`]);
    });

    it('removes the transient root state when the transition finishes', async () => {
      const vt = stubViewTransition();
      start({ dark: true });
      click();
      vt.runCallback();
      vt.resolveReady();
      vt.resolveFinished();
      await flush();
      expect(root().hasAttribute('data-pf-theme-vt')).toBe(false);
      expect(root().style.getPropertyValue('--pf-theme-vt-duration')).toBe('');
      expect(root().style.getPropertyValue('--pf-theme-vt-clip-from')).toBe('');
    });

    it('ignores clicks while a reveal is in flight', async () => {
      const vt = stubViewTransition();
      start({ dark: true });
      click();
      click('b');
      expect(vt.startViewTransition).toHaveBeenCalledTimes(1);
      vt.runCallback();
      vt.resolveReady();
      vt.resolveFinished();
      await flush();
      click();
      expect(vt.startViewTransition).toHaveBeenCalledTimes(2);
    });

    it('contains rejected ready/finished promises and still cleans up', async () => {
      const vt = stubViewTransition();
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => unhandled.push(reason);
      process.on('unhandledRejection', onUnhandled);
      try {
        start({ dark: true });
        click();
        vt.runCallback();
        vt.rejectReady();
        vt.rejectFinished();
        await flush();
        await flush();
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
      expect(unhandled).toEqual([]);
      expect(vt.animate).not.toHaveBeenCalled();
      expect(root().hasAttribute('data-pf-theme-vt')).toBe(false);
    });

    it('still changes the theme if startViewTransition throws', () => {
      Reflect.set(document, 'startViewTransition', () => {
        throw new Error('boom');
      });
      start({ dark: true });
      click();
      expect(root().dataset.theme).toBe('light');
      expect(root().hasAttribute('data-pf-theme-vt')).toBe(false);
    });
  });
});

describe('ThemeToggle markup and reveal CSS (parity with frontend/src/components/theme/theme-toggle.tsx)', () => {
  const src = join(import.meta.dirname, '..');
  const toggle = readFileSync(join(src, 'components/ThemeToggle.astro'), 'utf8');
  const css = readFileSync(join(src, 'styles/global.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('renders the exact lucide Sun, Moon and Monitor SVGs the app renders (lucide-react 1.39.0)', () => {
    const sun = [
      '<circle cx="12" cy="12" r="4"></circle>',
      '<path d="M12 2v2"></path>',
      '<path d="M12 20v2"></path>',
      '<path d="m4.93 4.93 1.41 1.41"></path>',
      '<path d="m17.66 17.66 1.41 1.41"></path>',
      '<path d="M2 12h2"></path>',
      '<path d="M20 12h2"></path>',
      '<path d="m6.34 17.66-1.41 1.41"></path>',
      '<path d="m19.07 4.93-1.41 1.41"></path>',
    ];
    const moon = [
      '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"></path>',
    ];
    const monitor = [
      '<rect width="20" height="14" x="2" y="3" rx="2"></rect>',
      '<line x1="8" x2="16" y1="21" y2="21"></line>',
      '<line x1="12" x2="12" y1="17" y2="21"></line>',
    ];
    for (const part of [...sun, ...moon, ...monitor]) expect(toggle).toContain(part);
    for (const name of ['icon-sun', 'icon-moon', 'icon-system']) expect(toggle).toContain(`class="${name}"`);
    // lucide default attributes on every icon.
    expect(toggle.match(/stroke-linejoin="round"/g)).toHaveLength(3);
    expect(toggle.match(/stroke-linecap="round"/g)).toHaveLength(3);
    expect(toggle.match(/stroke-width="2"/g)).toHaveLength(3);
    // The previous hand-drawn icons are gone.
    expect(toggle).not.toContain('M21 12.8A9 9 0 1 1 11.2 3');
  });

  it('scopes every ::view-transition rule behind the transient flag', () => {
    const rules = css.match(/[^{}]*::view-transition[^{]*\{/g) ?? [];
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      for (const selector of rule.replace('{', '').split(',')) {
        expect(selector.trim()).toMatch(/^html\[data-pf-theme-vt='active'\]::view-transition-/);
      }
    }
    expect(css).toContain('animation-duration: var(--pf-theme-vt-duration)');
    expect(css).toContain('clip-path: var(--pf-theme-vt-clip-from)');
  });
});
