/* Web Threads: plain-JS port of React Bits «WebThreads» (github.com/DavidHDev/react-bits,
   src/content/Backgrounds/WebThreads/WebThreads.jsx, MIT + Commons Clause; © David Haz). Shader, settings mapping,
   intro, focus (nearest thread lights up), click surges, quiet-frame rule and DPR unchanged; only the React wrapper is
   replaced by a mount function. Props come from the host's data-props (JSON); defaults are the component's. */
(function () {
  var MAX_THREADS = 24, MAX_COLORS = 6, MAX_SURGES = 3, SURGE_SECONDS = 1.6, SURGE_STAGGER = 0.05, STROKE_SECONDS = 1.25;
  var TAU = Math.PI * 2;
  var VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;
  var FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPhase;
uniform float uClock;
uniform int uCount;
uniform float uFrequency;
uniform float uSpread;
uniform float uTaper;
uniform float uPosition;
uniform float uPinch;
uniform float uNodes;
uniform vec2 uAngle;
uniform float uGlow;
uniform float uFalloff;
uniform float uThickness;
uniform float uBrightness;
uniform float uOpacity;
uniform float uMirror;
uniform float uShimmer;
uniform float uDepth;
uniform float uPulses;
uniform float uFade;
uniform float uGrain;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uColorCount;
uniform vec3 uCore;
uniform vec3 uBackground;
uniform float uOpaque;
uniform float uLight;
uniform vec4 uIntro;
uniform float uFocus[${MAX_THREADS}];
uniform vec2 uFocusState;
uniform vec4 uSurges[${MAX_SURGES}];
out vec4 outColor;

const float PI = 3.14159265;
const float TAU = 6.28318530;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float easeInOut(float t) {
  return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
}

vec3 palette(float t) {
  if (uColorCount <= 1) return uColors[0];
  float scaled = clamp(t, 0.0, 1.0) * float(uColorCount - 1);
  int index = int(min(floor(scaled), float(uColorCount - 2)));
  return mix(uColors[index], uColors[index + 1], scaled - float(index));
}

vec2 envelope(float x) {
  float dx = x - uPinch;
  if (uNodes <= 1.0) return vec2(uSpread * abs(dx), uSpread * sign(dx));
  float k = PI * uNodes;
  float c = cos(k * (dx + 0.5));
  return vec2(uSpread * 0.5 * abs(c), -uSpread * 0.5 * k * sin(k * (dx + 0.5)) * sign(c));
}

vec2 space(vec2 p, float aspect) {
  vec2 q = (p - 0.5) * vec2(aspect, 1.0);
  q = vec2(q.x * uAngle.x + q.y * uAngle.y, -q.x * uAngle.y + q.y * uAngle.x);
  return vec2(q.x / aspect + 0.5, q.y + 0.5);
}

float hubAt(float x) {
  if (uNodes <= 1.0) return uPinch;
  float spacing = 1.0 / uNodes;
  return uPinch - 0.5 + (floor((x - uPinch + 0.5) / spacing) + 0.5) * spacing;
}

vec3 thread(float x, float i, float n) {
  float lane = uNodes <= 1.0 ? x - uPinch : (x - uPinch + 0.5) * uNodes - 0.5;
  float side = uMirror > 0.5 ? (mod(floor(lane), 2.0) < 0.5 ? -1.0 : 1.0) : 1.0;
  vec2 env = envelope(x);
  float amp = 1.0 + i * uTaper;
  float shimmer = uShimmer > 0.5 ? sin(uClock * 1.7 + i * 1.3) * 0.35 : 0.0;
  float angle = x * uFrequency + (uPhase + i * TAU / max(n, 1.0)) * side + shimmer;
  float wave = sin(angle);
  float y = uPosition - env.x * amp * wave;
  float slope = -(env.y * amp * wave + env.x * amp * cos(angle) * uFrequency);
  return vec3(y, slope, angle);
}

void main() {
  vec2 p = gl_FragCoord.xy / uResolution;
  float aspect = uResolution.x / uResolution.y;
  vec2 s = space(p, aspect);
  float x = s.x;
  float y = s.y;
  float n = float(uCount);
  float pixel = 1.0 / uResolution.y;
  float hub = hubAt(x);
  float presence = uFocusState.x;
  float settle = uFocusState.y;

  vec3 color = vec3(0.0);
  float energy = 0.0;
  float ink = 0.0;
  vec3 inkColor = vec3(0.0);

  for (int idx = 0; idx < ${MAX_THREADS}; idx++) {
    if (idx >= uCount) break;
    float i = float(idx);
    float ci = n > 1.0 ? i / (n - 1.0) : 0.0;

    float head = 2.0;
    float bead = 0.0;
    float born = 1.0;
    if (uIntro.w > 0.5) {
      float progress = clamp((uIntro.x - i * uIntro.y) / uIntro.z, 0.0, 1.0);
      head = mix(-0.06, 1.06, easeInOut(progress));
      bead = sin(PI * progress);
      born = progress > 0.0 ? smoothstep(-0.05, 0.03, head) : 0.0;
    }
    if (born <= 0.0) continue;

    bool tip = x > head;
    vec3 lead = bead > 0.0 || tip ? thread(head, i, n) : vec3(0.0);
    vec3 t = tip ? lead : thread(x, i, n);

    float focus = uFocus[idx];
    float spot = tip ? head : x;
    float twist = uDepth * smoothstep(0.0, 0.07, abs(spot - hubAt(spot)));
    float depth = 0.5 + 0.5 * cos(t.z);
    float front = mix(1.0, 0.3 + 0.7 * depth, twist);
    float width = uThickness * mix(1.0, 0.55 + 0.7 * depth, twist) * (1.0 + 0.3 * focus * presence);

    float d;
    if (tip) {
      float back = head - 0.02;
      vec2 a = vec2(back * aspect, thread(back, i, n).x);
      vec2 b = vec2(head * aspect, lead.x);
      vec2 pa = vec2(x * aspect, y) - a;
      vec2 ba = b - a;
      d = length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0));
    } else {
      float bend = t.y * smoothstep(0.0, 0.04, abs(x - hub));
      d = abs(y - t.x) / sqrt(1.0 + bend * bend / (aspect * aspect));
    }
    float g = uGlow / pow(max(d / width, pixel * 0.35), uFalloff) * front * born;
    float onLine = exp(-d / (width * 0.012));

    if (bead > 0.0) {
      vec2 near = vec2((x - head) * aspect, y - lead.x);
      g *= 1.0 + bead * 1.6 * exp(-dot(near, near) / 0.0025);
    }

    float light = 0.0;
    for (int k = 0; k < ${MAX_SURGES}; k++) {
      vec4 surge = uSurges[k];
      if (surge.w <= 0.0) continue;
      float progress = clamp((surge.y - i * ${SURGE_STAGGER.toFixed(3)}) / ${SURGE_SECONDS.toFixed(2)}, 0.0, 1.0);
      if (progress <= 0.0 || progress >= 1.0) continue;
      float lead = mix(surge.x, surge.z > 0.0 ? 1.12 : -0.12, easeInOut(progress));
      float along = (x - lead) * surge.z * aspect;
      float trail = along < 0.0 ? exp(along / 0.24) : exp(-along * along / 0.0009);
      light += trail * sin(PI * progress);
    }
    g *= 1.0 + light * (0.12 + 2.8 * onLine);

    if (uPulses > 0.0) {
      float travel = abs(x - hub);
      float pulse = pow(0.5 + 0.5 * sin(travel * 16.0 + uClock * 2.2 + i * 1.9), 24.0);
      g *= 1.0 + uPulses * 5.0 * pulse * onLine;
    }

    float sheen = pow(0.5 + 0.5 * sin(abs(x - hub) * 11.0 + uClock * 1.4), 10.0);
    float lift = focus * presence;
    g *= (1.0 - settle * (1.0 - focus)) * (1.0 + lift * (0.9 + 1.4 * sheen * onLine));

    vec3 tint = mix(palette(ci), uCore, 0.3 * lift);
    color += g * tint;
    energy += g;
    float stroke = smoothstep(0.45, 1.3, g);
    inkColor += tint * stroke;
    ink += stroke;
  }

  float fade = 1.0;
  if (uFade > 0.0) {
    float edge = min(x, 1.0 - x);
    float f = clamp(edge / max(uFade * 0.5, 0.001), 0.0, 1.0);
    fade = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  }
  float core = smoothstep(0.5, 2.2, energy);
  color = mix(color, uCore * energy, core * 0.5);
  color *= uBrightness * fade;
  float alpha = clamp(energy * fade, 0.0, 1.0) * uOpacity;
  float grain = (hash(gl_FragCoord.xy + fract(uClock) * 97.0) - 0.5) * uGrain;

  if (uLight < 0.5) {
    vec3 rgb = max(color * alpha * (1.0 + grain * 2.0), 0.0);
    if (uOpaque > 0.5) {
      outColor = vec4(min(uBackground * (1.0 - alpha) + rgb, 1.0), 1.0);
    } else {
      outColor = vec4(rgb, alpha);
    }
  } else {
    ink *= fade;
    vec3 hue = ink > 0.0001 ? inkColor / ink : palette(0.5);
    float body = clamp(ink, 0.0, 1.0);
    float haze = clamp(1.0 - exp(-energy * fade * 0.3), 0.0, 1.0) * 0.12;
    float focal = smoothstep(2.0, 9.0, energy * fade) * 0.25;
    float cover = clamp((body * 0.9 + (haze + focal) * (1.0 - body)) * (1.0 + grain * 2.0), 0.0, 0.95) * uOpacity;
    vec3 stroke = hue;
    if (uOpaque > 0.5) {
      outColor = vec4(mix(uBackground, stroke, cover), 1.0);
    } else {
      outColor = vec4(stroke * cover, cover);
    }
  }
}`;

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var mod = function (v, b) { return ((v % b) + b) % b; };
  var probe = null;
  var parseColor = function (value, fallback) {
    if (value === 'transparent') return null;
    if (!probe) probe = document.createElement('canvas').getContext('2d');
    if (!probe) return fallback;
    probe.fillStyle = '#000000';
    probe.fillStyle = value;
    var text = probe.fillStyle;
    if (text.charAt(0) === '#') { var h = parseInt(text.slice(1), 16); return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }
    var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(text);
    if (!m) return fallback;
    if (m[4] !== undefined && Number(m[4]) === 0) return null;
    return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  };
  var staggerFor = function (count) { return Math.min(0.12, 0.9 / Math.max(count - 1, 1)); };
  var toThreadSpace = function (point, aspect, angle) {
    var qx = (point[0] - 0.5) * aspect, qy = 0.5 - point[1], c = Math.cos(angle), sn = Math.sin(angle);
    return [(qx * c + qy * sn) / aspect + 0.5, -qx * sn + qy * c + 0.5];
  };
  var threadY = function (s, x, index, phase, clock) {
    var lane = s.nodes <= 1 ? x - s.pinch : (x - s.pinch + 0.5) * s.nodes - 0.5;
    var side = s.mirror ? (mod(Math.floor(lane), 2) < 0.5 ? -1 : 1) : 1;
    var dx = x - s.pinch;
    var env = s.nodes <= 1 ? s.spread * Math.abs(dx) : s.spread * 0.5 * Math.abs(Math.cos(Math.PI * s.nodes * (dx + 0.5)));
    var shimmer = s.shimmer ? Math.sin(clock * 1.7 + index * 1.3) * 0.35 : 0;
    var angle = x * s.frequency + (phase + (index * TAU) / Math.max(s.count, 1)) * side + shimmer;
    return s.position - env * (1 + index * s.taper) * Math.sin(angle);
  };
  var compile = function (gl, type, src) {
    var sh = gl.createShader(type); if (!sh) return null;
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
    return sh;
  };

  window.PFXWebThreads = function (host) {
    var p = Object.assign({
      colors: ['#5227FF', '#FF9FFC'], coreColor: '#FFFFFF', backgroundColor: 'transparent', lightMode: false, threadCount: 6,
      speed: 0.2, frequency: 5, spread: 0.18, taper: 1, position: 0.5, pinch: 0.5, nodes: 1, angle: 0, glow: 0.02,
      falloff: 0.6, thickness: 1.1, brightness: 0.6, opacity: 1, depth: 0, pulses: 0, mirror: true, shimmer: false, fade: 0,
      grain: 0.05, intro: true, mouseInteraction: true, mouseStrength: 0.5, pulseOnClick: true, paused: false, dpr: 2
    }, JSON.parse(host.dataset.props || '{}'));
    var palette = p.colors.slice(0, MAX_COLORS).map(function (v) { return parseColor(v, [1, 1, 1]) || [1, 1, 1]; });
    var s = {
      palette: palette.length ? palette : [[1, 1, 1]], core: parseColor(p.coreColor, [1, 1, 1]) || [1, 1, 1],
      paper: parseColor(p.backgroundColor, null), lightMode: p.lightMode, count: clamp(Math.round(p.threadCount), 1, MAX_THREADS),
      speed: p.speed, frequency: p.frequency, spread: p.spread, taper: p.taper, position: p.position, pinch: p.pinch,
      nodes: clamp(Math.round(p.nodes), 1, 6), angle: (p.angle * Math.PI) / 180, glow: Math.max(0, p.glow),
      falloff: Math.max(0.05, p.falloff), thickness: Math.max(0.05, p.thickness), brightness: Math.max(0, p.brightness),
      opacity: clamp(p.opacity, 0, 1), depth: clamp(p.depth, 0, 1), pulses: Math.max(0, p.pulses), mirror: p.mirror,
      shimmer: p.shimmer, fade: clamp(p.fade, 0, 1), grain: typeof p.grain === 'number' ? Math.max(0, p.grain) : p.grain ? 0.05 : 0,
      intro: p.intro, mouseInteraction: p.mouseInteraction, mouseStrength: clamp(p.mouseStrength, 0, 1),
      pulseOnClick: p.pulseOnClick, paused: p.paused, dpr: Math.max(0.5, p.dpr)
    };
    var api = { kind: 'web-threads', bench: function () { return null; }, destroy: function () {} };
    var canvas = document.createElement('canvas');
    canvas.className = 'web-threads-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    var gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) { canvas.remove(); host.dataset.state = 'off (sin WebGL2)'; return api; }
    var vertex = compile(gl, gl.VERTEX_SHADER, VERTEX), fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT), program = gl.createProgram();
    if (!vertex || !fragment || !program) { canvas.remove(); host.dataset.state = 'off (shader)'; return api; }
    gl.attachShader(program, vertex); gl.attachShader(program, fragment);
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
    gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); canvas.remove(); host.dataset.state = 'off (link)'; return api; }
    var u = {};
    ['uResolution', 'uPhase', 'uClock', 'uCount', 'uFrequency', 'uSpread', 'uTaper', 'uPosition', 'uPinch', 'uNodes', 'uAngle',
      'uGlow', 'uFalloff', 'uThickness', 'uBrightness', 'uOpacity', 'uMirror', 'uShimmer', 'uDepth', 'uPulses', 'uFade', 'uGrain',
      'uColors', 'uColorCount', 'uCore', 'uBackground', 'uOpaque', 'uLight', 'uIntro', 'uFocus', 'uFocusState', 'uSurges'
    ].forEach(function (n) { u[n] = gl.getUniformLocation(program, n); });
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(program);

    var colorData = new Float32Array(MAX_COLORS * 3), surgeData = new Float32Array(MAX_SURGES * 4), focus = new Float32Array(MAX_THREADS);
    var st = { width: 1, height: 1, phase: Number(host.dataset.seed || 0), clock: 0, last: 0, raf: 0, visible: false, introAt: -1, pointer: [0.5, 0.5], inside: false, presence: 0, settle: 0, target: -1, surges: [], quiet: 0, seen: false };
    var reducedNow = function () { return PFX.reduced(); };
    host.dataset.state = reducedNow() ? 'static (movimiento reducido)' : 'live';

    var resize = function () {
      var ratio = Math.min(window.devicePixelRatio || 1, s.dpr);
      var width = Math.max(1, Math.round(host.clientWidth * ratio)), height = Math.max(1, Math.round(host.clientHeight * ratio));
      if (width === st.width && height === st.height) return;
      st.quiet = 0; st.width = width; st.height = height; canvas.width = width; canvas.height = height;
    };
    var introLength = function () { return (s.count - 1) * staggerFor(s.count) + STROKE_SECONDS; };
    var updateFocus = function (dt, reduced) {
      var wanted = s.mouseInteraction && st.inside;
      if (wanted) {
        var aspect = st.width / Math.max(st.height, 1);
        var c = toThreadSpace(st.pointer, aspect, s.angle);
        var best = -1, bestDistance = Infinity;
        for (var i = 0; i < s.count; i++) {
          var dist = Math.abs(threadY(s, c[0], i, st.phase, reduced ? 0 : st.clock) - c[1]);
          var reach = i === st.target ? 0.11 : 0.085;
          if (dist < reach && dist < bestDistance) { best = i; bestDistance = dist; }
        }
        st.target = best;
      } else st.target = -1;
      var ease = 1 - Math.exp(-dt / 0.22), strongest = 0;
      for (var j = 0; j < MAX_THREADS; j++) { focus[j] += ((j === st.target ? 1 : 0) - focus[j]) * ease; strongest = Math.max(strongest, focus[j]); }
      st.presence += ((wanted ? 1 : 0) - st.presence) * (1 - Math.exp(-dt / 0.3));
      var settleGoal = s.mouseStrength * 0.65 * strongest * st.presence;
      st.settle += (settleGoal - st.settle) * (1 - Math.exp(-dt / 0.3));
      return strongest > 0.002 || st.presence > 0.002 || st.settle > 0.002;
    };
    var render = function (reduced) {
      var introClock = st.introAt < 0 ? 0 : st.clock - st.introAt;
      var introRunning = s.intro && !reduced && introClock < introLength();
      gl.viewport(0, 0, st.width, st.height);
      gl.uniform2f(u.uResolution, st.width, st.height);
      gl.uniform1f(u.uPhase, st.phase);
      gl.uniform1f(u.uClock, reduced ? 0 : st.clock);
      gl.uniform1i(u.uCount, s.count);
      gl.uniform1f(u.uFrequency, s.frequency);
      gl.uniform1f(u.uSpread, s.spread);
      gl.uniform1f(u.uTaper, s.taper);
      gl.uniform1f(u.uPosition, s.position);
      gl.uniform1f(u.uPinch, s.pinch);
      gl.uniform1f(u.uNodes, s.nodes);
      gl.uniform2f(u.uAngle, Math.cos(s.angle), Math.sin(s.angle));
      gl.uniform1f(u.uGlow, s.glow * Math.sqrt(6 / Math.max(s.count, 6)));
      gl.uniform1f(u.uFalloff, s.falloff);
      gl.uniform1f(u.uThickness, s.thickness);
      gl.uniform1f(u.uBrightness, s.brightness);
      gl.uniform1f(u.uOpacity, s.opacity);
      gl.uniform1f(u.uMirror, s.mirror ? 1 : 0);
      gl.uniform1f(u.uShimmer, s.shimmer && !reduced ? 1 : 0);
      gl.uniform1f(u.uDepth, s.depth);
      gl.uniform1f(u.uPulses, s.pulses);
      gl.uniform1f(u.uFade, s.fade);
      gl.uniform1f(u.uGrain, s.grain);
      colorData.fill(0);
      s.palette.slice(0, MAX_COLORS).forEach(function (rgb, i) { colorData.set(rgb, i * 3); });
      gl.uniform3fv(u.uColors, colorData);
      gl.uniform1i(u.uColorCount, Math.min(s.palette.length, MAX_COLORS));
      gl.uniform3f(u.uCore, s.core[0], s.core[1], s.core[2]);
      var paper = s.paper || [0, 0, 0];
      gl.uniform3f(u.uBackground, paper[0], paper[1], paper[2]);
      gl.uniform1f(u.uOpaque, s.paper ? 1 : 0);
      gl.uniform1f(u.uLight, s.lightMode ? 1 : 0);
      gl.uniform4f(u.uIntro, introClock, staggerFor(s.count), STROKE_SECONDS, introRunning ? 1 : 0);
      gl.uniform1fv(u.uFocus, focus);
      gl.uniform2f(u.uFocusState, st.presence * (0.4 + 0.6 * s.mouseStrength), st.settle);
      surgeData.fill(0);
      st.surges.slice(-MAX_SURGES).forEach(function (sg, i) { surgeData.set([sg.x, st.clock - sg.at, sg.direction, 1], i * 4); });
      gl.uniform4fv(u.uSurges, surgeData);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    var tick = function (now) {
      st.raf = requestAnimationFrame(tick);
      if (!st.visible || document.hidden) { st.last = now; return; }
      var dt = st.last ? Math.min((now - st.last) / 1000, 0.1) : 1 / 60;
      st.last = now;
      var reduced = reducedNow();
      st.clock += dt;
      if (st.introAt < 0) st.introAt = st.clock;
      if (!s.paused && !reduced) st.phase += dt * s.speed;
      var focusing = updateFocus(dt, reduced);
      st.surges = st.surges.filter(function (sg) { return st.clock - sg.at < SURGE_SECONDS + (s.count - 1) * SURGE_STAGGER; });
      var still = s.paused || reduced;
      var transient = st.surges.length > 0 || (s.intro && !reduced && st.clock - st.introAt < introLength()) || focusing;
      if (!st.seen || transient || !still) st.quiet = 0; else st.quiet += 1;
      st.seen = true;
      if (st.quiet > 3) return;
      resize();
      render(reduced);
    };
    var local = function (e) {
      var r = host.getBoundingClientRect();
      return { x: (e.clientX - r.left) / Math.max(r.width, 1), y: (e.clientY - r.top) / Math.max(r.height, 1), inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom };
    };
    /* Artboard change: with reduced motion the pointer does not light threads (the original keeps that fade). */
    var onMove = function (e) { if (reducedNow()) { st.inside = false; return; } var pt = local(e); st.inside = pt.inside; if (pt.inside) st.pointer = [pt.x, pt.y]; };
    var onLeave = function () { st.inside = false; };
    var onDown = function (e) {
      if (!s.pulseOnClick || e.button !== 0 || reducedNow()) return;
      if (e.target instanceof Element && e.target.closest('a, button, input, textarea, select, label, [role="button"]')) return;
      var pt = local(e);
      if (!pt.inside) return;
      var aspect = st.width / Math.max(st.height, 1);
      var x = toThreadSpace([pt.x, pt.y], aspect, s.angle)[0];
      st.surges.push({ x: x, direction: x <= s.pinch ? 1 : -1, at: st.clock });
      if (st.surges.length > MAX_SURGES) st.surges.shift();
    };
    var io = new IntersectionObserver(function (entries) { st.visible = entries.some(function (x) { return x.isIntersecting; }); });
    io.observe(host);
    var ro = new ResizeObserver(function () { st.quiet = 0; });
    ro.observe(host);
    resize();
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown);
    document.documentElement.addEventListener('pointerleave', onLeave);
    st.raf = requestAnimationFrame(tick);

    api.bench = function (n) {
      var px = new Uint8Array(4), xs = [];
      resize();
      for (var i = 0; i < (n || 12); i++) { var t0 = performance.now(); render(false); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); xs.push(performance.now() - t0); }
      xs = xs.slice(1).sort(function (a, b) { return a - b; });
      return { ms: Math.round(xs[xs.length >> 1] * 100) / 100, buffer: canvas.width + 'x' + canvas.height };
    };
    api.destroy = function () {
      cancelAnimationFrame(st.raf);
      io.disconnect(); ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      gl.deleteProgram(program); gl.deleteBuffer(buffer); gl.deleteVertexArray(vao);
      var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
      canvas.remove();
    };
    return api;
  };
})();
