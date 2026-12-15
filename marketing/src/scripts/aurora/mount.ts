/**
 * Hero aurora, DOM wiring (L18 plan items 2, 5–7). Mounts a WebGL canvas into `.hero-aurora[data-aurora]` over its
 * still WebP background, only:
 *   - never under `prefers-reduced-motion: reduce` (and torn down if it flips on);
 *   - after `load` + an idle callback (setTimeout fallback), and only while the hero is on screen in a visible tab;
 *   - when `getContext` succeeds with `failIfMajorPerformanceCaveat` and the program links;
 *   - when a startup probe (PROBE_FRAMES synced frames, one per task) shows a median frame cost ≤ PROBE_BUDGET_MS.
 * Any failure, a context loss or reduced motion leaves (or puts back) the still: the canvas is removed.
 * While running: 30 fps time-based, paused off-screen / hidden tab / around theme switches, pointer via a passive
 * listener over a rect cached by ResizeObserver, adaptive step-down (0.35× → 0.25× → frozen on the current frame).
 * `data-aurora-state` on the host reports `live`, `frozen` or `off` (diagnostics only, nothing styles it).
 */

import {
  PROBE_FRAMES,
  PROBE_SIZE,
  STILL_TIME_S,
  THEME_PAUSE_MS,
  canStart,
  createFrameGate,
  createStepDown,
  isAudience,
  motionDamping,
  paletteFor,
  probeVerdict,
  renderSize,
  scaleFor,
  shouldRun,
  type Level,
  type Theme,
} from './core';
import { createAuroraGL, type AuroraGL } from './gl';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const IDLE_TIMEOUT_MS = 2000;
const IDLE_FALLBACK_MS = 200;

type Win = Window & typeof globalThis;

