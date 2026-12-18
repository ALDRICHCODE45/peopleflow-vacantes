/**
 * Theme, with the same contract as the app's control (frontend/src/components/theme/theme-toggle.tsx +
 * theme-preferences.ts; odd/tasks/public-board-chrome.md S9):
 * - Modes: `system` (default: follows the OS, live) until the first click, which picks the opposite of what is on
 *   screen; then clicks alternate light ↔ dark (never back to system).
 * - The explicit choice persists in localStorage under `pf-theme` (`light` | `dark`); no entry means system. Same key
 *   and values as the app (separate origins, so storage is not shared: the behaviour is what matches).
 * - `<html>` carries the resolved theme in `data-theme` (the site's CSS keys on it) and the mode in `data-theme-mode`
 *   (the toggle's CSS shows Monitor / Sun / Moon from it). THEME_BOOT_SCRIPT sets both inline in <head> before first
 *   paint; the server HTML ships `data-theme="dark" data-theme-mode="system"` for no-JS visitors.
 * - The change is the app's circular reveal: a 400 ms ease-in-out clip-path circle expanding from the centre of the
 *   clicked button over `::view-transition-new(root)`, scoped to a transient `html[data-pf-theme-vt="active"]` flag
 *   (styles/global.css). Reduced motion or no View Transitions API: the change applies immediately.
 */

export type ThemeMode = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pf-theme';
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** The app's reveal duration (theme-toggle.tsx REVEAL_DURATION_MS, the Magic UI default). */
export const THEME_REVEAL_MS = 400;
const REVEAL_EASING = 'ease-in-out';
const REVEAL_FLAG = 'data-pf-theme-vt';
const REVEAL_DURATION_VARIABLE = '--pf-theme-vt-duration';
const REVEAL_CLIP_VARIABLE = '--pf-theme-vt-clip-from';
/** global.css kills every CSS transition while this is on <html>, so colours snap instead of smearing. */
const SWITCHING_FLAG = 'data-theme-switching';

/** Browser UI colour (`<meta name="theme-color">`) per theme: the page background of tokens.css. */
export const THEME_COLORS: Record<Theme, string> = { dark: '#0c0912', light: '#f7f5fb' };

/**
 * Inline, dependency-free twin of `readStoredMode` + `resolveTheme` + apply; keep both in sync (tested). Also sets
 * the theme-color meta, which must come before this script in <head>.
 */
export const THEME_BOOT_SCRIPT = `try{var d=document.documentElement,s=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)}),m=s==="light"||s==="dark"?s:"system",t=m==="system"?(window.matchMedia(${JSON.stringify(
  SYSTEM_DARK_QUERY,
)}).matches?"dark":"light"):m,c=${JSON.stringify(THEME_COLORS)},e=document.querySelector('meta[name="theme-color"]');d.dataset.theme=t;d.dataset.themeMode=m;if(e)e.setAttribute("content",c[t])}catch(x){}`;

/** What initThemeToggle needs from `window` (injectable for tests). */
export type ThemeWindow = Pick<Window, 'matchMedia' | 'innerWidth' | 'innerHeight' | 'requestAnimationFrame'>;

type ViewTransitionLike = { ready?: Promise<unknown>; finished?: Promise<unknown> };
type DocumentWithViewTransition = Document & { startViewTransition?: (update: () => void) => ViewTransitionLike };

export function readStoredMode(storage: Pick<Storage, 'getItem'>): ThemeMode {
  try {
    const value = storage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    // Private mode or a denied store behaves like "no explicit choice".
    return 'system';
  }
}

export function resolveTheme(mode: ThemeMode, systemDark: boolean): Theme {
  if (mode === 'system') return systemDark ? 'dark' : 'light';
  return mode;
}

function modeOf(doc: Document): ThemeMode {
  const mode = doc.documentElement.dataset.themeMode;
  return mode === 'light' || mode === 'dark' ? mode : 'system';
}

