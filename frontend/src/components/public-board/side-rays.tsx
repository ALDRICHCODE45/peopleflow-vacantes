"use client";

/*
 * Side Rays — port of React Bits «SideRays» (github.com/DavidHDev/react-bits @ 957dd1c3,
 * src/content/Backgrounds/SideRays/SideRays.jsx). Copyright (c) 2026 David Haz.
 * License: MIT + Commons Clause License Condition v1.0 (the repository's LICENSE.md). Permission is granted to use,
 * copy, modify and distribute it as part of an application, website or product, keeping this notice; the Commons
 * Clause forbids selling, sublicensing or redistributing the component itself, alone, in a bundle or as a ported
 * version. Here it is used inside the PeopleFlow app only (odd/tasks/public-board-chrome.md S10); never publish it as a
 * package or template.
 *
 * The shader, the settings mapping, the pointer spring, the intro reveal and the pause rules are the original's
 * (via design/board-signature/_src/fx-siderays.js). Production deviations (S10):
 * - WebGL2 only; with no WebGL2, a refused context or a failed compile it renders nothing and logs nothing.
 * - The drawing buffer is at most one sample per CSS pixel (device-pixel-ratio capped at 1) within the original's
 *   2.4 M px budget.
 * - At most 30 frames per second: after a frame the next animation frame is asked for ~one frame early, so the page
 *   gets ~30 `requestAnimationFrame` calls a second instead of 60+ with skipped ones.
 * - Paused while the layer is off-screen (IntersectionObserver) or the document is hidden.
 * - prefers-reduced-motion: one static frame (no intro, sway or pointer) and no animation loop at all; the original
 *   leaves a frame loop running there. A change of the setting applies live.
 * - Colours follow the resolved theme (`looks.dark` / `looks.light`) and are swapped on a theme change (or new `looks`)
 *   by redrawing, without a new context or a remount.
 * - Fixed time seed, so the static frame is the same for every visitor.
 * - The context is released (WEBGL_lose_context) and every listener removed on unmount.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

export const SIDE_RAYS_FRAME_MS = 1000 / 30;
const PIXEL_BUDGET = 2.4e6;
const TAU = Math.PI * 2;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

type Origin = "top-right" | "top-left" | "bottom-right" | "bottom-left" | "right" | "left";
const ORIGINS: Record<Origin, { flipX: number; flipY: number; side: number }> = {
  "top-right": { flipX: 0, flipY: 0, side: 0 },
  "top-left": { flipX: 1, flipY: 0, side: 0 },
  "bottom-right": { flipX: 0, flipY: 1, side: 0 },
  "bottom-left": { flipX: 1, flipY: 1, side: 0 },
  right: { flipX: 0, flipY: 0, side: 1 },
  left: { flipX: 1, flipY: 0, side: 1 },
};

const VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uBlend;
uniform float uIntensity;
uniform float uSpread;
uniform float uDensity;
uniform float uSharpness;
uniform float uFalloff;
uniform float uGlow;
uniform float uSaturation;
uniform float uDust;
uniform float uOpacity;
uniform float uReveal;
uniform float uLight;
uniform vec3 uFrame;
uniform float uAim;
uniform vec3 uFocus;
uniform float uSway;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

float shafts(float u, float t, float seed, float aa) {
  float sway = (0.4 * sin(t * 0.31 + seed) + 0.24 * sin(t * 0.17 + seed * 2.3)) * uSway;
  float n = 0.7 * noise(vec2(u + sway + seed, t * 0.3)) + 0.3 * noise(vec2(u * 2.4 + sway * 1.5 + seed * 1.7, t * 0.45 + 3.0));
  float width = mix(0.5, 0.1, uSharpness);
  float s = mix(smoothstep(0.5 - width, 0.5 + width, n), 0.5, aa);
  return mix(0.05, 1.0, s);
}

float motes(vec2 p, float cell, float t, float seed) {
  p += vec2(t * 0.021, -t * 0.013) + seed * 7.31;
  vec2 grid = p / cell;
  vec2 id = floor(grid);
  vec2 f = grid - id;
  float h = hash(id + seed);
  if (h > 0.5) return 0.0;
  vec2 center = 0.25 + 0.5 * vec2(hash(id + 1.7 + seed), hash(id + 3.1 + seed));
  center += 0.1 * vec2(sin(t * 0.7 + h * 31.0), cos(t * 0.6 + h * 23.0));
  float size = mix(0.035, 0.09, hash(id + 5.3 + seed));
  float edge = length(fwidth(grid)) * 0.7;
  float twinkle = 0.55 + 0.45 * sin(t * 1.9 + h * 41.0);
  return (1.0 - smoothstep(size - edge, size + edge, length(f - center))) * twinkle;
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 q = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  if (uFrame.x > 0.5) q.x = -q.x;
  if (uFrame.y > 0.5) q.y = -q.y;
  vec2 source = uFrame.z > 0.5 ? vec2(aspect * 0.5 + 0.42, 0.3) : vec2(aspect * 0.5 + 0.1, 0.62);
  float heading = (uFrame.z > 0.5 ? 3.42 : -2.48) + uAim + 0.035 * sin(uTime * 0.21) * uSway;
  vec2 v = q - source;
  float r = length(v);
  float angle = mod(atan(v.y, v.x) - heading + 3.14159265, 6.28318531) - 3.14159265;
  float t = uTime;
  float u = angle * uDensity;
  float aa = smoothstep(0.12, 0.45, fwidth(u));
  float offset = uSpread * 0.22;
  float fanA = exp(-pow((angle + offset) / uSpread, 2.0) * 1.4);
  float fanB = exp(-pow((angle - offset) / (uSpread * 1.15), 2.0) * 1.4);
  float focus = 1.0 + uFocus.z * exp(-pow((angle - uFocus.x) / uFocus.y, 2.0));
  float lightA = fanA * shafts(u, t, 0.0, aa) * focus;
  float lightB = fanB * shafts(u * 0.83, t * 0.6, 17.0, aa) * focus;
  float reach = 1.0 / (1.0 + pow(r / 0.4, uFalloff));
  vec3 glowColor = mix(uColorA, uColorB, uBlend);
  vec3 light = (uColorA * lightA * (1.0 - uBlend) + uColorB * lightB * uBlend) * 2.0 * reach;
  light += glowColor * uGlow * exp(-pow(r / 0.4, 2.0));
  if (uDust > 0.0) {
    float sparkle = motes(q, 0.06, t, 0.0) + 0.7 * motes(q, 0.038, t * 0.8, 9.0);
    light += mix(glowColor, vec3(1.0), 0.6) * sparkle * (lightA + lightB) * reach * uDust * 2.5;
  }
  light *= uIntensity * (1.0 - smoothstep(uReveal * 2.6 - 0.45, uReveal * 2.6, r)) * smoothstep(0.0, 0.35, uReveal);
  float gray = dot(light, vec3(0.2126, 0.7152, 0.0722));
  light = max(mix(vec3(gray), light, uSaturation), 0.0);
  float peak = max(light.r, max(light.g, light.b));
  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  if (uLight > 0.5) {
    vec3 ink = pow(light / max(peak, 1e-4), vec3(2.0)) * 0.75;
    float alpha = clamp(pow(1.0 - exp(-peak * 2.6), 2.5) * 0.9 * uOpacity + grain, 0.0, 1.0);
    fragColor = vec4(pow(ink, vec3(1.0 / 2.2)) * alpha, alpha);
    return;
  }
  float mapped = 1.0 - exp(-peak);
  vec3 tone = light * (mapped / max(peak, 1e-4));
  tone = mix(tone, vec3(mapped), smoothstep(0.7, 1.0, mapped) * 0.55);
  vec3 shown = clamp(tone * uOpacity, 0.0, 1.0);
  float alpha = max(shown.r, max(shown.g, shown.b));
  vec3 color = clamp(shown * alpha + grain, 0.0, 1.0);
  fragColor = vec4(min(color, vec3(alpha)), alpha);
}`;

/** The theme-dependent part of the settings. */
export type SideRaysLook = { rayColor1: string; rayColor2: string; lightMode?: boolean; opacity?: number };

