/**
 * Hero aurora, pure parts (L18–L19): render size, 30 fps gate, pointer damping, adaptive step-down, start/run
 * gating and the palettes. No DOM, no WebGL: everything here is unit-tested (core.test.ts).
 */

import type { Audience } from '../../lib/stage';

export type Theme = 'dark' | 'light';

/** Render scale over the CSS size (×min(DPR, 1)); the canvas is upscaled by CSS (L18 plan item 1). */
export const RENDER_SCALE = 0.35;
/** First step-down scale when frames stay slow (L18 plan item 2). */
export const REDUCED_SCALE = 0.25;
/** Hard cap of the drawing buffer, in pixels. */
export const MAX_RENDER_PIXELS = 150_000;
export const TARGET_FPS = 30;
/** A frame slower than this counts as slow for the step-down. */
export const SLOW_FRAME_MS = 40;
/** How long frames must stay slow before stepping down. */
export const SLOW_SUSTAIN_MS = 2000;
/** Loop pause around a theme switch (style recalculation of the whole page happens then). */
export const THEME_PAUSE_MS = 300;
/** Shader time of the still WebP (≈ what today's hero shows right after load); the canvas starts here, no jump. */
export const STILL_TIME_S = 2;

/** Synced frames timed by the startup probe (the first one is warm-up and is ignored). */
export const PROBE_FRAMES = 5;
/**
 * Median cost of one synced frame (draw + 1-px readPixels) above which the aurora stays on the still. Measured at
 * 504×266: RTX 3050 ≈ 1 ms, SwiftShader ≈ 10 ms (where Chromium also reads the canvas back on every commit, ~+40
 * points of main thread that neither failIfMajorPerformanceCaveat nor the frame-interval step-down detects).
 */
export const PROBE_BUDGET_MS = 4;
/**
 * Drawing buffer the startup probe draws into, fixed so the verdict judges the GPU and not the hero size: the 1440 px
 * hero at 0.35× (where PROBE_BUDGET_MS was calibrated). At the 390 px hero buffer (137×302) SwiftShader read ≈2–3 ms,
 * passed the probe and cost +12 points of idle main thread (T6e, L30); at this size it reads ≈10 ms.
 */
export const PROBE_SIZE: Readonly<RenderSize> = { width: 504, height: 266 };

export type ProbeVerdict = 'run' | 'still';

/**
 * Startup probe decision: median of the samples after the first (shader compile / warm-up) against the budget.
 * Fewer than two samples or any invalid sample → 'still' (no evidence the GPU is fast enough).
 */
export function probeVerdict(samplesMs: readonly number[], budgetMs = PROBE_BUDGET_MS): ProbeVerdict {
  const rest = samplesMs.slice(1);
  if (rest.length === 0 || rest.some((x) => !Number.isFinite(x) || x < 0)) return 'still';
  const sorted = [...rest].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return median <= budgetMs ? 'run' : 'still';
}

export interface RenderSize {
  width: number;
  height: number;
}

/**
 * Drawing-buffer size for a CSS box: CSS × min(DPR, 1) × scale, then capped at `maxPixels` keeping the aspect.
 * A zero/negative CSS box gives 0×0 (not drawable).
 */