function themeOf(doc: Document): Theme {
  return doc.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function label(doc: Document, theme: Theme) {
  // Names the action; no `title` tooltip (the app's control shows none).
  const text = theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  for (const button of doc.querySelectorAll<HTMLElement>('[data-theme-toggle]')) {
    button.setAttribute('aria-label', text);
    button.removeAttribute('title');
  }
}

/**
 * Collapsed and expanded clip paths for the reveal, as the app computes them: percentages of the viewport (px values
 * land at the wrong position on fractional display scales), radius as a percentage of hypot(w, h) / √2.
 */
function circleClipPaths(x: number, y: number, maxRadius: number, width: number, height: number): [string, string] {
  const center = `${(x / width) * 100}% ${(y / height) * 100}%`;
  const radius = (maxRadius / (Math.hypot(width, height) / Math.SQRT2)) * 100;
  return [`circle(0% at ${center})`, `circle(${radius}% at ${center})`];
}

export function initThemeToggle(
  doc: Document = document,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage,
  win: ThemeWindow = window,
) {
  const root = doc.documentElement;
  const systemDark = () => win.matchMedia(SYSTEM_DARK_QUERY).matches;
  let revealing = false;
  let animation: Animation | null = null;

  /** Persist (or clear, for system), apply to <html> with transitions suppressed for one frame, relabel. */
  const apply = (mode: ThemeMode) => {
    const theme = resolveTheme(mode, systemDark());
    root.setAttribute(SWITCHING_FLAG, '');
    // Force a style flush so the suppression is active before the theme attributes change.
    void root.offsetWidth;
    root.dataset.theme = theme;
    root.dataset.themeMode = mode;
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
    try {
      if (mode === 'system') storage.removeItem(THEME_STORAGE_KEY);
      else storage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Storage blocked (private mode, policy): the switch still applies to this page view.
    }
    label(doc, theme);
    win.requestAnimationFrame(() => root.removeAttribute(SWITCHING_FLAG));
  };

  const release = () => {
    animation?.cancel();
    animation = null;
    revealing = false;
    root.removeAttribute(REVEAL_FLAG);
    root.style.removeProperty(REVEAL_DURATION_VARIABLE);
    root.style.removeProperty(REVEAL_CLIP_VARIABLE);
  };

  const onClick = (event: Event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-theme-toggle]') : null;
    if (!button) return;
    // A reveal in flight swallows the activation, as in the app (no stacked changes).
    if (revealing) return;

    const current = modeOf(doc);
    const shown = current === 'system' ? resolveTheme('system', systemDark()) : current;
    const next: Theme = shown === 'dark' ? 'light' : 'dark';

    const vtDoc = doc as DocumentWithViewTransition;
    const width = win.innerWidth;
    const height = win.innerHeight;
    if (
      win.matchMedia(REDUCED_MOTION_QUERY).matches ||
      typeof vtDoc.startViewTransition !== 'function' ||
      width <= 0 ||
      height <= 0
    ) {
      apply(next);
      return;
    }

    const { left, top, width: w, height: h } = button.getBoundingClientRect();
    const x = left + w / 2;
    const y = top + h / 2;
    const maxRadius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const clipPaths = circleClipPaths(x, y, maxRadius, width, height);

    // Scope first: the CSS reads the duration and the collapsed clip, so the first frame is already clipped.
    revealing = true;
    root.setAttribute(REVEAL_FLAG, 'active');
    root.style.setProperty(REVEAL_DURATION_VARIABLE, `${THEME_REVEAL_MS}ms`);
    root.style.setProperty(REVEAL_CLIP_VARIABLE, clipPaths[0]);

    let transition: ViewTransitionLike;
    try {
      // The theme lands synchronously inside the callback so the browser snapshots it as the new state.
      transition = vtDoc.startViewTransition(() => apply(next));
    } catch {
      release();
      apply(next);
      return;
    }

    if (transition.finished && typeof transition.finished.finally === 'function') {
      transition.finished.finally(release).catch(() => {});
    } else {
      release();
    }

    transition.ready
      ?.then(() => {
        if (!revealing) return;
        animation = root.animate(
          { clipPath: clipPaths },
          {
            duration: THEME_REVEAL_MS,
            easing: REVEAL_EASING,
            fill: 'forwards',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => release());
  };

  // Live OS following while in system mode (no animation, as in the app).
  const media = win.matchMedia(SYSTEM_DARK_QUERY);
  const onSystemChange = () => {
    if (modeOf(doc) === 'system') apply('system');
  };

  label(doc, themeOf(doc));
  doc.addEventListener('click', onClick);
  media.addEventListener('change', onSystemChange);
  return () => {
    doc.removeEventListener('click', onClick);
    media.removeEventListener('change', onSystemChange);
    release();
  };
}
