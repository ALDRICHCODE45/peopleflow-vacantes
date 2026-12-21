import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SideRays, SIDE_RAYS_FRAME_MS } from "./side-rays";

// odd/tasks/public-board-chrome.md S10: the React Bits «Side Rays» port under the production limits (WebGL2 only with a
// silent fallback, ≤ 30 fps, paused off-screen or hidden, one static frame with reduced motion, theme colours live).

const LOOKS = {
  dark: { rayColor1: "#B266FF", rayColor2: "#9336EA" },
  light: { rayColor1: "#7B22C9", rayColor2: "#5B1899", lightMode: true, opacity: 0.75 },
} as const;

/** A WebGL2 context that records uniforms and draws; every other call is a no-op. */
function fakeGl() {
  const uniforms: Record<string, number[]> = {};
  let names: string[] = [];
  const lose = vi.fn();
  const draws = { count: 0 };
  const gl: Record<string, unknown> = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ACTIVE_UNIFORMS: 5, TRIANGLES: 6,
    createShader: () => ({}), shaderSource: (_: unknown, source: string) => { names = [...new Set([...names, ...[...source.matchAll(/uniform \w+ (\w+);/g)].map(m => m[1])])]; },
    compileShader: () => {}, getShaderParameter: () => true, deleteShader: () => {},
    createProgram: () => ({}), attachShader: () => {}, linkProgram: () => {},
    getProgramParameter: (_: unknown, key: number) => key === 5 ? names.length : true,
    getActiveUniform: (_: unknown, i: number) => ({ name: names[i] }), getUniformLocation: (_: unknown, name: string) => name,
    createVertexArray: () => ({}), bindVertexArray: () => {}, deleteVertexArray: vi.fn(), deleteProgram: vi.fn(),
    viewport: () => {}, useProgram: () => {},
    uniform1f: (name: string, x: number) => { uniforms[name] = [x]; },
    uniform2f: (name: string, x: number, y: number) => { uniforms[name] = [x, y]; },
    uniform3f: (name: string, x: number, y: number, z: number) => { uniforms[name] = [x, y, z]; },
    drawArrays: () => { draws.count += 1; },
    isContextLost: () => false,
    getExtension: (name: string) => name === "WEBGL_lose_context" ? { loseContext: lose } : null,
  };
  return { gl, uniforms, draws, lose };
}

let frames: Map<number, FrameRequestCallback>;
let rafCalls: number;
let reduced: boolean;
let visible: (value: boolean) => void;
let hidden: boolean;
const errors: unknown[] = [];

/** Runs every queued animation frame at `time`. */
function tick(time: number) {
  const callbacks = [...frames.values()];
  frames.clear();
  callbacks.forEach(callback => callback(time));
}
/** Advances wall time by `ms` in 1 ms steps, firing timers and one animation frame per 16.7 ms vsync. */
function run(from: number, ms: number) {
  let vsync = from;
  for (let t = from; t <= from + ms; t += 1) {
    vi.advanceTimersByTime(1);
    if (t >= vsync) { tick(t); vsync += 1000 / 60; }
  }
}

beforeEach(() => {
  frames = new Map();
  rafCalls = 0;
  reduced = false;
  hidden = false;
  errors.length = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { rafCalls += 1; frames.set(++id, callback); return id; });
  vi.stubGlobal("cancelAnimationFrame", (key: number) => { frames.delete(key); });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") && reduced, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) { visible = value => callback([{ isIntersecting: value } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
    observe() {} disconnect() {}
  });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => hidden ? "hidden" : "visible");
  vi.spyOn(console, "error").mockImplementation((...args) => { errors.push(args); });
  document.documentElement.classList.add("dark");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.classList.remove("dark");
});

function withWebGl2() {
  const fake = fakeGl();
  vi.stubGlobal("WebGL2RenderingContext", class {});
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => kind === "webgl2" ? fake.gl : null) as never);
  return { ...fake, getContext };
}

const mount = () => render(<SideRays looks={LOOKS} data-testid="rays" />);
const host = (view: ReturnType<typeof render>) => view.getByTestId("rays");

