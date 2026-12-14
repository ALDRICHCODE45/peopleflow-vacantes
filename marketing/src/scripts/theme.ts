/**
 * Theme: dark by default (today's landing), light on request; the choice persists in localStorage. The server HTML
 * ships `data-theme="dark"`; THEME_BOOT_SCRIPT runs inline in <head> before first paint, so a stored light theme
 * never flashes dark.
 */

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pf-theme';
export const DEFAULT_THEME: Theme = 'dark';

/** Inline, dependency-free twin of `readStoredTheme` + apply; keep both in sync (tested). */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){}`;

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
