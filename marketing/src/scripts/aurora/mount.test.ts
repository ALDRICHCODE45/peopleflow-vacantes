// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initHeroAurora, whenIdleAfterLoad } from './mount';

function host() {
  const el = document.querySelector<HTMLElement>('.hero-aurora');
  if (!el) throw new Error('missing host');
  return el;
}

function setReducedMotion(reduce: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: reduce && query.includes('reduce'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function stubIntersection(isIntersecting: boolean) {
  class IO {
    constructor(private cb: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.cb([{ isIntersecting, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', IO);
}
const onScreen = () => stubIntersection(true);
const offScreen = () => stubIntersection(false);

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div class="aurora-layers hero-aurora" data-aurora="employer"></div>';
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('whenIdleAfterLoad', () => {
  it('waits for an idle callback (setTimeout fallback) after load', () => {
    const cb = vi.fn();
    const ric = (window as { requestIdleCallback?: unknown }).requestIdleCallback;
    (window as { requestIdleCallback?: unknown }).requestIdleCallback = undefined;
    try {
      whenIdleAfterLoad(window, cb);
      expect(cb).not.toHaveBeenCalled();
      vi.advanceTimersByTime(250);
      expect(cb).toHaveBeenCalledTimes(1);
    } finally {
      (window as { requestIdleCallback?: unknown }).requestIdleCallback = ric;
    }
  });

  it('can be cancelled before it fires', () => {
    const cb = vi.fn();
    const cancel = whenIdleAfterLoad(window, cb);
    cancel();
    vi.advanceTimersByTime(5000);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('initHeroAurora', () => {
  it('does nothing without a hero', () => {
    document.body.innerHTML = '<div class="aurora-layers aurora-still" data-aurora="employer"></div>';
    expect(initHeroAurora(document)).toBeUndefined();
  });

  it('never mounts WebGL under reduced motion', () => {
    setReducedMotion(true);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    initHeroAurora(document);
    vi.advanceTimersByTime(5000);
    expect(host().dataset.auroraState).toBe('off');
    expect(getContext).not.toHaveBeenCalled();
    expect(host().querySelector('canvas')).toBeNull();
  });

  it('keeps the still (no canvas) when the WebGL context cannot be created', () => {
    setReducedMotion(false);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    onScreen();
    initHeroAurora(document);
    expect(getContext).not.toHaveBeenCalled(); // not before load + idle
    vi.advanceTimersByTime(5000);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(getContext.mock.calls[0]?.[0]).toBe('webgl');
    expect(getContext.mock.calls[0]?.[1]).toMatchObject({
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: true,
    });
    expect(host().dataset.auroraState).toBe('off');
    expect(host().querySelector('canvas')).toBeNull();
  });

  it('does not create a context while the hero is off screen', () => {
    setReducedMotion(false);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    offScreen();
    initHeroAurora(document);
    vi.advanceTimersByTime(5000);
    expect(getContext).not.toHaveBeenCalled();
  });
});