function themeOf(doc: Document): Theme {
  return doc.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** Runs `cb` after the window `load` event and then an idle period (or a short timeout without requestIdleCallback). */
export function whenIdleAfterLoad(win: Win, cb: () => void): () => void {
  let cancelled = false;
  let idleHandle: number | null = null;
  let timer: number | null = null;
  const run = () => {
    if (!cancelled) cb();
  };
  const idle = () => {
    if (cancelled) return;
    if (typeof win.requestIdleCallback === 'function') {
      idleHandle = win.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
    } else {
      timer = win.setTimeout(run, IDLE_FALLBACK_MS);
    }
  };
  if (win.document.readyState === 'complete') idle();
  else win.addEventListener('load', idle, { once: true });
  return () => {
    cancelled = true;
    win.removeEventListener('load', idle);
    if (idleHandle !== null) win.cancelIdleCallback?.(idleHandle);
    if (timer !== null) win.clearTimeout(timer);
  };
}

export function mountHeroAurora(host: HTMLElement, win: Win = window): () => void {
  const doc = host.ownerDocument;
  const audience = host.dataset.aurora;
  const motion = win.matchMedia(REDUCED_MOTION);
  if (!isAudience(audience) || motion.matches) {
    host.dataset.auroraState = 'off';
    return () => {};
  }

  let disposed = false;
  let visible = false;
  let idleAfterLoad = false;
  let themeSwitching = false;
  let themeTimer: number | null = null;
  let theme = themeOf(doc);
  let palette = paletteFor(audience, theme);
  let level: Level = 'full';

  /** True once the startup probe passed and the canvas is in the hero. */
  let live = false;
  let probeTimer: number | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let renderer: AuroraGL | null = null;
  let frame: number | null = null;
  let lastTick: number | null = null;
  let timeS = STILL_TIME_S;
  const gate = createFrameGate();
  const stepDown = createStepDown();

  // Cached hero box (page coordinates) for the pointer; refreshed by ResizeObserver.
  const box = { left: 0, top: 0, width: 0, height: 0 };
  const mouse: [number, number] = [0.5, 0.5];
  const target: [number, number] = [0.5, 0.5];

  const cleanups: Array<() => void> = [];

  const running = () =>
    !disposed && live && renderer !== null && shouldRun({ visible, hidden: doc.hidden, themeSwitching, level });

  const drawNow = () => {
    if (!renderer || box.width === 0) return;
    renderer.draw({ timeS, mouse, palette, light: theme === 'light' });
  };

  const applySize = () => {
    if (!renderer) return;
    const size = renderSize(box.width, box.height, win.devicePixelRatio, scaleFor(level));
    if (size.width === 0) return;
    renderer.setSize(size.width, size.height);
  };

  const cancelLoop = () => {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    lastTick = null;
    gate.reset();
    stepDown.reset();
  };

  const tick = (now: number) => {
    frame = null;
    if (!running()) return;
    if (lastTick !== null) {
      const next = stepDown.sample(now, now - lastTick);
      if (next !== level) {
        level = next;
        if (level === 'frozen') {
          // Keep the last presented frame and stop for good; only resize/theme repaint a single frame.
          host.dataset.auroraState = 'frozen';
          cancelLoop();
          return;
        }
        applySize();
      }
    }
    lastTick = now;
    const delta = gate.next(now);
    if (delta !== null) {
      timeS += Math.min(delta, 100) / 1000;
      const k = motionDamping(delta);
      mouse[0] += k * (target[0] - mouse[0]);
      mouse[1] += k * (target[1] - mouse[1]);
      drawNow();
    }
    frame = win.requestAnimationFrame(tick);
  };

  const update = () => {
    if (running()) {
      if (frame === null) frame = win.requestAnimationFrame(tick);
    } else if (frame !== null) {
      cancelLoop();
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelLoop();
    for (const cleanup of cleanups.reverse()) {
      try {
        cleanup();
      } catch {
        // Keep releasing the rest.
      }
    }
    if (themeTimer !== null) win.clearTimeout(themeTimer);
    if (probeTimer !== null) win.clearTimeout(probeTimer);
    live = false;
    renderer?.destroy();
    renderer = null;
    canvas?.remove();
    canvas = null;
    host.dataset.auroraState = 'off';
  };

  const start = () => {
    if (disposed || renderer || !canStart({ reducedMotion: motion.matches, idleAfterLoad, visible, hidden: doc.hidden })) {
      return;
    }
    const el = doc.createElement('canvas');
    el.setAttribute('aria-hidden', 'true');
    const gl = createAuroraGL(el);
    if (!gl) {
      dispose();
      return;
    }
    canvas = el;
    renderer = gl;
    const onLost = () => dispose();
    el.addEventListener('webglcontextlost', onLost);
    cleanups.push(() => el.removeEventListener('webglcontextlost', onLost));
    // Startup probe, one synced frame per task, canvas still off the DOM, on the fixed reference buffer (never the
    // hero size: a small phone buffer hides a slow GPU): a GPU too slow for the aurora (software rendering, where
    // Chromium also reads the canvas back on every commit) keeps the still.
    renderer.setSize(PROBE_SIZE.width, PROBE_SIZE.height);
    const samples: number[] = [];
    const step = () => {
      probeTimer = null;
      if (disposed || !renderer) return;
      samples.push(renderer.probeFrame({ timeS, mouse, palette, light: theme === 'light' }));
      if (samples.length < PROBE_FRAMES) {
        probeTimer = win.setTimeout(step, 0);
        return;
      }
      if (probeVerdict(samples) === 'still') {
        dispose();
        return;
      }
      live = true;
      applySize();
      host.append(el);
      drawNow();
      host.dataset.auroraState = 'live';
      // Fade in over the still on the next frame (the first frame is already drawn).
      win.requestAnimationFrame(() => el.classList.add('is-live'));
      update();
    };
    step();
  };

  // Visibility of the hero (start gate + pause).
  if (typeof win.IntersectionObserver === 'function') {
    const io = new win.IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      visible = entry.isIntersecting;
      if (renderer) update();
      else start();
    });
    io.observe(host);
    cleanups.push(() => io.disconnect());
  } else {
    visible = true;
  }

  const onVisibility = () => (renderer ? update() : start());
  doc.addEventListener('visibilitychange', onVisibility);
  cleanups.push(() => doc.removeEventListener('visibilitychange', onVisibility));

  const measure = () => {
    const rect = host.getBoundingClientRect();
    box.left = rect.left + win.scrollX;
    box.top = rect.top + win.scrollY;
    box.width = rect.width;
    box.height = rect.height;
  };
  measure();
  if (typeof win.ResizeObserver === 'function') {
    const ro = new win.ResizeObserver(() => {
      measure();
      if (!renderer) return;
      applySize();
      // Resizing clears the buffer: repaint now so a paused or frozen canvas never shows black.
      drawNow();
    });
    ro.observe(host);
    cleanups.push(() => ro.disconnect());
  }

  const onPointer = (event: PointerEvent) => {
    if (!renderer || level === 'frozen' || box.width === 0 || box.height === 0) return;
    target[0] = (event.clientX + win.scrollX - box.left) / box.width;
    target[1] = 1 - (event.clientY + win.scrollY - box.top) / box.height;
  };
  win.addEventListener('pointermove', onPointer, { passive: true });
  cleanups.push(() => win.removeEventListener('pointermove', onPointer));

  // Theme follows `data-theme` on <html>: new palette, one frame right away, loop paused while the page restyles.
  const themeObserver = new win.MutationObserver(() => {
    const next = themeOf(doc);
    if (next === theme) return;
    theme = next;
    palette = paletteFor(audience, theme);
    if (!renderer) return;
    themeSwitching = true;
    update();
    drawNow();
    if (themeTimer !== null) win.clearTimeout(themeTimer);
    themeTimer = win.setTimeout(() => {
      themeTimer = null;
      themeSwitching = false;
      update();
    }, THEME_PAUSE_MS);
  });
  themeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  cleanups.push(() => themeObserver.disconnect());

  const onMotion = () => {
    if (motion.matches) dispose();
  };
  motion.addEventListener('change', onMotion);
  cleanups.push(() => motion.removeEventListener('change', onMotion));

  cleanups.push(
    whenIdleAfterLoad(win, () => {
      idleAfterLoad = true;
      start();
    }),
  );

  return dispose;
}

/** Entry point of the Astro `<script>`: the first hero aurora on the page, if any. */
export function initHeroAurora(doc: Document = document): (() => void) | undefined {
  const host = doc.querySelector<HTMLElement>('.hero-aurora[data-aurora]');
  if (!host || !doc.defaultView) return undefined;
  return mountHeroAurora(host, doc.defaultView as Win);
}