export function renderSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  scale = RENDER_SCALE,
  maxPixels = MAX_RENDER_PIXELS,
): RenderSize {
  if (!(cssWidth > 0) || !(cssHeight > 0)) return { width: 0, height: 0 };
  const dpr = devicePixelRatio > 0 ? Math.min(devicePixelRatio, 1) : 1;
  let width = cssWidth * dpr * scale;
  let height = cssHeight * dpr * scale;
  if (width * height > maxPixels) {
    const fit = Math.sqrt(maxPixels / (width * height));
    width *= fit;
    height *= fit;
    return { width: Math.max(1, Math.floor(width)), height: Math.max(1, Math.floor(height)) };
  }
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

/**
 * Time-based frame gate: called on every requestAnimationFrame, returns the elapsed ms when a frame is due
 * (≥ 1000/fps, with half a millisecond of vsync jitter tolerance), else null. `reset()` after a pause so the
 * first frame after resuming does not see the pause as one huge delta.
 */
export function createFrameGate(fps = TARGET_FPS) {
  const frameMs = 1000 / fps;
  let previous: number | null = null;
  return {
    frameMs,
    next(now: number): number | null {
      if (previous === null) {
        previous = now;
        return frameMs;
      }
      const delta = now - previous;
      if (delta < frameMs - 0.5) return null;
      previous = now;
      return delta;
    },
    reset() {
      previous = null;
    },
  };
}

/** Frame-rate independent pointer easing: 0.05 per frame at 60 fps (today's value), deltas clamped to 250 ms. */
export function motionDamping(deltaMs: number, at60Fps = 0.05): number {
  const clamped = Math.min(Math.max(deltaMs, 0), 250);
  return 1 - Math.pow(1 - at60Fps, clamped / (1000 / 60));
}

export type Level = 'full' | 'reduced' | 'frozen';

export function scaleFor(level: Level): number {
  return level === 'reduced' ? REDUCED_SCALE : RENDER_SCALE;
}

/**
 * Adaptive step-down: feed it every rAF interval while the loop runs. When the smoothed interval stays above
 * `slowMs` for `sustainMs`, the level drops full → reduced → frozen (terminal). Any recovery below the threshold
 * restarts the sustain window. `reset()` after a pause (the pause itself is not a slow frame).
 */
export function createStepDown(slowMs = SLOW_FRAME_MS, sustainMs = SLOW_SUSTAIN_MS) {
  let level: Level = 'full';
  let smoothed: number | null = null;
  let slowSince: number | null = null;
  const restart = () => {
    smoothed = null;
    slowSince = null;
  };
  return {
    get level() {
      return level;
    },
    /** Returns the level after this sample (changed levels are visible to the caller by comparison). */
    sample(now: number, intervalMs: number): Level {
      if (level === 'frozen' || !(intervalMs >= 0)) return level;
      smoothed = smoothed === null ? intervalMs : smoothed + 0.25 * (intervalMs - smoothed);
      if (smoothed <= slowMs) {
        slowSince = null;
        return level;
      }
      if (slowSince === null) slowSince = now;
      if (now - slowSince >= sustainMs) {
        level = level === 'full' ? 'reduced' : 'frozen';
        restart();
      }
      return level;
    },
    reset: restart,
  };
}

export interface StartConditions {
  /** `prefers-reduced-motion: reduce` */
  reducedMotion: boolean;
  /** The window `load` event has fired and an idle callback (or its timeout fallback) has run. */
  idleAfterLoad: boolean;
  /** The hero intersects the viewport. */
  visible: boolean;
  /** `document.hidden` */
  hidden: boolean;
}

/** WebGL is created only after load + idle, only when the hero is on screen in a visible tab, never under reduced motion. */
export function canStart(c: StartConditions): boolean {
  return !c.reducedMotion && c.idleAfterLoad && c.visible && !c.hidden;
}

export interface RunConditions {
  visible: boolean;
  hidden: boolean;
  /** Inside the pause around a theme switch. */
  themeSwitching: boolean;
  level: Level;
}

/** The rAF loop runs only on screen, in a visible tab, outside theme switches and before a freeze. */
export function shouldRun(c: RunConditions): boolean {
  return c.visible && !c.hidden && !c.themeSwitching && c.level !== 'frozen';
}

export type Vec3 = [number, number, number];

export interface Palette {
  color1: Vec3;
  color2: Vec3;
  brightness: number;
  bandHeight: number;
  bandSpread: number;
}

export function hexToVec3(hex: string): Vec3 {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3;
}

/** Band geometry and brightness per theme: today's HeroAurora DARK_PALETTE / LIGHT_PALETTE. */
const GEOMETRY: Record<Theme, Omit<Palette, 'color1' | 'color2'>> = {
  dark: { brightness: 0.95, bandHeight: 0.5, bandSpread: 1.0 },
  light: { brightness: 0.7, bandHeight: 0.55, bandSpread: 0.85 },
};

/**
 * Colour pairs (color1, color2) per audience and theme. Employer and candidate are today's values
 * (HeroAurora.tsx; candidate = login-candidato accent pair). Talent has no aurora today: it leads with talento's
 * own accent #B266FF (L9) and keeps the candidate cyan as the second layer, so it reads as the job-seeker family
 * (cyan present) while staying distinct from both employer (violet only) and candidate (cyan first). Light uses the
 * same deep tones the other light palettes use (#7B22C9 violet, #0E8FA5 cyan) for the multiply wash.
 */
export const COLORS: Record<Audience, Record<Theme, [string, string]>> = {
  employer: { dark: ['#C89BFF', '#9336EA'], light: ['#7B22C9', '#5B1899'] },
  candidate: { dark: ['#22D3EE', '#9336EA'], light: ['#0E8FA5', '#7B22C9'] },
  talent: { dark: ['#B266FF', '#22D3EE'], light: ['#7B22C9', '#0E8FA5'] },
};

export function isAudience(value: string | undefined): value is Audience {
  return value === 'employer' || value === 'candidate' || value === 'talent';
}

export function paletteFor(audience: Audience, theme: Theme): Palette {
  const [c1, c2] = COLORS[audience][theme];
  return { color1: hexToVec3(c1), color2: hexToVec3(c2), ...GEOMETRY[theme] };
}
