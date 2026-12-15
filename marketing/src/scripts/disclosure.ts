/**
 * Vanilla disclosure buttons (WAI-ARIA disclosure pattern, not a menu): a `button[data-disclosure]` with
 * `aria-controls` shows or hides its panel. One open at a time; Escape closes and returns focus to the button; a
 * click outside closes; following a link inside the panel closes it; keyboard focus moving to an element outside the
 * button and its panel (Tab past the last option) closes it without moving focus.
 */

interface Disclosure {
  button: HTMLButtonElement;
  panel: HTMLElement;
}

export function initDisclosures(root: Document = document): () => void {
  const items: Disclosure[] = [];
  for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-disclosure]')) {
    const id = button.getAttribute('aria-controls');
    const panel = id ? root.getElementById(id) : null;
    if (panel) items.push({ button, panel });
  }

  const isOpen = (item: Disclosure) => item.button.getAttribute('aria-expanded') === 'true';
  const set = (item: Disclosure, open: boolean) => {
    item.button.setAttribute('aria-expanded', String(open));
    item.panel.hidden = !open;
  };

  const onButton = (item: Disclosure) => () => {
    const open = !isOpen(item);
    for (const other of items) if (other !== item && isOpen(other)) set(other, false);
    set(item, open);
  };
  const handlers = items.map((item) => [item, onButton(item)] as const);
  for (const [item, handler] of handlers) item.button.addEventListener('click', handler);

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    const open = items.find(isOpen);
    if (!open) return;
    set(open, false);
    open.button.focus();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Node ? event.target : null;
    for (const item of items) {
      if (!isOpen(item) || !target) continue;
      if (item.button.contains(target)) continue;
      if (item.panel.contains(target)) {
        if (target instanceof Element && target.closest('a[href]')) set(item, false);
        continue;
      }
      set(item, false);
    }
  };

  // Focus going to nowhere (relatedTarget null: tab switch, click on a non-focusable spot) is left to the click rule.
  const onFocusOut = (event: FocusEvent) => {
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (!next) return;
    for (const item of items) {
      if (!isOpen(item) || item.button.contains(next) || item.panel.contains(next)) continue;
      set(item, false);
    }
  };

  root.addEventListener('keydown', onKeydown);
  root.addEventListener('click', onClick);
  root.addEventListener('focusout', onFocusOut);

  return () => {
    for (const [item, handler] of handlers) item.button.removeEventListener('click', handler);
    root.removeEventListener('keydown', onKeydown);
    root.removeEventListener('click', onClick);
    root.removeEventListener('focusout', onFocusOut);
  };
}
