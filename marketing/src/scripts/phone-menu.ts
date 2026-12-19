/**
 * Full-screen phone menu (odd/tasks/public-board-chrome.md S11, L27 «Barra en sitio: Sí, en los dos»): the board's
 * behaviour (frontend/src/components/public-board/board-phone-menu.tsx + board-header.tsx) on the site. Below 768 px,
 * `button[data-phone-menu-open]` shows its `aria-controls` dialog: «Cerrar» gets focus first, the page behind does not
 * scroll (overflow hidden on html and body, the previous inline values restored on close), Tab stays inside, Escape or
 * «Cerrar» close and return focus to «Menú». Following a link inside closes it; leaving the phone range closes it
 * without moving focus. The S6 panel (768–1279 px) keeps scripts/disclosure.ts.
 */

/** The board's phone range (frontend/src/components/public-board/phone-viewport.ts). */
export const PHONE_QUERY = '(max-width: 767.98px)';

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])";

interface MediaLike {
  matches: boolean;
  addEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void;
  removeEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void;
}

export function initPhoneMenu(root: Document = document, media: MediaLike = window.matchMedia(PHONE_QUERY)): () => void {
  const button = root.querySelector<HTMLButtonElement>('button[data-phone-menu-open]');
  const id = button?.getAttribute('aria-controls');
  const dialog = id ? root.getElementById(id) : null;
  if (!button || !dialog) return () => {};
  const html = root.documentElement;
  const body = root.body;
  let before: [string, string] | null = null;

  const isOpen = () => before !== null;

  const open = () => {
    if (isOpen()) return;
    before = [html.style.overflow, body.style.overflow];
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    dialog.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    dialog.querySelector<HTMLElement>('[data-phone-menu-close]')?.focus();
  };

  const close = (returnFocus: boolean) => {
    if (!before) return;
    html.style.overflow = before[0];
    body.style.overflow = before[1];
    before = null;
    dialog.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus) button.focus();
  };

  const onOpen = () => open();

  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !isOpen()) return;
    if (target.closest('[data-phone-menu-close]')) close(true);
    else if (target.closest('a[href]')) close(false);
  };

  const onKeydown = (event: KeyboardEvent) => {
    if (!isOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key !== 'Tab') return;
    const nodes = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (!first || !last) return;
    const active = root.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onMedia = (event: { matches: boolean }) => {
    if (!event.matches) close(false);
  };

  button.addEventListener('click', onOpen);
  dialog.addEventListener('click', onClick);
  dialog.addEventListener('keydown', onKeydown);
  media.addEventListener('change', onMedia);

  return () => {
    close(false);
    button.removeEventListener('click', onOpen);
    dialog.removeEventListener('click', onClick);
    dialog.removeEventListener('keydown', onKeydown);
    media.removeEventListener('change', onMedia);
  };
}
