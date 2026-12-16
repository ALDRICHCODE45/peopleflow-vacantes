/**
 * Hero aurora, WebGL part: one full-screen triangle, one program, no library (L18). The fragment shader is today's
 * HeroAurora shader of the former app landing (frontend/src/components/marketing/HeroAurora.tsx, deleted in T8;
 * see git history) with three changes:
 *   1. 2 noise octaves instead of 3 (L19; measured max diff 2/255);
 *   2. the light theme's CSS `filter: contrast(1.06) saturate(1.25)` is applied in the shader (the CSS filter is
 *      gone; dark had `filter: none` and stays unfiltered);
 *   3. the never-changing uniforms (speed, scale, noise, mouse influence…) are compile-time constants.
 * Output stays opaque (`alpha: false`); the host blends it with the page through CSS `mix-blend-mode`.
 */

import type { Palette } from './core';

const VERTEX = `attribute vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

const FRAGMENT = `precision highp float;
uniform float uTime; uniform vec2 uResolution;
uniform vec3 uColor1; uniform vec3 uColor2;
uniform float uBrightness; uniform float uBandHeight; uniform float uBandSpread;
uniform vec2 uMouse; uniform float uLightBlend;
#define TAU 6.28318
#define SPEED 0.5
#define SCALE 1.4
#define NOISE_FREQ 2.5
#define NOISE_AMP 1.0
#define OCTAVE_DECAY 0.1
#define LAYER_OFFSET 0.0
#define COLOR_SPEED 1.0
#define MOUSE_INFLUENCE 0.22
vec3 gradientHash(vec3 p){
  p = vec3(dot(p, vec3(127.1,311.7,234.6)), dot(p, vec3(269.5,183.3,198.3)), dot(p, vec3(169.5,283.3,156.9)));
  vec3 h = fract(sin(p) * 43758.5453123);
  float phi = acos(2.0*h.x-1.0); float theta = TAU*h.y;
  return vec3(cos(theta)*sin(phi), sin(theta)*cos(phi), cos(phi));
}
float quinticSmooth(float t){ float t2=t*t; float t3=t*t2; return 6.0*t3*t2 - 15.0*t2*t2 + 10.0*t3; }
vec3 cosineGradient(float t, vec3 a, vec3 b, vec3 c, vec3 d){ return a + b*cos(TAU*(c*t+d)); }
float perlin3D(float amplitude, float frequency, float px, float py, float pz){
  float x=px*frequency; float y=py*frequency;
  float fx=floor(x); float fy=floor(y); float fz=floor(pz);
  float cx=ceil(x); float cy=ceil(y); float cz=ceil(pz);
  vec3 g000=gradientHash(vec3(fx,fy,fz)); vec3 g100=gradientHash(vec3(cx,fy,fz));
  vec3 g010=gradientHash(vec3(fx,cy,fz)); vec3 g110=gradientHash(vec3(cx,cy,fz));
  vec3 g001=gradientHash(vec3(fx,fy,cz)); vec3 g101=gradientHash(vec3(cx,fy,cz));
  vec3 g011=gradientHash(vec3(fx,cy,cz)); vec3 g111=gradientHash(vec3(cx,cy,cz));
  float d000=dot(g000,vec3(x-fx,y-fy,pz-fz)); float d100=dot(g100,vec3(x-cx,y-fy,pz-fz));
  float d010=dot(g010,vec3(x-fx,y-cy,pz-fz)); float d110=dot(g110,vec3(x-cx,y-cy,pz-fz));
  float d001=dot(g001,vec3(x-fx,y-fy,pz-cz)); float d101=dot(g101,vec3(x-cx,y-fy,pz-cz));
  float d011=dot(g011,vec3(x-fx,y-cy,pz-cz)); float d111=dot(g111,vec3(x-cx,y-cy,pz-cz));
  float sx=quinticSmooth(x-fx); float sy=quinticSmooth(y-fy); float sz=quinticSmooth(pz-fz);
  float lx00=mix(d000,d100,sx); float lx10=mix(d010,d110,sx);
  float lx01=mix(d001,d101,sx); float lx11=mix(d011,d111,sx);
  float ly0=mix(lx00,lx10,sy); float ly1=mix(lx01,lx11,sy);
  return amplitude*mix(ly0,ly1,sz);
}
float auroraGlow(float t, vec2 shift){
  vec2 uv = gl_FragCoord.xy / uResolution.y; uv += shift;
  float noiseVal=0.0; float freq=NOISE_FREQ; float amp=NOISE_AMP; vec2 samplePos=uv*SCALE;
  for(float i=0.0;i<2.0;i+=1.0){ noiseVal+=perlin3D(amp,freq,samplePos.x,samplePos.y,t); amp*=OCTAVE_DECAY; freq*=2.0; }
  float yBand = uv.y*10.0 - uBandHeight*10.0;
  return 0.3 * max(exp(uBandSpread*(1.0-1.1*abs(noiseVal+yBand))), 0.0);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float t = SPEED*0.4*uTime;
  vec2 shift = (uMouse-0.5)*MOUSE_INFLUENCE;
  vec3 col = vec3(0.0);
  col += 0.99 * auroraGlow(t, shift) * cosineGradient(uv.x + uTime*SPEED*0.2*COLOR_SPEED, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.3,0.20,0.20)) * uColor1;
  col += 0.99 * auroraGlow(t + LAYER_OFFSET, shift) * cosineGradient(uv.x + uTime*SPEED*0.1*COLOR_SPEED, vec3(0.5), vec3(0.5), vec3(2.0,1.0,0.0), vec3(0.5,0.20,0.25)) * uColor2;
  col *= uBrightness;
  float intensity = clamp(length(col), 0.0, 1.0);
  vec2 vig = vec2((uv.x - 0.5) / 0.78, (uv.y - 0.5) / 0.70);
  float mask = 1.0 - smoothstep(0.85, 1.25, length(vig));
  float g = intensity * mask;
  vec3 outCol;
  if (uLightBlend > 0.5) {
    vec3 hue = col / max(intensity, 1e-4);
    outCol = clamp(mix(vec3(1.0), hue, g), 0.0, 1.0);
    /* Former CSS filter, same order: contrast(1.06) then saturate(1.25) (sRGB, as Chromium applies it). */
    outCol = clamp((outCol - 0.5) * 1.06 + 0.5, 0.0, 1.0);
    float luma = dot(outCol, vec3(0.213, 0.715, 0.072));
    outCol = clamp(luma + 1.25 * (outCol - luma), 0.0, 1.0);
  } else {
    outCol = col * mask;
  }
  gl_FragColor = vec4(outCol, 1.0);
}`;

/** Context attributes of L18: opaque, no AA/depth/stencil, low power, and no software/blocklisted GPU. */
export const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: 'low-power',
  failIfMajorPerformanceCaveat: true,
};

export interface FrameParams {
  timeS: number;
  mouse: [number, number];
  palette: Palette;
  light: boolean;
}

export interface AuroraGL {
  readonly gl: WebGLRenderingContext;
  /** Resize the drawing buffer (CSS size is untouched). */
  setSize(width: number, height: number): void;
  draw(frame: FrameParams): void;
  /**
   * Startup probe: draw one frame and wait for it with a 1-pixel readPixels; returns the elapsed ms. Only used a few
   * times right after context creation (it stalls the pipeline by design).
   */
  probeFrame(frame: FrameParams): number;
  /** Free the program and buffer, then release the context. */
  destroy(): void;
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/** Null when WebGL is unavailable, blocked by `failIfMajorPerformanceCaveat`, or the program fails to build. */
export function createAuroraGL(
  canvas: HTMLCanvasElement,
  attributes: WebGLContextAttributes = CONTEXT_ATTRIBUTES,
): AuroraGL | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', attributes);
  } catch {
    return null;
  }
  if (!gl) return null;
  const ctx = gl;
  const release = () => ctx.getExtension('WEBGL_lose_context')?.loseContext();

  const vs = compile(ctx, ctx.VERTEX_SHADER, VERTEX);
  const fs = compile(ctx, ctx.FRAGMENT_SHADER, FRAGMENT);
  const program = ctx.createProgram();
  if (!vs || !fs || !program) {
    release();
    return null;
  }
  ctx.attachShader(program, vs);
  ctx.attachShader(program, fs);
  ctx.linkProgram(program);
  ctx.deleteShader(vs);
  ctx.deleteShader(fs);
  if (!ctx.getProgramParameter(program, ctx.LINK_STATUS)) {
    ctx.deleteProgram(program);
    release();
    return null;
  }
  ctx.useProgram(program);

  // One triangle covering clip space.
  const buffer = ctx.createBuffer();
  ctx.bindBuffer(ctx.ARRAY_BUFFER, buffer);
  ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
  const position = ctx.getAttribLocation(program, 'aPosition');
  ctx.enableVertexAttribArray(position);
  ctx.vertexAttribPointer(position, 2, ctx.FLOAT, false, 0, 0);

  const u = (name: string) => ctx.getUniformLocation(program, name);
  const uTime = u('uTime');
  const uResolution = u('uResolution');
  const uColor1 = u('uColor1');
  const uColor2 = u('uColor2');
  const uBrightness = u('uBrightness');
  const uBandHeight = u('uBandHeight');
  const uBandSpread = u('uBandSpread');
  const uMouse = u('uMouse');
  const uLightBlend = u('uLightBlend');

  const pixel = new Uint8Array(4);
  const draw = ({ timeS, mouse, palette, light }: FrameParams) => {
    ctx.uniform1f(uTime, timeS);
    ctx.uniform2f(uMouse, mouse[0], mouse[1]);
    ctx.uniform3fv(uColor1, palette.color1);
    ctx.uniform3fv(uColor2, palette.color2);
    ctx.uniform1f(uBrightness, palette.brightness);
    ctx.uniform1f(uBandHeight, palette.bandHeight);
    ctx.uniform1f(uBandSpread, palette.bandSpread);
    ctx.uniform1f(uLightBlend, light ? 1 : 0);
    ctx.drawArrays(ctx.TRIANGLES, 0, 3);
  };

  return {
    gl: ctx,
    setSize(width, height) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      ctx.viewport(0, 0, width, height);
      ctx.uniform2f(uResolution, width, height);
    },
    draw,
    probeFrame(frame) {
      const start = performance.now();
      draw(frame);
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel);
      return performance.now() - start;
    },
    destroy() {
      if (!ctx.isContextLost()) {
        ctx.deleteBuffer(buffer);
        ctx.deleteProgram(program);
      }
      release();
    },
  };
}
