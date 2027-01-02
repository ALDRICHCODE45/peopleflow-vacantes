import { flushSync } from "react-dom";
import { byPointer, still } from "./motion";

interface Turning { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void>; skipTransition?: () => void }
type WithTransition = Document & { startViewTransition?: (update: () => void) => Turning };
/** What changes as soon as the browser has taken its picture of how it was: a frame, more or less. */
let waiting: (() => void)[] | null = null;
let turning: Turning | null = null;

/**
 * Changes what is on the screen so that one view turns into the next without a cut. It changes at once where the browser cannot, with
 * the keyboard, with less motion, or while another one is still turning, that is cut short. Two quick changes keep their order: the
 * last one wins. `strip` stays out of it.
 */
export function crossfade(update: () => void, event?: Event, strip?: HTMLElement | null): void {
  const page = document as WithTransition, root = document.documentElement;
  if (waiting) { waiting.push(update); return; }
  if (turning) { turning.skipTransition?.(); update(); return; }
  if (!page.startViewTransition || still() || !byPointer(event)) { update(); return; }
  root.dataset.pfCrossfade = "";
  if (strip) strip.dataset.pfStill = "";
  const change = () => { const all = waiting ?? []; waiting = null; for (const one of all) one(); };
  const done = () => { turning = null; delete root.dataset.pfCrossfade; if (strip) delete strip.dataset.pfStill; if (waiting) change(); };
  waiting = [update];
  try {
    turning = page.startViewTransition(() => flushSync(change));
    for (const step of [turning.ready, turning.updateCallbackDone]) step?.catch(() => {});
    turning.finished.then(done, done);
  } catch { done(); }
}
