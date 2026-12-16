/**
 * Theme: dark by default (today's landing), light on request; the choice persists in localStorage. The server HTML
 * ships `data-theme="dark"`; THEME_BOOT_SCRIPT runs inline in <head> before first paint, so a stored light theme
 * never flashes dark.
 */

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pf-theme';
export const DEFAULT_THEME: Theme = 'dark';

/** Browser UI colour (`<meta name="theme-color">`) per theme: the page background of tokens.css. */
export const THEME_COLORS: Record<Theme, string> = { dark: '#0c0912', light: '#f7f5fb' };

/**
 * Inline, dependency-free twin of `readStoredTheme` + apply; keep both in sync (tested). Also sets the theme-color
 * meta, which must come before this script in <head>.
 */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)})==="light"?"light":"dark",c=${JSON.stringify(THEME_COLORS)},m=document.querySelector('meta[name="theme-color"]');document.documentElement.dataset.theme=t;if(m)m.setAttribute("content",c[t])}catch(e){}`;

function setThemeColor(doc: Document, theme: Theme) {
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}

export function readStoredTheme(storage: Pick<Storage, 'getItem'>): Theme {
  try {
    return storage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function currentTheme(doc: Document): Theme {
  return doc.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function label(doc: Document, theme: Theme) {
  const text = theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  for (const button of doc.querySelectorAll<HTMLElement>('[data-theme-toggle]')) {
    button.setAttribute('aria-label', text);
    button.title = text;
  }
}

export function initThemeToggle(doc: Document = document, storage: Pick<Storage, 'setItem'> = localStorage) {
  label(doc, currentTheme(doc));

  const onClick = (event: Event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-theme-toggle]') : null;
    if (!target) return;
    const next: Theme = currentTheme(doc) === 'dark' ? 'light' : 'dark';
    doc.documentElement.dataset.theme = next;
    setThemeColor(doc, next);
    try {
      storage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage blocked (private mode, policy): the switch still applies to this page view.
    }
    label(doc, next);
  };

  doc.addEventListener('click', onClick);
  return () => doc.removeEventListener('click', onClick);
}
