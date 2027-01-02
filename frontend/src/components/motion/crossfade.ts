import { flushSync } from "react-dom";
import { byPointer, still } from "./motion";

type WithTransition = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> } };
let running = false;

/**
 * Changes what is on the screen so that one view turns into the next without a cut. It changes at once where the browser cannot, with
 * the keyboard, with less motion, or while another one is still turning: the change never waits. `strip` stays out of it.
 */
export function crossfade(update: () => void, event?: Event, strip?: HTMLElement | null): void {
  const page = document as WithTransition, root = document.documentElement;
  if (!page.startViewTransition || running || still() || !byPointer(event)) { update(); return; }
  running = true;
  root.dataset.pfCrossfade = "";
  if (strip) strip.dataset.pfStill = "";
  const done = () => { running = false; delete root.dataset.pfCrossfade; if (strip) delete strip.dataset.pfStill; };
  try {
    const turning = page.startViewTransition(() => flushSync(update));
    for (const step of [turning.ready, turning.updateCallbackDone]) step?.catch(() => {});
    turning.finished.then(done, done);
  } catch { done(); update(); }
}
