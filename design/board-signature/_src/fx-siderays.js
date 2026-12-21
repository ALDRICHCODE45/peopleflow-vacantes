/* Side Rays: plain-JS port of React Bits «SideRays» (github.com/DavidHDev/react-bits,
   src/content/Backgrounds/SideRays/SideRays.jsx, MIT + Commons Clause; © David Haz). Shader, settings mapping, pointer
   spring, intro reveal, pause rules and pixel budget unchanged; only the React wrapper is replaced by a mount function.
   Props come from the host's data-props (JSON); defaults are the component's. */
(function () {
  var PIXEL_BUDGET = 2.4e6;
  var TAU = Math.PI * 2;
  var ORIGINS = {
    'top-right': { flipX: 0, flipY: 0, side: 0 },
    'top-left': { flipX: 1, flipY: 0, side: 0 },
    'bottom-right': { flipX: 0, flipY: 1, side: 0 },
    'bottom-left': { flipX: 1, flipY: 1, side: 0 },
    right: { flipX: 0, flipY: 0, side: 1 },
    left: { flipX: 1, flipY: 0, side: 1 }
  };
  var VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;
  var FRAGMENT = `#version 300 es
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

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var wrapAngle = function (a) { return ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI; };
  var parseColor = function (value) {
    var text = String(value || '').trim();
    var hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
    if (hex) {
      var full = hex[1].length === 3 ? hex[1].replace(/./g, function (d) { return d + d; }) : hex[1];
      return [0, 2, 4].map(function (i) { return parseInt(full.slice(i, i + 2), 16) / 255; });
    }
    return [1, 1, 1];
  };
  var geometryFor = function (frame, aspect) {
    return { source: frame.side ? [aspect * 0.5 + 0.42, 0.3] : [aspect * 0.5 + 0.1, 0.62], heading: frame.side ? 3.42 : -2.48 };
  };
  var link = function (gl) {
    var sh = function (type, src) {
      var s = gl.createShader(type); if (!s) return null;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null; }
      return s;
    };
    var v = sh(gl.VERTEX_SHADER, VERTEX), f = sh(gl.FRAGMENT_SHADER, FRAGMENT);
    var program = v && f ? gl.createProgram() : null;
    if (!v || !f || !program) return null;
    gl.attachShader(program, v); gl.attachShader(program, f); gl.linkProgram(program);
    gl.deleteShader(v); gl.deleteShader(f);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
    var uniforms = {};
    var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < count; i++) { var info = gl.getActiveUniform(program, i); if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name); }
    return { program: program, uniforms: uniforms };
  };

  window.PFXSideRays = function (host) {
    var p = Object.assign({
      rayColor1: '#FFC46B', rayColor2: '#96c8ff', blend: 0.6, origin: 'top-right', speed: 2.5, intensity: 2, spread: 2,
      density: 5, sharpness: 0.5, tilt: 0, falloff: 1.6, glow: 1, saturation: 1, dust: 0, followMouse: true,
      mouseInfluence: 0.5, intro: true, lightMode: false, opacity: 1, maxDevicePixelRatio: 2
    }, JSON.parse(host.dataset.props || '{}'));
    var s = {
      colorA: parseColor(p.rayColor1), colorB: parseColor(p.rayColor2), blend: clamp(p.blend, 0, 1),
      frame: ORIGINS[p.origin] || ORIGINS['top-right'], speed: Math.max(0, p.speed) * 0.4,
      intensity: Math.max(0, p.intensity) * 0.75, spread: clamp(p.spread, 0.1, 8) * 0.225, density: clamp(p.density, 1, 40),
      sharpness: clamp(p.sharpness, 0, 1), tilt: (clamp(p.tilt, -180, 180) * Math.PI) / 180, falloff: clamp(p.falloff, 0.2, 6),
      glow: Math.max(0, p.glow) * 1.2, saturation: Math.max(0, p.saturation), dust: clamp(p.dust, 0, 1),
      followMouse: p.followMouse, mouseInfluence: clamp(p.mouseInfluence, 0, 1), intro: p.intro, light: p.lightMode,
      opacity: clamp(p.opacity, 0, 1), maxRatio: clamp(p.maxDevicePixelRatio, 0.5, 3)
    };
    var api = { kind: 'side-rays', bench: function () { return null; }, destroy: function () {} };
    var canvas = document.createElement('canvas');
    canvas.className = 'side-rays__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    var gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    var shader = gl ? link(gl) : null;
    if (!gl || !shader) { canvas.remove(); host.dataset.state = 'off (sin WebGL2)'; return api; }

    var reduced = PFX.reduced();
    var vao = gl.createVertexArray();
    var size = { width: 1, height: 1 };
    var pointer = { x: 0, y: 0, inside: false };
    var aim = { value: 0, velocity: 0 };
    var focus = { angle: 0, strength: 0 };
    var time = Number(host.dataset.seed || Math.random() * 100);
    var reveal = s.intro && !reduced ? 0 : 1;
    var raf = 0, last = 0, visible = true, pageVisible = document.visibilityState !== 'hidden', lost = false, resizePending = false;
    host.dataset.state = reduced ? 'static (movimiento reducido)' : 'live';

    var applyResize = function () {
      var cssWidth = Math.max(1, host.offsetWidth), cssHeight = Math.max(1, host.offsetHeight);
      var ratio = Math.min(window.devicePixelRatio || 1, s.maxRatio, Math.sqrt(PIXEL_BUDGET / (cssWidth * cssHeight)));
      var width = Math.max(1, Math.round(cssWidth * ratio)), height = Math.max(1, Math.round(cssHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      size.width = cssWidth; size.height = cssHeight;
    };
    var pointerAngle = function () {
      var x = (pointer.x - size.width / 2) / size.height;
      var y = (size.height / 2 - pointer.y) / size.height;
      if (s.frame.flipX) x = -x;
      if (s.frame.flipY) y = -y;
      var g = geometryFor(s.frame, size.width / size.height);
      return wrapAngle(Math.atan2(y - g.source[1], x - g.source[0]) - g.heading - s.tilt);
    };
    var draw = function () {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(shader.program);
      gl.bindVertexArray(vao);
      var u = shader.uniforms;
      gl.uniform2f(u.uResolution, canvas.width, canvas.height);
      gl.uniform1f(u.uTime, time);
      gl.uniform3f(u.uColorA, s.colorA[0], s.colorA[1], s.colorA[2]);
      gl.uniform3f(u.uColorB, s.colorB[0], s.colorB[1], s.colorB[2]);
      gl.uniform1f(u.uBlend, s.blend);
      gl.uniform1f(u.uIntensity, s.intensity);
      gl.uniform1f(u.uSpread, s.spread);
      gl.uniform1f(u.uDensity, s.density);
      gl.uniform1f(u.uSharpness, s.sharpness);
      gl.uniform1f(u.uFalloff, s.falloff);
      gl.uniform1f(u.uGlow, s.glow);
      gl.uniform1f(u.uSaturation, s.saturation);
      gl.uniform1f(u.uDust, s.dust);
      gl.uniform1f(u.uOpacity, s.opacity);
      gl.uniform1f(u.uReveal, 1 - Math.pow(1 - reveal, 3));
      gl.uniform1f(u.uLight, s.light ? 1 : 0);
      gl.uniform3f(u.uFrame, s.frame.flipX, s.frame.flipY, s.frame.side);
      gl.uniform1f(u.uAim, s.tilt + aim.value);
      gl.uniform3f(u.uFocus, focus.angle, Math.max(0.06, s.spread * 0.25), focus.strength * 1.4);
      gl.uniform1f(u.uSway, reduced ? 0 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    var frame = function (now) {
      raf = 0;
      if (resizePending) { resizePending = false; applyResize(); }
      if (lost) return;
      var dt = clamp((now - last) / 1000 || 0, 0, 0.05);
      last = Math.max(last, now);
      time += dt * s.speed * (reduced ? 0.3 : 1);
      if (reveal < 1) reveal = Math.min(1, reveal + dt / 1.6);
      var tracking = s.followMouse && pointer.inside && !reduced;
      var pointed = tracking ? pointerAngle() : 0;
      var target = tracking ? clamp(pointed, -s.spread, s.spread) * s.mouseInfluence : 0;
      var focusTarget = tracking ? s.mouseInfluence : 0;
      var ease = 1 - Math.exp(-dt * 6);
      if (tracking) focus.angle += (clamp(pointed - aim.value, -s.spread * 1.5, s.spread * 1.5) - focus.angle) * ease;
      focus.strength += (focusTarget - focus.strength) * ease;
      var stiffness = 18, dampingK = 2 * Math.sqrt(stiffness);
      aim.velocity += ((target - aim.value) * stiffness - aim.velocity * dampingK) * dt;
      aim.value += aim.velocity * dt;
      draw();
      var settling = Math.abs(target - aim.value) > 1e-4 || Math.abs(aim.velocity) > 1e-4 || Math.abs(focusTarget - focus.strength) > 1e-3;
      var busy = (s.speed > 0 && !reduced) || reveal < 1 || settling;
      if (busy && visible && pageVisible) raf = requestAnimationFrame(frame);
    };
    var wake = function () {
      if (raf || lost || !visible || !pageVisible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    var resize = function () { resizePending = true; wake(); };
    var onPointerMove = function (e) {
      var r = host.getBoundingClientRect();
      pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top;
      pointer.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      wake();
    };
    var onLeave = function () { pointer.inside = false; wake(); };
    var onPointerUp = function (e) { if (e.pointerType !== 'mouse') onLeave(); };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    var onLost = function (e) { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; host.dataset.state = 'off (contexto perdido)'; };
    canvas.addEventListener('webglcontextlost', onLost);
    var ro = new ResizeObserver(function () { resize(); });
    ro.observe(host);
    var io = new IntersectionObserver(function (entries) { visible = entries.some(function (x) { return x.isIntersecting; }); wake(); });
    io.observe(host);
    var onVis = function () { pageVisible = document.visibilityState !== 'hidden'; wake(); };
    document.addEventListener('visibilitychange', onVis);
    resize();

    api.bench = function (n) {
      var px = new Uint8Array(4), xs = [];
      applyResize();
      for (var i = 0; i < (n || 12); i++) { var t0 = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); xs.push(performance.now() - t0); }
      xs = xs.slice(1).sort(function (a, b) { return a - b; });
      return { ms: Math.round(xs[xs.length >> 1] * 100) / 100, buffer: canvas.width + 'x' + canvas.height };
    };
    api.destroy = function () {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('webglcontextlost', onLost);
      if (!gl.isContextLost()) { gl.deleteVertexArray(vao); gl.deleteProgram(shader.program); }
      var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
      canvas.remove();
    };
    return api;
  };
})();