describe("SideRays fallback", () => {
  it("renders nothing, logs nothing and asks for no frame when the browser has no WebGL2", () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    const view = mount();
    expect(host(view).querySelector("canvas")).toBeNull();
    expect(host(view)).toHaveAttribute("data-state", "off");
    expect(getContext).not.toHaveBeenCalled();
    expect(rafCalls).toBe(0);
    expect(errors).toEqual([]);
  });

  it("drops its canvas silently when the WebGL2 context is refused", () => {
    vi.stubGlobal("WebGL2RenderingContext", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => null) as never);
    const view = mount();
    expect(host(view).querySelector("canvas")).toBeNull();
    expect(host(view)).toHaveAttribute("data-state", "off");
    expect(rafCalls).toBe(0);
    expect(errors).toEqual([]);
  });

  it("is decorative: aria-hidden, no pointer events", () => {
    withWebGl2();
    const view = mount();
    expect(host(view)).toHaveAttribute("aria-hidden", "true");
    expect(host(view).className).toMatch(/pointer-events-none/);
    expect(host(view).querySelector("canvas")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("SideRays with reduced motion", () => {
  it("draws one static frame and leaves no animation loop running", () => {
    reduced = true;
    const gl = withWebGl2();
    const view = mount();
    expect(host(view)).toHaveAttribute("data-state", "static");
    // At most one frame is requested (the first draw), and none is pending afterwards.
    run(0, 2000);
    expect(gl.draws.count).toBe(1);
    expect(rafCalls).toBeLessThanOrEqual(1);
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    // Full reveal, no sway: the frame is the finished picture.
    expect(gl.uniforms.uReveal).toEqual([1]);
    expect(gl.uniforms.uSway).toEqual([0]);
  });
});

describe("SideRays animation budget", () => {
  it("draws at most 30 frames per second and asks for about one animation frame per draw", () => {
    const gl = withWebGl2();
    mount();
    run(0, 1000);
    const drawsPerSecond = gl.draws.count;
    expect(drawsPerSecond).toBeLessThanOrEqual(31);
    expect(drawsPerSecond).toBeGreaterThanOrEqual(25);
    expect(rafCalls).toBeLessThanOrEqual(drawsPerSecond + 2);
    expect(SIDE_RAYS_FRAME_MS).toBeCloseTo(1000 / 30);
  });

  it("caps the drawing buffer at one sample per CSS pixel", () => {
    vi.stubGlobal("devicePixelRatio", 3);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1440);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(900);
    withWebGl2();
    const view = mount();
    run(0, 100);
    const canvas = host(view).querySelector("canvas")!;
    expect([canvas.width, canvas.height]).toEqual([1440, 900]);
  });

  it("stops while the tab is hidden and resumes when it is shown", () => {
    const gl = withWebGl2();
    mount();
    run(0, 200);
    hidden = true;
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    const before = gl.draws.count;
    run(200, 1000);
    expect(gl.draws.count).toBe(before);
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    hidden = false;
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    run(1200, 300);
    expect(gl.draws.count).toBeGreaterThan(before);
  });

  it("stops while it is off-screen and resumes when it scrolls back", () => {
    const gl = withWebGl2();
    mount();
    run(0, 200);
    act(() => visible(false));
    const before = gl.draws.count;
    run(200, 1000);
    expect(gl.draws.count).toBe(before);
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    act(() => visible(true));
    run(1200, 300);
    expect(gl.draws.count).toBeGreaterThan(before);
  });

  it("tears down the loop, listeners and GL context on unmount", () => {
    const gl = withWebGl2();
    const remove = vi.spyOn(window, "removeEventListener");
    const view = mount();
    run(0, 200);
    view.unmount();
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(gl.lose).toHaveBeenCalledOnce();
    expect(remove.mock.calls.map(call => call[0])).toEqual(expect.arrayContaining(["pointermove"]));
    const before = gl.draws.count;
    document.dispatchEvent(new Event("visibilitychange"));
    run(200, 500);
    expect(gl.draws.count).toBe(before);
  });
});

describe("SideRays theme colours", () => {
  const rgb = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255);

  it("uses the dark violets, then the light ones in light mode at 0.75 after a theme change, without remounting", async () => {
    reduced = true;
    const gl = withWebGl2();
    const view = mount();
    const canvas = host(view).querySelector("canvas");
    expect(gl.uniforms.uColorA).toEqual(rgb("#B266FF"));
    expect(gl.uniforms.uColorB).toEqual(rgb("#9336EA"));
    expect(gl.uniforms.uLight).toEqual([0]);
    expect(gl.uniforms.uOpacity).toEqual([1]);
    // A theme write that resolves to the same theme (the toggle re-applying it) repaints nothing: still one frame.
    await act(async () => { document.documentElement.setAttribute("data-theme", "dark"); await Promise.resolve(); });
    expect(gl.draws.count).toBe(1);
    document.documentElement.removeAttribute("data-theme");
    await act(async () => { document.documentElement.classList.remove("dark"); await Promise.resolve(); });
    // The theme change repaints the static frame at once (reduced motion still has no loop).
    expect(gl.draws.count).toBe(2);
    expect(gl.uniforms.uColorA).toEqual(rgb("#7B22C9"));
    expect(gl.uniforms.uColorB).toEqual(rgb("#5B1899"));
    expect(gl.uniforms.uLight).toEqual([1]);
    expect(gl.uniforms.uOpacity).toEqual([0.75]);
    expect(host(view).querySelector("canvas")).toBe(canvas);
    expect(gl.getContext).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
  });

  it("swaps new looks in place (the board's phone looks, S12): one repaint, same canvas and context, nothing for equal looks", () => {
    reduced = true;
    const gl = withWebGl2();
    document.documentElement.classList.remove("dark");
    const view = mount();
    const canvas = host(view).querySelector("canvas");
    expect(gl.uniforms.uOpacity).toEqual([0.75]);
    view.rerender(<SideRays looks={{ ...LOOKS }} data-testid="rays" />);
    expect(gl.draws.count).toBe(1);
    view.rerender(<SideRays looks={{ ...LOOKS, light: { ...LOOKS.light, opacity: 0.4 } }} data-testid="rays" />);
    expect(gl.draws.count).toBe(2);
    expect(gl.uniforms.uOpacity).toEqual([0.4]);
    expect(host(view).querySelector("canvas")).toBe(canvas);
    expect(gl.getContext).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
  });
});
