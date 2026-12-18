/* Hero aurora: plain-JS port of the marketing site's aurora (marketing/src/scripts/aurora/gl.ts shader verbatim,
   core.ts constants and palettes, mount.ts gating). Still WebP first (CSS background of the host), WebGL canvas over it
   after load + idle and a startup probe; reduced motion or any failure keeps the still. Employer palette (violet pair),
   the one the site's home and 404 use. */
(function () {
  var VERTEX = 'attribute vec2 aPosition;\nvoid main() { gl_Position = vec4(aPosition, 0.0, 1.0); }';
  var FRAGMENT = `precision highp float;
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
    outCol = clamp((outCol - 0.5) * 1.06 + 0.5, 0.0, 1.0);
    float luma = dot(outCol, vec3(0.213, 0.715, 0.072));
    outCol = clamp(luma + 1.25 * (outCol - luma), 0.0, 1.0);
  } else {
    outCol = col * mask;
  }
  gl_FragColor = vec4(outCol, 1.0);
}`;

  /* core.ts */
  var RENDER_SCALE = 0.35, REDUCED_SCALE = 0.25, MAX_RENDER_PIXELS = 150000, TARGET_FPS = 30;
  var SLOW_FRAME_MS = 40, SLOW_SUSTAIN_MS = 2000, STILL_TIME_S = 2, PROBE_FRAMES = 5, PROBE_BUDGET_MS = 4;
  var PROBE_SIZE = { width: 504, height: 266 };
  var GEOMETRY = { dark: { brightness: 0.95, bandHeight: 0.5, bandSpread: 1.0 }, light: { brightness: 0.7, bandHeight: 0.55, bandSpread: 0.85 } };
  var COLORS = { dark: ['#C89BFF', '#9336EA'], light: ['#7B22C9', '#5B1899'] };
  var hex = function (h) { h = h.replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); };
  var paletteFor = function (theme) {
    var g = GEOMETRY[theme];
    return { color1: hex(COLORS[theme][0]), color2: hex(COLORS[theme][1]), brightness: g.brightness, bandHeight: g.bandHeight, bandSpread: g.bandSpread };
  };
  var renderSize = function (w, h, dpr, scale) {
    if (!(w > 0) || !(h > 0)) return { width: 0, height: 0 };
    var d = dpr > 0 ? Math.min(dpr, 1) : 1;
    var width = w * d * scale, height = h * d * scale;
    if (width * height > MAX_RENDER_PIXELS) {
      var fit = Math.sqrt(MAX_RENDER_PIXELS / (width * height));
      return { width: Math.max(1, Math.floor(width * fit)), height: Math.max(1, Math.floor(height * fit)) };
    }
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  };
  var damping = function (deltaMs) { var c = Math.min(Math.max(deltaMs, 0), 250); return 1 - Math.pow(1 - 0.05, c / (1000 / 60)); };
  var median = function (xs) { var s = xs.slice().sort(function (a, b) { return a - b; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /* gl.ts */
  function createGL(canvas) {
    var gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
    } catch (e) { return null; }
    if (!gl) return null;
    var release = function () { var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };
    var sh = function (type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) { gl.deleteShader(s); return null; }
      return s;
    };
    var vs = sh(gl.VERTEX_SHADER, VERTEX), fs = sh(gl.FRAGMENT_SHADER, FRAGMENT), program = gl.createProgram();
    if (!vs || !fs || !program) { release(); return null; }
    gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); release(); return null; }
    gl.useProgram(program);
    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var pos = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    var u = {};
    ['uTime', 'uResolution', 'uColor1', 'uColor2', 'uBrightness', 'uBandHeight', 'uBandSpread', 'uMouse', 'uLightBlend'].forEach(function (n) { u[n] = gl.getUniformLocation(program, n); });
    var pixel = new Uint8Array(4);
    var draw = function (f) {
      gl.uniform1f(u.uTime, f.timeS);
      gl.uniform2f(u.uMouse, f.mouse[0], f.mouse[1]);
      gl.uniform3fv(u.uColor1, f.palette.color1);
      gl.uniform3fv(u.uColor2, f.palette.color2);
      gl.uniform1f(u.uBrightness, f.palette.brightness);
      gl.uniform1f(u.uBandHeight, f.palette.bandHeight);
      gl.uniform1f(u.uBandSpread, f.palette.bandSpread);
      gl.uniform1f(u.uLightBlend, f.light ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    return {
      setSize: function (w, h) {
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(u.uResolution, w, h);
      },
      draw: draw,
      probeFrame: function (f) { var t = performance.now(); draw(f); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return performance.now() - t; },
      destroy: function () { if (!gl.isContextLost()) { gl.deleteBuffer(buffer); gl.deleteProgram(program); } release(); }
    };
  }

  /* mount.ts (gating, probe, 30 fps loop, pointer, pause, step-down) */
  window.PFXAurora = function (host) {
    var theme = PFX.themeOf(host);
    var palette = paletteFor(theme);
    var light = theme === 'light';
    var disposed = false, renderer = null, canvas = null, raf = 0, visible = false, live = false;
    var timeS = STILL_TIME_S, previous = null, lastTick = null, level = 'full', smoothed = null, slowSince = null;
    var mouse = [0.5, 0.5], target = [0.5, 0.5];
    var api = { kind: 'aurora', state: 'off', probe: null, bench: function () { return null; }, destroy: function () {} };
    host.dataset.state = 'still';
    if (PFX.reduced()) { host.dataset.state = 'still (movimiento reducido)'; return api; }

    var draw = function () { if (renderer) renderer.draw({ timeS: timeS, mouse: mouse, palette: palette, light: light }); };
    var applySize = function () {
      if (!renderer) return;
      var r = host.getBoundingClientRect();
      var s = renderSize(host.offsetWidth || r.width, host.offsetHeight || r.height, window.devicePixelRatio, level === 'reduced' ? REDUCED_SCALE : RENDER_SCALE);
      if (s.width) renderer.setSize(s.width, s.height);
    };
    var tick = function (now) {
      raf = 0;
      if (disposed || !live || !visible || document.hidden || level === 'frozen') return;
      if (lastTick !== null) {
        var interval = now - lastTick;
        smoothed = smoothed === null ? interval : smoothed + 0.25 * (interval - smoothed);
        if (smoothed <= SLOW_FRAME_MS) slowSince = null;
        else {
          if (slowSince === null) slowSince = now;
          if (now - slowSince >= SLOW_SUSTAIN_MS) {
            level = level === 'full' ? 'reduced' : 'frozen';
            smoothed = null; slowSince = null;
            if (level === 'frozen') { host.dataset.state = 'frozen'; return; }
            applySize();
          }
        }
      }
      lastTick = now;
      var delta = previous === null ? 1000 / TARGET_FPS : now - previous;
      if (previous === null || delta >= 1000 / TARGET_FPS - 0.5) {
        previous = now;
        timeS += Math.min(delta, 100) / 1000;
        var k = damping(delta);
        mouse[0] += k * (target[0] - mouse[0]);
        mouse[1] += k * (target[1] - mouse[1]);
        draw();
      }
      raf = requestAnimationFrame(tick);
    };
    var update = function () {
      if (live && visible && !document.hidden && level !== 'frozen') { if (!raf) { previous = null; lastTick = null; raf = requestAnimationFrame(tick); } }
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    };
    var onPointer = function (e) {
      if (!live) return;
      var r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      target[0] = (e.clientX - r.left) / r.width;
      target[1] = 1 - (e.clientY - r.top) / r.height;
    };
    var io = new IntersectionObserver(function (entries) { visible = entries[entries.length - 1].isIntersecting; update(); });
    var onVis = function () { update(); };

    var start = function () {
      if (disposed) return;
      var el = document.createElement('canvas');
      el.setAttribute('aria-hidden', 'true');
      var gl = createGL(el);
      if (!gl) { host.dataset.state = 'still (sin WebGL o GPU por software)'; return; }
      renderer = gl; canvas = el;
      var onLost = function () { api.destroy(); host.dataset.state = 'still (contexto perdido)'; };
      el.addEventListener('webglcontextlost', onLost);
      renderer.setSize(PROBE_SIZE.width, PROBE_SIZE.height);
      var samples = [];
      var step = function () {
        if (disposed || !renderer) return;
        samples.push(renderer.probeFrame({ timeS: timeS, mouse: mouse, palette: palette, light: light }));
        if (samples.length < PROBE_FRAMES) { setTimeout(step, 0); return; }
        var med = median(samples.slice(1));
        api.probe = Math.round(med * 100) / 100;
        if (!(med <= PROBE_BUDGET_MS)) { el.removeEventListener('webglcontextlost', onLost); host.dataset.state = 'still (sondeo ' + api.probe + ' ms > ' + PROBE_BUDGET_MS + ' ms)'; renderer.destroy(); renderer = null; canvas = null; return; }
        live = true;
        applySize();
        host.appendChild(el);
        draw();
        host.dataset.state = 'live';
        requestAnimationFrame(function () { el.classList.add('is-live'); });
        update();
      };
      step();
    };
    io.observe(host);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointermove', onPointer, { passive: true });
    var idle = function () { (window.requestIdleCallback || function (f) { return setTimeout(f, 200); })(start, { timeout: 2000 }); };
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });

    api.bench = function (n) {
      /* Synced frames at the live buffer size (or the probe size): median ms. Relative GPU cost only. */
      if (!renderer) return null;
      var xs = [];
      for (var i = 0; i < (n || 12); i++) xs.push(renderer.probeFrame({ timeS: timeS + i / 30, mouse: mouse, palette: palette, light: light }));
      return { ms: Math.round(median(xs.slice(1)) * 100) / 100, buffer: canvas ? canvas.width + 'x' + canvas.height : '' };
    };
    api.destroy = function () {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      if (renderer) renderer.destroy();
      if (canvas) canvas.remove();
      renderer = null; canvas = null; live = false;
    };
    return api;
  };
})();
