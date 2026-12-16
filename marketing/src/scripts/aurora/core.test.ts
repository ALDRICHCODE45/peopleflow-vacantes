import { describe, expect, it } from 'vitest';
import {
  COLORS,
  MAX_RENDER_PIXELS,
  REDUCED_SCALE,
  RENDER_SCALE,
  canStart,
  createFrameGate,
  createStepDown,
  hexToVec3,
  motionDamping,
  paletteFor,
  probeVerdict,
  PROBE_BUDGET_MS,
  PROBE_SIZE,
  renderSize,
  scaleFor,
  shouldRun,
} from './core';

describe('renderSize', () => {
  it('renders the CSS box at 0.35× on a 1× screen', () => {
    expect(renderSize(1440, 760, 1)).toEqual({ width: 504, height: 266 });
    expect(RENDER_SCALE).toBe(0.35);
  });

  it('never uses a device pixel ratio above 1 (Retina gets the same buffer)', () => {
    expect(renderSize(1440, 760, 2)).toEqual(renderSize(1440, 760, 1));
    expect(renderSize(390, 520, 3)).toEqual({ width: 137, height: 182 });
  });

  it('scales down further below DPR 1', () => {
    expect(renderSize(1000, 500, 0.5)).toEqual({ width: 175, height: 88 });
  });

  it('caps the buffer at 150 000 px keeping the aspect ratio', () => {
    const size = renderSize(3840, 2160, 1);
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_RENDER_PIXELS);
    expect(size.width / size.height).toBeCloseTo(3840 / 2160, 2);
    expect(size.width * size.height).toBeGreaterThan(MAX_RENDER_PIXELS * 0.99);
  });

  it('uses the step-down scale', () => {
    expect(renderSize(1440, 760, 1, scaleFor('reduced'))).toEqual({ width: 360, height: 190 });
    expect(REDUCED_SCALE).toBe(0.25);
  });

  it('returns 0×0 for an empty box and treats a missing DPR as 1', () => {
    expect(renderSize(0, 760, 1)).toEqual({ width: 0, height: 0 });
    expect(renderSize(1440, -1, 1)).toEqual({ width: 0, height: 0 });
    expect(renderSize(1440, 760, 0)).toEqual({ width: 504, height: 266 });
    expect(renderSize(1, 1, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe('createFrameGate (30 fps, time-based)', () => {
  const run = (interval: number, durationMs: number) => {
    const gate = createFrameGate(30);
    let draws = 0;
    for (let t = 0; t <= durationMs; t += interval) if (gate.next(t) !== null) draws++;
    return draws;
  };

  it('draws ~30 times per second at 60, 120 and 144 Hz', () => {
    expect(run(1000 / 60, 1000)).toBeGreaterThanOrEqual(30);
    expect(run(1000 / 60, 1000)).toBeLessThanOrEqual(31);
    expect(run(1000 / 120, 1000)).toBeGreaterThanOrEqual(29);
    expect(run(1000 / 120, 1000)).toBeLessThanOrEqual(31);
    expect(run(1000 / 144, 1000)).toBeGreaterThanOrEqual(28);
    expect(run(1000 / 144, 1000)).toBeLessThanOrEqual(31);
  });

  it('draws every callback when the display is slower than 30 fps, and reports the real delta', () => {
    const gate = createFrameGate(30);
    expect(gate.next(0)).toBeCloseTo(1000 / 30);
    expect(gate.next(50)).toBe(50);
    expect(gate.next(60)).toBeNull();
    expect(gate.next(100)).toBe(50);
  });

  it('forgets the previous frame after reset (a pause is not one huge delta)', () => {
    const gate = createFrameGate(30);
    gate.next(0);
    gate.reset();
    expect(gate.next(60_000)).toBeCloseTo(1000 / 30);
  });
});

describe('motionDamping', () => {
  it('is 0.05 per 60 fps frame and frame-rate independent', () => {
    expect(motionDamping(1000 / 60)).toBeCloseTo(0.05, 6);
    const twoAt60 = 1 - (1 - motionDamping(1000 / 60)) ** 2;
    expect(motionDamping(2000 / 60)).toBeCloseTo(twoAt60, 6);
  });

  it('clamps negative and very long deltas', () => {
    expect(motionDamping(-5)).toBe(0);
    expect(motionDamping(10_000)).toBe(motionDamping(250));
  });
});

describe('createStepDown', () => {
  const feed = (sd: ReturnType<typeof createStepDown>, from: number, to: number, interval: number) => {
    let t = from;
    for (; t <= to; t += interval) sd.sample(t, interval);
    return t;
  };

  it('stays full while frames are fast', () => {
    const sd = createStepDown(40, 2000);
    feed(sd, 0, 10_000, 1000 / 60);
    expect(sd.level).toBe('full');
  });

  it('steps down to reduced after ~2 s of frames over 40 ms, then freezes after 2 s more', () => {
    const sd = createStepDown(40, 2000);
    let t = feed(sd, 0, 1900, 60);
    expect(sd.level).toBe('full');
    t = feed(sd, t, 2300, 60);
    expect(sd.level).toBe('reduced');
    t = feed(sd, t, t + 1500, 60);
    expect(sd.level).toBe('reduced');
    feed(sd, t, t + 900, 60);
    expect(sd.level).toBe('frozen');
  });

  it('recovering below the threshold restarts the window', () => {
    const sd = createStepDown(40, 2000);
    let t = feed(sd, 0, 1500, 60);
    t = feed(sd, t, t + 1000, 10);
    feed(sd, t, t + 1500, 60);
    expect(sd.level).toBe('full');
  });

  it('a single long frame does not count as 2 s of slow frames', () => {
    const sd = createStepDown(40, 2000);
    let t = feed(sd, 0, 1000, 16);
    sd.sample(t + 500, 500);
    t = feed(sd, t + 516, t + 4000, 16);
    expect(sd.level).toBe('full');
  });

  it('reset() forgets the slow window; frozen is terminal', () => {
    const sd = createStepDown(40, 2000);
    feed(sd, 0, 1900, 60);
    sd.reset();
    feed(sd, 2000, 3900, 60);
    expect(sd.level).toBe('full');
    feed(sd, 4000, 20_000, 100);
    expect(sd.level).toBe('frozen');
    expect(sd.sample(30_000, 5)).toBe('frozen');
  });
});

describe('start and run gating', () => {
  const ok = { reducedMotion: false, idleAfterLoad: true, visible: true, hidden: false };

  it('starts only after load + idle, visible, in a visible tab, without reduced motion', () => {
    expect(canStart(ok)).toBe(true);
    expect(canStart({ ...ok, reducedMotion: true })).toBe(false);
    expect(canStart({ ...ok, idleAfterLoad: false })).toBe(false);
    expect(canStart({ ...ok, visible: false })).toBe(false);
    expect(canStart({ ...ok, hidden: true })).toBe(false);
  });

  it('runs only on screen, tab visible, outside theme switches, before freezing', () => {
    const run = { visible: true, hidden: false, themeSwitching: false, level: 'full' as const };
    expect(shouldRun(run)).toBe(true);
    expect(shouldRun({ ...run, level: 'reduced' })).toBe(true);
    expect(shouldRun({ ...run, visible: false })).toBe(false);
    expect(shouldRun({ ...run, hidden: true })).toBe(false);
    expect(shouldRun({ ...run, themeSwitching: true })).toBe(false);
    expect(shouldRun({ ...run, level: 'frozen' })).toBe(false);
  });
});

describe('palettes', () => {
  it('keeps today\'s employer and candidate colours', () => {
    expect(COLORS.employer).toEqual({ dark: ['#C89BFF', '#9336EA'], light: ['#7B22C9', '#5B1899'] });
    expect(COLORS.candidate).toEqual({ dark: ['#22D3EE', '#9336EA'], light: ['#0E8FA5', '#7B22C9'] });
  });

  it('gives talent its own pair from the same family', () => {
    expect(COLORS.talent.dark).not.toEqual(COLORS.employer.dark);
    expect(COLORS.talent.dark).not.toEqual(COLORS.candidate.dark);
  });

  it('converts hex to 0–1 RGB and carries today\'s band geometry per theme', () => {
    expect(hexToVec3('#9336EA')).toEqual([147 / 255, 54 / 255, 234 / 255]);
    expect(paletteFor('employer', 'dark')).toMatchObject({ brightness: 0.95, bandHeight: 0.5, bandSpread: 1 });
    expect(paletteFor('talent', 'light')).toMatchObject({ brightness: 0.7, bandHeight: 0.55, bandSpread: 0.85 });
  });
});

describe('probeVerdict (startup frame-cost probe)', () => {
  it('runs on a capable GPU (≈1 ms per synced frame, RTX 3050 measurement)', () => {
    expect(probeVerdict([0.7, 1, 0.9, 1.1, 1])).toBe('run');
  });

  it('stays on the still on a software GPU (≈10 ms per synced frame, SwiftShader measurement)', () => {
    expect(probeVerdict([67.9, 10.3, 9.8, 10.9, 10.1])).toBe('still');
  });

  it('ignores the first (warm-up / shader compile) sample and uses the median of the rest', () => {
    expect(probeVerdict([80, 1, 1, 1, 1])).toBe('run');
    expect(probeVerdict([1, 1, 30, 1, 1])).toBe('run');
    expect(probeVerdict([1, 5, 5, 1, 5])).toBe('still');
  });

  it('uses a 4 ms budget, inclusive', () => {
    expect(PROBE_BUDGET_MS).toBe(4);
    expect(probeVerdict([9, 4, 4, 4, 4])).toBe('run');
    expect(probeVerdict([9, 4.1, 4.1, 4.1, 4.1])).toBe('still');
  });

  it('is conservative with missing or invalid samples', () => {
    expect(probeVerdict([])).toBe('still');
    expect(probeVerdict([1])).toBe('still');
    expect(probeVerdict([1, Number.NaN, 1])).toBe('still');
  });

  it('is calibrated on a fixed reference buffer: the 1440 px hero at 0.35× (504×266), independent of the hero size', () => {
    expect(PROBE_SIZE).toEqual({ width: 504, height: 266 });
    expect(PROBE_SIZE).toEqual(renderSize(1440, 760, 1));
    expect(PROBE_SIZE.width * PROBE_SIZE.height).toBeLessThanOrEqual(MAX_RENDER_PIXELS);
  });
});