/** The original's props (same names and defaults) minus the colours, which come per theme in `looks`. */
export type SideRaysSettings = {
  blend?: number; origin?: Origin; speed?: number; intensity?: number; spread?: number; density?: number;
  sharpness?: number; tilt?: number; falloff?: number; glow?: number; saturation?: number; dust?: number;
  followMouse?: boolean; mouseInfluence?: number; intro?: boolean;
  /** Time seed (the original starts from a random one); fixed so the static frame is the same for everyone. */
  seed?: number;
};

type Rgb = [number, number, number];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const wrapAngle = (angle: number) => ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
function parseColor(value: string): Rgb {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!hex) return [1, 1, 1];
  const full = hex[1].length === 3 ? hex[1].replace(/./g, digit => digit + digit) : hex[1];
  return [0, 2, 4].map(index => Number.parseInt(full.slice(index, index + 2), 16) / 255) as Rgb;
}

function link(gl: WebGL2RenderingContext) {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); return null; }
    return shader;
  };
  const vertex = compile(gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let index = 0; index < count; index += 1) {
    const info = gl.getActiveUniform(program, index);
    if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

export type SideRaysHandle = { state: "live" | "static"; setLook: (look: SideRaysLook) => void; destroy: () => void };

/**
 * Mounts the effect into `host` (a canvas filling it). Returns null, leaving `host` untouched, when WebGL2 is not
 * available or the program does not build.
 */
export function mountSideRays(host: HTMLElement, look: SideRaysLook, settings: SideRaysSettings = {}): SideRaysHandle | null {
  if (typeof WebGL2RenderingContext === "undefined") return null;
  const p = {
    blend: 0.6, origin: "top-right" as Origin, speed: 2.5, intensity: 2, spread: 2, density: 5, sharpness: 0.5, tilt: 0,
    falloff: 1.6, glow: 1, saturation: 1, dust: 0, followMouse: true, mouseInfluence: 0.5, intro: true, seed: 41, ...settings,
  };
  const s = {
    blend: clamp(p.blend, 0, 1), frame: ORIGINS[p.origin] ?? ORIGINS["top-right"], speed: Math.max(0, p.speed) * 0.4,
    intensity: Math.max(0, p.intensity) * 0.75, spread: clamp(p.spread, 0.1, 8) * 0.225, density: clamp(p.density, 1, 40),
    sharpness: clamp(p.sharpness, 0, 1), tilt: (clamp(p.tilt, -180, 180) * Math.PI) / 180, falloff: clamp(p.falloff, 0.2, 6),
    glow: Math.max(0, p.glow) * 1.2, saturation: Math.max(0, p.saturation), dust: clamp(p.dust, 0, 1),
    followMouse: p.followMouse, mouseInfluence: clamp(p.mouseInfluence, 0, 1),
    colorA: [1, 1, 1] as Rgb, colorB: [1, 1, 1] as Rgb, light: false, opacity: 1,
  };
  let lookKey = "";
  /** Returns false when `next` is the look already applied. */
  const applyLook = (next: SideRaysLook) => {
    const key = JSON.stringify([next.rayColor1, next.rayColor2, Boolean(next.lightMode), next.opacity ?? 1]);
    if (key === lookKey) return false;
    lookKey = key;
    s.colorA = parseColor(next.rayColor1);
    s.colorB = parseColor(next.rayColor2);
    s.light = Boolean(next.lightMode);
    s.opacity = clamp(next.opacity ?? 1, 0, 1);
    return true;
  };
  applyLook(look);

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%";
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  } catch { gl = null; }
  const shader = gl ? link(gl) : null;
  if (!gl || !shader) {
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  const context = gl;
  host.appendChild(canvas);

  const motionQuery = typeof window.matchMedia === "function" ? window.matchMedia(REDUCED_MOTION) : null;
  let reduced = Boolean(motionQuery?.matches);
  const vao = context.createVertexArray();
  const size = { width: 1, height: 1 };
  const pointer = { x: 0, y: 0, inside: false };
  const aim = { value: 0, velocity: 0 };
  const focus = { angle: 0, strength: 0 };
  let time = p.seed;
  let reveal = p.intro && !reduced ? 0 : 1;
  let raf = 0;
  let timer: ReturnType<typeof setTimeout> | 0 = 0;
  let lastFrame: number | null = null;
  let lastDraw: number | null = null;
  let visible = true;
  let pageVisible = document.visibilityState !== "hidden";
  let lost = false;
  let destroyed = false;
  let resizePending = true;

  const applyResize = () => {
    const cssWidth = Math.max(1, host.offsetWidth);
    const cssHeight = Math.max(1, host.offsetHeight);
    // S10: never more than one sample per CSS pixel, within the original's pixel budget.
    const ratio = Math.min(window.devicePixelRatio || 1, 1, Math.sqrt(PIXEL_BUDGET / (cssWidth * cssHeight)));
    const width = Math.max(1, Math.round(cssWidth * ratio));
    const height = Math.max(1, Math.round(cssHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    size.width = cssWidth;
    size.height = cssHeight;
  };
  const pointerAngle = () => {
    let x = (pointer.x - size.width / 2) / size.height;
    let y = (size.height / 2 - pointer.y) / size.height;
    if (s.frame.flipX) x = -x;
    if (s.frame.flipY) y = -y;
    const aspect = size.width / size.height;
    const source = s.frame.side ? [aspect * 0.5 + 0.42, 0.3] : [aspect * 0.5 + 0.1, 0.62];
    const heading = s.frame.side ? 3.42 : -2.48;
    return wrapAngle(Math.atan2(y - source[1], x - source[0]) - heading - s.tilt);
  };
  const draw = () => {
    if (lost || destroyed) return;
    if (resizePending) { resizePending = false; applyResize(); }
    const u = shader.uniforms;
    context.viewport(0, 0, canvas.width, canvas.height);
    context.useProgram(shader.program);
    context.bindVertexArray(vao);
    context.uniform2f(u.uResolution, canvas.width, canvas.height);
    context.uniform1f(u.uTime, time);
    context.uniform3f(u.uColorA, ...s.colorA);
    context.uniform3f(u.uColorB, ...s.colorB);
    context.uniform1f(u.uBlend, s.blend);
    context.uniform1f(u.uIntensity, s.intensity);
    context.uniform1f(u.uSpread, s.spread);
    context.uniform1f(u.uDensity, s.density);
    context.uniform1f(u.uSharpness, s.sharpness);
    context.uniform1f(u.uFalloff, s.falloff);
    context.uniform1f(u.uGlow, s.glow);
    context.uniform1f(u.uSaturation, s.saturation);
    context.uniform1f(u.uDust, s.dust);
    context.uniform1f(u.uOpacity, s.opacity);
    context.uniform1f(u.uReveal, 1 - Math.pow(1 - reveal, 3));
    context.uniform1f(u.uLight, s.light ? 1 : 0);
    context.uniform3f(u.uFrame, s.frame.flipX, s.frame.flipY, s.frame.side);
    context.uniform1f(u.uAim, s.tilt + aim.value);
    context.uniform3f(u.uFocus, focus.angle, Math.max(0.06, s.spread * 0.25), focus.strength * 1.4);
    context.uniform1f(u.uSway, reduced ? 0 : 1);
    context.drawArrays(context.TRIANGLES, 0, 3);
  };
  // The loop only exists with motion allowed, on screen and in a visible tab.
  const canRun = () => !reduced && !lost && !destroyed && visible && pageVisible;
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
    raf = 0;
    timer = 0;
    lastFrame = null;
  };
  const request = () => { if (!raf && canRun()) raf = requestAnimationFrame(frame); };
  const later = (ms: number) => {
    if (timer || raf) return;
    timer = setTimeout(() => { timer = 0; request(); }, Math.max(0, ms));
  };
  function frame(now: number) {
    raf = 0;
    if (!canRun()) return;
    // ≤ 30 fps: a frame that comes early waits for the rest of the interval instead of drawing.
    if (lastDraw !== null && now - lastDraw < SIDE_RAYS_FRAME_MS - 2) { later(SIDE_RAYS_FRAME_MS - (now - lastDraw) - 2); return; }
    const dt = clamp(lastFrame === null ? SIDE_RAYS_FRAME_MS / 1000 : (now - lastFrame) / 1000, 0, 0.05);
    lastFrame = now;
    lastDraw = now;
    time += dt * s.speed;
    if (reveal < 1) reveal = Math.min(1, reveal + dt / 1.6);
    const tracking = s.followMouse && pointer.inside;
    const pointed = tracking ? pointerAngle() : 0;
    const target = tracking ? clamp(pointed, -s.spread, s.spread) * s.mouseInfluence : 0;
    const focusTarget = tracking ? s.mouseInfluence : 0;
    const ease = 1 - Math.exp(-dt * 6);
    if (tracking) focus.angle += (clamp(pointed - aim.value, -s.spread * 1.5, s.spread * 1.5) - focus.angle) * ease;
    focus.strength += (focusTarget - focus.strength) * ease;
    const stiffness = 18;
    const damping = 2 * Math.sqrt(stiffness);
    aim.velocity += ((target - aim.value) * stiffness - aim.velocity * damping) * dt;
    aim.value += aim.velocity * dt;
    draw();
    // Ask for the next animation frame about one 60 Hz frame before the interval ends.
    if (s.speed > 0 || reveal < 1) later(SIDE_RAYS_FRAME_MS - 12);
  }
  const wake = () => {
    if (canRun()) request();
    else stop();
  };
  /** Reduced motion: the finished, still picture (no intro, no sway, no pointer). */
  const still = () => {
    stop();
    reveal = 1;
    aim.value = 0; aim.velocity = 0; focus.strength = 0;
    draw();
  };

  const onPointerMove = (event: PointerEvent) => {
    const rect = host.getBoundingClientRect();
    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
    pointer.inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
  };
  const onLeave = () => { pointer.inside = false; };
  const onPointerUp = (event: PointerEvent) => { if (event.pointerType !== "mouse") onLeave(); };
  const onLost = (event: Event) => { event.preventDefault(); lost = true; stop(); };
  const onVisibility = () => { pageVisible = document.visibilityState !== "hidden"; wake(); };
  const onMotion = () => {
    reduced = Boolean(motionQuery?.matches);
    if (reduced) still();
    else wake();
  };
  const onResize = () => {
    // The observer's first callback (and any callback without a size change) has nothing to redraw.
    if (Math.max(1, host.offsetWidth) === size.width && Math.max(1, host.offsetHeight) === size.height && !resizePending) return;
    resizePending = true;
    // A still picture is redrawn at the new size; a running loop picks it up on its next frame.
    if (!canRun()) draw();
  };

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("pointercancel", onPointerUp, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  motionQuery?.addEventListener?.("change", onMotion);
  const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onResize);
  resizeObserver?.observe(host);
  if (!resizeObserver) window.addEventListener("resize", onResize);
  const intersection = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    wake();
  });
  intersection?.observe(host);

  if (reduced) still();
  else wake();

  return {
    state: reduced ? "static" : "live",
    setLook(next) {
      // A theme mutation that resolves to the same look (e.g. the toggle re-applying the theme) draws nothing.
      if (!applyLook(next)) return;
      // Repaint now: a still picture has no next frame to pick the colours up.
      if (!canRun()) draw();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      resizeObserver?.disconnect();
      intersection?.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      motionQuery?.removeEventListener?.("change", onMotion);
      canvas.removeEventListener("webglcontextlost", onLost);
      if (!context.isContextLost()) { context.deleteVertexArray(vao); context.deleteProgram(shader.program); }
      context.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}

/** The resolved theme as the app's pre-paint bootstrap and ThemeToggle leave it on <html>. */
function resolvedTheme(): "dark" | "light" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

type SideRaysProps = SideRaysSettings & Omit<React.HTMLAttributes<HTMLDivElement>, "children"> & {
  looks: { dark: SideRaysLook; light: SideRaysLook };
};

/**
 * Client-only decorative layer: a box (sized by the parent) with the effect's canvas. aria-hidden, no pointer events.
 * `data-state` is `live`, `static` (reduced motion) or `off` (no WebGL2: nothing is drawn).
 */
export function SideRays({ looks, className, blend, origin, speed, intensity, spread, density, sharpness, tilt, falloff, glow, saturation, dust, followMouse, mouseInfluence, intro, seed, ...rest }: SideRaysProps) {
  const host = React.useRef<HTMLDivElement>(null);
  const [state, setState] = React.useState<"off" | "live" | "static">("off");
  const looksRef = React.useRef(looks);
  looksRef.current = looks;
  const handleRef = React.useRef<SideRaysHandle | null>(null);
  const looksKey = JSON.stringify(looks);
  const settings = { blend, origin, speed, intensity, spread, density, sharpness, tilt, falloff, glow, saturation, dust, followMouse, mouseInfluence, intro, seed };
  const settingsKey = JSON.stringify(settings);

  React.useEffect(() => {
    const element = host.current;
    if (!element) return;
    const defined = Object.fromEntries(Object.entries(JSON.parse(settingsKey) as SideRaysSettings).filter(([, value]) => value !== undefined));
    const handle = mountSideRays(element, looksRef.current[resolvedTheme()], defined);
    if (!handle) { setState("off"); return; }
    handleRef.current = handle;
    setState(handle.state);
    // The theme toggle flips the class on <html>: swap the colours in place.
    const themeObserver = new MutationObserver(() => handle.setLook(looksRef.current[resolvedTheme()]));
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    return () => { themeObserver.disconnect(); handleRef.current = null; handle.destroy(); };
  }, [settingsKey]);
  // New looks (e.g. the board's phone looks after a breakpoint change) are swapped in place, like a theme change.
  React.useEffect(() => { handleRef.current?.setLook(looksRef.current[resolvedTheme()]); }, [looksKey]);

  return <div {...rest} ref={host} aria-hidden="true" data-state={state} className={cn("pointer-events-none", className)} />;
}
