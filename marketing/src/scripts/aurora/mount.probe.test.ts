// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Fake renderer: the probe samples are what the test decides; no real WebGL in happy-dom.
const fake = vi.hoisted(() => ({
  samples: [] as number[],
  probeCalls: 0,
  draws: 0,
  destroyed: 0,
  size: '',
  probeSizes: [] as string[],
}));
vi.mock('./gl', () => ({
  createAuroraGL: () => ({
    gl: {},
    setSize: (w: number, h: number) => {
      fake.size = `${w}x${h}`;
    },
    draw: () => {
      fake.draws++;
    },
    probeFrame: () => {
      fake.probeSizes.push(fake.size);
      return fake.samples[fake.probeCalls++] ?? 1;
    },
    destroy: () => {
      fake.destroyed++;
    },
  }),
}));

import { PROBE_FRAMES, PROBE_SIZE, renderSize } from './core';
import { initHeroAurora } from './mount';

function setHeroBox(width: number, height: number) {
  vi.spyOn(host(), 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width, height, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
}

function host() {
  const el = document.querySelector<HTMLElement>('.hero-aurora');
  if (!el) throw new Error('missing host');
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(fake, { samples: [], probeCalls: 0, draws: 0, destroyed: 0, size: '', probeSizes: [] });
  document.body.innerHTML = '<div class="aurora-layers hero-aurora" data-aurora="employer"></div>';
  vi.spyOn(host(), 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width: 1440, height: 900, right: 1440, bottom: 900, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );
  class IO {
    constructor(private cb: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.cb([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', IO);
  // happy-dom's rAF is a 0 ms timer: a live loop would spin fake timers forever. Frames are not under test here.
  const view = document.defaultView!;
  vi.spyOn(view, 'requestAnimationFrame').mockReturnValue(1);
  vi.spyOn(view, 'cancelAnimationFrame').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('startup probe', () => {
  it('goes live when the synced frames are cheap', () => {
    fake.samples = [0.7, 1, 0.9, 1.1, 1];
    initHeroAurora(document);
    vi.advanceTimersByTime(5000);
    expect(fake.probeCalls).toBe(PROBE_FRAMES);
    expect(host().dataset.auroraState).toBe('live');
    expect(host().querySelector('canvas')).not.toBeNull();
  });

  it('stays on the still (canvas removed, state off) when the median is over budget', () => {
    fake.samples = [67.9, 10.3, 9.8, 10.9, 10.1];
    initHeroAurora(document);
    vi.advanceTimersByTime(5000);
    expect(fake.probeCalls).toBe(PROBE_FRAMES);
    expect(host().dataset.auroraState).toBe('off');
    expect(host().querySelector('canvas')).toBeNull();
    expect(fake.destroyed).toBe(1);
  });

  it('never shows the canvas while probing (one probe frame per task)', () => {
    fake.samples = [1, 1, 1, 1, 1];
    initHeroAurora(document);
    // Run timers only until the first probe frame happened.
    for (let i = 0; i < 50 && fake.probeCalls === 0; i++) vi.advanceTimersToNextTimer();
    expect(fake.probeCalls).toBe(1);
    expect(host().querySelector('canvas')).toBeNull();
    expect(host().dataset.auroraState).toBeUndefined();
  });

  it('times the GPU on the fixed reference buffer, whatever the hero size (390 px phone at DPR 3)', () => {
    setHeroBox(390, 520);
    vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(3);
    fake.samples = [1, 1, 1, 1, 1];
    initHeroAurora(document);
    vi.advanceTimersByTime(5000);
    const ref = `${PROBE_SIZE.width}x${PROBE_SIZE.height}`;
    expect(fake.probeSizes).toEqual(Array(PROBE_FRAMES).fill(ref));
    // Once live, the buffer follows the hero again.
    const hero = renderSize(390, 520, 3);
    expect(fake.size).toBe(`${hero.width}x${hero.height}`);
    expect(host().dataset.auroraState).toBe('live');
  });

  it('keeps a software GPU on the still at phone size (the small hero buffer no longer hides the cost)', () => {
    setHeroBox(390, 520);
    vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(3);
    // SwiftShader at the reference buffer: ≈10 ms per synced frame (it would read ≈2–3 ms at 137×182).
    fake.samples = [60, 10.3, 9.8, 10.9, 10.1];
    initHeroAurora(document);
    vi.advanceTimersByTime(5000);
    expect(fake.probeSizes.every((s) => s === `${PROBE_SIZE.width}x${PROBE_SIZE.height}`)).toBe(true);
    expect(host().dataset.auroraState).toBe('off');
    expect(host().querySelector('canvas')).toBeNull();
  });
});
