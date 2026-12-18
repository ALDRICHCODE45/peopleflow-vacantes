/* Builds design/board-signature/NN-*.html: node design/board-signature/_src/build.mjs
   Board content mirrors today's /vacantes (app.staging, baseline in ../audit/baseline/): connected header (S6, S8 widths),
   hero, filter row, results (PublicVacancyCard), empty state (StateCard + «Deja tu CV»), marketing footer. Only the top of
   the page changes per direction. Effects are inlined from fx-*.js (plain-JS ports, see each file's header). */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..");
const MK = "/tmp/pf-chrome/marketing/src/assets";
const b64 = (p) => readFileSync(p).toString("base64");
const read = (f) => readFileSync(join(here, f), "utf8");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ic = (id, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;
const BENCH = (() => { try { return JSON.parse(readFileSync(join(out, "audit/bench.json"), "utf8")); } catch { return {}; } })();

/* ---------- assets (embedded bytes, no URL) ---------- */
const LOGO = { dark: b64(`${MK}/brand/peopleflow-dark.webp`), light: b64(`${MK}/brand/peopleflow-light.webp`) };
const STILL = Object.fromEntries(["dark", "light", "dark-m", "light-m"].map((k) => [k, b64(`${MK}/aurora/employer-${k}.webp`)]));

/* ---------- content ---------- */
const JOBS = {
  nomina: { title: "Analista de Nómina", company: "Grupo Altavista", ini: "GA", mode: "Híbrido", loc: "Cuauhtémoc, Ciudad de México", sched: "Tiempo completo", applicants: "Menos de 10 postulantes", nueva: true,
    excerpt: "Nuestra Dirección de Capital Humano busca un(a) Analista de Nómina para el corporativo en la colonia Juárez. Calcularás nóminas quincenales y semanales de más de 300 colaboradores, determinarás cuotas IMSS e INFONAVIT y prepararás la dispersión bancaria cada periodo.",
    secondary: "Indefinido · Junior · Recursos humanos", skills: ["Nómina", "IMSS", "CONTPAQi", "Excel avanzado"], skillsMore: 0,
    benefits: ["Seguro de gastos médicos", "Horario flexible", "Bono anual"], benefitsMore: 2, salary: "$22,000 – $26,000", cur: "MXN", cadence: "Mensual · Bruto", screening: "3 preguntas de filtro", scr: "listc" },
  montacargas: { title: "Operador(a) de Montacargas", company: "Logística Norteña del Golfo", ini: "LN", mode: "Presencial", loc: "Apodaca, Nuevo León", sched: "Tiempo completo", applicants: "Más de 10 postulantes", nueva: true,
    excerpt: "Centro de distribución en el parque industrial Stiva busca operador(a) de montacargas para el turno matutino. Moverás tarimas entre andenes y racks, llevarás el conteo cíclico en el escáner y cuidarás las rutas de seguridad del almacén.",
    secondary: "Indefinido · Junior · Logística y cadena de suministro", skills: ["Montacargas", "Inventarios", "Seguridad industrial"], skillsMore: 0,
    benefits: ["Vales de despensa", "Fondo de ahorro", "Comedor"], benefitsMore: 1, salary: "$14,500 – $16,000", cur: "MXN", cadence: "Mensual · Bruto", screening: "Postulación rápida", scr: "zap" },
  frontend: { title: "Desarrollador(a) Frontend React", company: "Trust People Company", ini: "TP", mode: "Remoto", loc: "", sched: "Tiempo completo", applicants: "Más de 25 postulantes",
    excerpt: "Te sumarás al equipo de producto para construir el portal de candidatos con React y Next.js. Trabajarás en componentes accesibles, pruebas automatizadas y despliegues continuos desde cualquier estado de la república.",
    secondary: "Indefinido · Senior · Tecnología y sistemas", skills: ["React", "TypeScript", "Next.js", "Testing Library", "Accesibilidad", "Git"], skillsMore: 2,
    benefits: ["Seguro de gastos médicos", "Equipo de cómputo", "Horario flexible"], benefitsMore: 3, salary: "$48,000 – $58,000", cur: "MXN", cadence: "Mensual · Bruto", screening: "2 preguntas de filtro", scr: "listc" },
};

/* ---------- CSS ---------- */
const css = `
.lt{
  --background:#F7F5FB;--foreground:#1A1626;--card:#FFFFFF;--popover:#FFFFFF;
  --primary:oklch(0.491 0.27 292.581);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#F1EEF7;--muted:#F1EEF7;--muted-foreground:#6B6480;--border:#E4DFF0;--input:#E4DFF0;
  --brand-decorative-strong:oklch(0.54 0.15 292.581);--primary-text:var(--primary);
  --brand-wash:color-mix(in oklab,var(--primary) 6%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 10%,var(--card));
  --brand-selected-edge:color-mix(in oklab,var(--primary) 40%,var(--card));
  --brand-ring:var(--primary-text);--brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-glow:radial-gradient(38% 160% at 100% 0%,color-mix(in oklab,var(--primary-text) 12%,transparent),transparent 72%),radial-gradient(30% 120% at 0% 100%,color-mix(in oklab,var(--primary-text) 5%,transparent),transparent 70%);
  --brand-header-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,var(--border)),0 10px 24px -18px color-mix(in srgb,var(--primary) 55%,transparent);
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --shadow-float:0 18px 40px -24px rgb(26 22 38 / .35),0 2px 6px -2px rgb(26 22 38 / .08);
  --card-ring:color-mix(in srgb,var(--foreground) 5%,transparent);
  --overlay:0 0 0;
  /* marketing/src/styles/tokens.css (light) */
  --pf-text-brand:rgb(147 54 234);--pf-on-aurora-muted:color-mix(in srgb,var(--muted-foreground) 72%,var(--foreground));--pf-base:247 245 251;
  --aurora-blend:multiply;--aurora-opacity:.85;--pf-aurora-scrim:.5;
  color-scheme:light;
}
.dark{
  --background:#0C0912;--foreground:#F6F2FF;--card:#15121F;--popover:#1A1626;
  --primary:oklch(0.432 0.232 292.759);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#171226;--muted:#171226;--muted-foreground:#A79FBF;--border:#262233;--input:#262233;
  --brand-decorative-strong:oklch(0.70 0.14 292.759);--primary-text:var(--brand-decorative-strong);
  --brand-wash:color-mix(in oklab,var(--primary) 11%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 24%,var(--card));
  --brand-selected-edge:color-mix(in oklab,var(--brand-decorative-strong) 55%,var(--card));
  --brand-ring:var(--primary-text);--brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-glow:radial-gradient(38% 160% at 100% 0%,color-mix(in oklab,var(--primary-text) 22%,transparent),transparent 72%),radial-gradient(30% 120% at 0% 100%,color-mix(in oklab,var(--primary-text) 9%,transparent),transparent 70%);
  --brand-header-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 34%,var(--border));
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --shadow-float:0 24px 48px -28px rgb(0 0 0 / .9),0 0 0 1px color-mix(in srgb,var(--foreground) 10%,transparent);
  --card-ring:color-mix(in srgb,var(--foreground) 10%,transparent);
  --overlay:255 255 255;
  /* marketing/src/styles/tokens.css (dark) */
  --pf-text-brand:rgb(192 132 252);--pf-on-aurora-muted:color-mix(in srgb,var(--muted-foreground) 72%,var(--foreground));--pf-base:12 9 18;
  --aurora-blend:screen;--aurora-opacity:.9;--pf-aurora-scrim:.5;
  color-scheme:dark;
}
:root{--font-sans:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--font-mono:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
ul,ol{list-style:none}
a{color:inherit;text-decoration:none}
button,input{font:inherit;color:inherit}
button{cursor:pointer}
html{background:#F1EEF7}
body{font-family:var(--font-sans);font-size:14px;line-height:1.5;color:#1A1626;-webkit-font-smoothing:antialiased}
.i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
:focus-visible{outline:2px solid var(--brand-ring,#7008E7);outline-offset:2px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.num{font-variant-numeric:tabular-nums}

/* ---------- artboard chrome (outside the mocks) ---------- */
.ab{width:1520px;padding:40px 40px 72px;display:flex;flex-direction:column;gap:48px}
.intro{display:grid;grid-template-columns:minmax(0,1fr) 600px;gap:40px;align-items:start}
.intro .kicker{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.intro h1{margin-top:12px;font-size:34px;line-height:40px;font-weight:650;letter-spacing:-.03em;color:#1A1626}
.intro .tradeoff{margin-top:12px;font-size:16px;line-height:26px;color:#1A1626;max-width:720px}
.intro .shows{margin-top:16px;display:grid;gap:6px;font-size:14px;line-height:22px;color:#6B6480;max-width:720px}
.intro .shows b{color:#1A1626;font-weight:600}
.motion{margin-top:20px;display:flex;align-items:center;gap:12px;font-size:14px;color:#1A1626}
.motion .seg2{display:inline-flex;gap:2px;padding:3px;border-radius:14px;background:#FFFFFF;box-shadow:inset 0 0 0 1px #E4DFF0}
.motion button{min-height:40px;padding:0 14px;border:0;border-radius:10px;background:none;font-size:14px;font-weight:500;color:#1A1626}
.motion button[aria-pressed="true"]{background:#1A1626;color:#FFFFFF}
.motion small{font-size:13px;color:#6B6480}
.cost{padding:22px 24px;border-radius:18px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0}
.cost h2{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.cost dl{margin-top:14px;display:grid;grid-template-columns:132px minmax(0,1fr);gap:10px 16px}
.cost dt{font-size:13px;line-height:20px;font-weight:600;color:#1A1626}
.cost dd{font-size:13px;line-height:20px;color:#1A1626}
.cost dd small{display:block;color:#6B6480;font-size:12px;line-height:18px}
.frame{display:flex;flex-direction:column;gap:12px}
.cap-l{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px;font-size:15px;line-height:22px;font-weight:600;color:#1A1626}
.cap-l span{font-size:14px;font-weight:400;color:#6B6480}
.mock{border-radius:20px;overflow:hidden;box-shadow:0 0 0 1px #E4DFF0,0 18px 40px -30px rgb(26 22 38 / .45);width:max-content}
.phones{display:flex;gap:48px;align-items:flex-start}
.phones .mock{border-radius:32px}

/* ---------- page mock ---------- */
.pg{position:relative;isolation:isolate;overflow:hidden;background:var(--background);color:var(--foreground);font-family:var(--font-sans)}
.w1440{width:1440px}.w390{width:390px}
.fx{position:absolute;left:0;right:0;top:0;z-index:0;pointer-events:none}
.fx canvas{position:absolute;inset:0;display:block;width:100%;height:100%}
.fx-aurora{mix-blend-mode:var(--aurora-blend);opacity:var(--aurora-opacity);background:var(--still-d) 0 0 / 100% 100% no-repeat}
.lt .fx-aurora{background-image:var(--still-l)}
.w390 .fx-aurora{background-image:var(--still-dm)}
.w390.lt .fx-aurora{background-image:var(--still-lm)}
.fx-aurora canvas{opacity:0}
.fx-aurora canvas.is-live{opacity:1}
@media (prefers-reduced-motion:no-preference){.fx-aurora canvas{transition:opacity .8s ease}}
.fx-rays{height:900px;-webkit-mask-image:linear-gradient(#000 var(--fa,40%),transparent var(--fb,90%));mask-image:linear-gradient(#000 var(--fa,40%),transparent var(--fb,90%))}
.w390 .fx-rays{height:760px}
/* Web Threads: the wrap fades the layer out before the results; inside, the threads keep full strength in a band
   through the (opaque) search bar and at the outer sides, and 16 % behind the copy. Stops are set in px by the mount. */
.fx-tw{-webkit-mask-image:linear-gradient(#000 var(--fa,70%),transparent var(--fb,90%));mask-image:linear-gradient(#000 var(--fa,70%),transparent var(--fb,90%))}
.fx-tw .fx-threads{position:absolute;inset:0;--dim:rgb(0 0 0 / .16);--band:linear-gradient(var(--dim) var(--b0,40%),#000 var(--b1,46%),#000 var(--b2,54%),var(--dim) var(--b3,60%));-webkit-mask-image:var(--band),linear-gradient(to right,#000 8%,transparent 18%,transparent 82%,#000 92%);mask-image:var(--band),linear-gradient(to right,#000 8%,transparent 18%,transparent 82%,#000 92%)}
.w390 .fx-tw .fx-threads{-webkit-mask-image:var(--band);mask-image:var(--band)}
.ho.ctr .sb,.ho.ctr .prow{text-align:left}
.pg>*:not(.fx){position:relative;z-index:1}

/* header (marketing Header.astro, board mirror; S6, S8) */
.sh{padding:16px 32px 0}
.w390 .sh{padding:12px 20px 0}
.cp{max-width:1216px;margin:0 auto;display:flex;align-items:center;gap:6px;min-height:60px;padding:8px 8px 8px 20px;border:1px solid color-mix(in srgb,var(--border) 85%,transparent);border-radius:18px;background:color-mix(in srgb,var(--card) 94%,transparent);-webkit-backdrop-filter:blur(16px) saturate(1.2);backdrop-filter:blur(16px) saturate(1.2);box-shadow:inset 0 1px 0 rgb(var(--overlay) / .04),0 10px 30px -24px rgb(var(--overlay) / .7)}
.logo{display:inline-block;width:112px;height:28px;background:var(--logo-l) left center / contain no-repeat}
.dark .logo{background-image:var(--logo-d)}
.brand{display:inline-flex;align-items:center;min-height:40px;margin-right:20px}
.nav{display:flex;align-items:center;gap:2px;margin-right:auto}
.ni{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border:0;border-radius:12px;background:none;font:500 15px/1 var(--font-sans);color:var(--muted-foreground);white-space:nowrap}
.ni:hover{color:var(--foreground);background:rgb(var(--overlay) / .05)}
.ni[aria-current="page"]{color:var(--foreground);background:rgb(var(--overlay) / .06);font-weight:600}
.ni .i{width:14px;height:14px}
.ib{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:10px;border:1px solid var(--border);background:color-mix(in srgb,var(--card) 40%,transparent);color:var(--muted-foreground)}
.ib .i{width:18px;height:18px}
.w390 .cp{padding:8px 8px 8px 16px}
.w390 .brand{margin-right:auto}

/* board column (board-frame.ts BOARD_MAIN: 1216 content, 32 px gutters, 88 px from the bar; 20 / 36 px on phones) */
.bm{max-width:1280px;margin:0 auto;padding:88px 32px 24px;display:flex;flex-direction:column;gap:24px}
.w390 .bm{padding:36px 20px 24px;gap:16px}

/* hero A: today's card (JobsNavigationIsland) */
.hc{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;column-gap:40px;row-gap:24px;padding:28px 32px;border-radius:24px;background:var(--brand-glow),linear-gradient(135deg,var(--brand-selected-bg),var(--brand-wash));box-shadow:var(--brand-header-shadow)}
.hc.aur{background:var(--brand-wash)}
.hc .fx{inset:0 0 -150px 0;height:auto;z-index:-1}
.eb{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;letter-spacing:.025em;text-transform:uppercase;color:var(--brand-accent)}
.eb::before{content:"";width:6px;height:6px;border-radius:999px;background:var(--brand-accent)}
.hc h1{margin-top:4px;font-size:30px;line-height:38px;font-weight:600;letter-spacing:-.025em}
.hc .sub{margin-top:2px;font-size:15px;line-height:24px;color:var(--muted-foreground)}
.hc.aur .sub,.hc.aur .cnt span{color:var(--pf-on-aurora-muted)}
.hc .cnt{display:grid;justify-items:end;gap:2px;text-align:right}
.hc .cnt b{font-size:40px;line-height:44px;font-weight:600;letter-spacing:-.025em;color:var(--primary-text)}
.hc .cnt span{font-size:13px;line-height:18px;color:var(--muted-foreground)}
.w390 .hc{display:block;padding:16px;border-radius:22px}
.w390 .hc h1{font-size:22px;line-height:28px}
.w390 .hc .fx{inset:0 0 -120px 0}
.pcnt{margin-top:2px;font-size:13px;line-height:18px;color:var(--muted-foreground)}
.pcnt b{font-weight:600;color:var(--primary-text)}
.hc.aur .pcnt{position:relative;isolation:isolate;color:var(--pf-on-aurora-muted)}

/* hero B: open hero in the site's display style (PageHero.astro: eyebrow, .display h1, .lead) */
.ho{display:flex;flex-direction:column;align-items:flex-start;padding-top:8px}
.ho.ctr{align-items:center;text-align:center}
.em{font:600 12px/1.4 var(--font-mono);letter-spacing:.28em;text-transform:uppercase;color:var(--pf-on-aurora-muted)}
.disp{margin-top:24px;font-family:var(--font-sans);font-weight:650;letter-spacing:-.035em;font-size:64px;line-height:1;color:var(--foreground);text-wrap:balance}
.hl{color:var(--pf-text-brand)}
.lead{position:relative;isolation:isolate;margin-top:24px;max-width:54ch;font-size:18px;line-height:1.65;color:var(--pf-on-aurora-muted)}
.scrim::before{content:"";position:absolute;z-index:-1;inset:-20px -40px;pointer-events:none;background:rgb(var(--pf-base) / var(--pf-aurora-scrim));-webkit-mask-image:linear-gradient(to right,transparent,#000 40px,#000 calc(100% - 40px),transparent),linear-gradient(transparent,#000 20px,#000 calc(100% - 20px),transparent);-webkit-mask-composite:source-in;mask-image:linear-gradient(to right,transparent,#000 40px,#000 calc(100% - 40px),transparent),linear-gradient(transparent,#000 20px,#000 calc(100% - 20px),transparent);mask-composite:intersect}
.ho .sb{margin-top:40px;width:100%}
.ho.ctr .sb{max-width:960px}
.ocnt{position:relative;isolation:isolate;margin-top:16px;font-size:14px;color:var(--pf-on-aurora-muted)}
.ocnt b{font-weight:600;color:var(--foreground)}
.w390 .em{font-size:11px;letter-spacing:.22em}
.w390 .disp{margin-top:16px;font-size:40px;line-height:.98}
.w390 .lead{margin-top:16px;font-size:16px}
.w390 .ho .sb{margin-top:24px}

/* search (desktop bar, phone row) */
.sb{display:flex;align-items:center;padding:6px;border-radius:22px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.hc .sb{grid-column:1 / -1;background:var(--background)}
.lt .hc .sb{background:var(--card)}
.sb.float{box-shadow:var(--shadow-float),0 0 0 1px var(--card-ring)}
.sf{flex:1;min-width:0;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 16px;border-radius:18px;font-size:16px;color:var(--muted-foreground)}
.sf .i{width:18px;height:18px;color:var(--brand-accent)}
.sf input{all:unset;flex:1;min-width:0;color:var(--foreground)}
.sf input::placeholder{color:var(--muted-foreground)}
.sf.loc{flex:none;width:320px;border:0;background:none;text-align:left}
.sf.loc .i:last-child{margin-left:auto;color:var(--muted-foreground);width:16px;height:16px}
.vsep{width:1px;height:28px;background:var(--border);flex:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 16px;border-radius:18px;font-size:14px;font-weight:500;border:1px solid transparent;background:transparent;white-space:nowrap;text-align:center}
.btn-primary{background:var(--brand-solid);color:var(--brand-solid-fg)}
.btn-outline{background:var(--background);border-color:var(--border)}
.btn-ghost{color:var(--foreground)}
.btn-ic{width:40px;padding:0}
.sb .btn-primary{min-height:48px;padding:0 24px}
.prow{display:flex;gap:8px;width:100%}
.prow .sf{min-height:48px;padding:0 14px;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.prow .btn{min-height:48px;border-radius:18px;padding:0 14px;background:var(--card);border-color:var(--border)}
.prow .btn .i{color:var(--brand-accent)}

/* filters (Catalog filters) */
.tb{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 -32px;padding:0 32px 14px;border-bottom:1px solid var(--border)}
.w390 .tb{margin:0 -20px;padding:0 20px 14px}
.seg{display:inline-flex;align-items:center;gap:2px;height:44px;padding:3px;border-radius:14px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border)}
.seg button{display:inline-flex;align-items:center;gap:6px;height:100%;padding:0 14px;border:0;border-radius:10px;background:none;font-size:14px;font-weight:500;color:color-mix(in srgb,var(--foreground) 80%,transparent)}
.seg button .i{display:none;width:14px;height:14px}
.seg button[aria-checked="true"]{background:var(--brand-solid);color:var(--brand-solid-fg);font-weight:600}
.dark .seg button[aria-checked="true"]{box-shadow:0 0 0 1px var(--brand-selected-edge)}
.seg button[aria-checked="true"] .i{display:block}
.w390 .seg{display:flex;width:100%}
.w390 .seg button{flex:1;justify-content:center;padding:0 6px}
.gb{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 12px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;font-weight:500}
.gb .i:first-child{color:var(--brand-accent)}
.gb .i:last-child{width:14px;height:14px;color:var(--muted-foreground)}

/* results */
.rh{display:flex;align-items:center;justify-content:space-between;gap:12px}
.rh h2{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.02em}
.sort{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 12px;border-radius:18px;border:0;background:color-mix(in srgb,var(--input) 50%,transparent);font-size:14px}
.sort .k{color:var(--muted-foreground)}
.pos{font-size:14px;color:var(--muted-foreground)}
.pos b{color:var(--foreground);font-weight:600}
.vlist{display:flex;flex-direction:column;gap:16px}
.vc{background:var(--card);border-radius:18px;box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);display:flex;flex-direction:column;gap:24px;padding-top:24px;overflow-wrap:anywhere;min-width:0}
.vc-h{display:grid;grid-template-columns:48px minmax(0,1fr) auto;column-gap:16px;row-gap:2px;padding:0 24px}
.vc-logo{grid-row:1 / span 2;display:grid;place-items:center;width:48px;height:48px;border-radius:14px;border:1px solid var(--border);background:var(--background);color:var(--primary-text);font-weight:600;font-size:15px}
.vc-t{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.015em}
.vc-co{grid-column:2;font-size:14px;color:var(--muted-foreground)}
.vc-act{grid-column:3;grid-row:1}
.badge{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:8px;font-size:12px;line-height:16px;font-weight:500;white-space:nowrap;background:var(--secondary);color:var(--foreground)}
.vc-b{padding:0 24px;display:flex;flex-direction:column;gap:20px;min-width:0}
.vc-cond{display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px;font-size:14px}
.vc-cond li{display:flex;align-items:center;gap:8px;min-width:0}
.vc-cond .i{color:var(--muted-foreground)}
.vc-ex{font-size:14px;line-height:1.625;color:var(--muted-foreground);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.vc-sec{font-size:14px;color:var(--muted-foreground)}
.vc-sk{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.vc-sk>span:first-child{margin-right:4px;font-size:14px;color:var(--muted-foreground)}
.vc-ben{display:flex;align-items:flex-start;gap:8px;font-size:14px;line-height:1.625;color:var(--muted-foreground)}
.vc-ben .i{margin-top:3px}
.vc-ben a{color:var(--primary-text);text-decoration:underline;text-underline-offset:4px}
.vc-f{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:24px;padding:24px;border-top:1px solid var(--border);background:color-mix(in srgb,var(--muted) 40%,var(--card));border-radius:0 0 18px 18px}
.vc-sal{display:flex;flex-direction:column;gap:4px;min-width:0}
.vc-sal p:first-child{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:6px}
.vc-sal .amt{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.015em;font-variant-numeric:tabular-nums}
.vc-sal .cur,.vc-sal .cad{font-size:14px;color:var(--muted-foreground)}
.vc-cta{display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.vc-cta .bar{display:flex;align-items:center;gap:4px}
.vc-cta .btn-primary{min-height:44px;padding:0 20px}
.vc-scr{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--muted-foreground)}
.w390 .vc-f{flex-direction:column;align-items:stretch;gap:20px}
.w390 .vc-cta{align-items:stretch}
.w390 .vc-cta .bar .btn-primary{flex:1}
.w390 .vc-cond{gap:10px 16px}
.pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-top:16px;border-top:1px solid var(--border)}
.pager .l{display:flex;align-items:center;gap:16px;font-size:14px;color:var(--muted-foreground)}
.pager .r{display:flex;align-items:center;gap:4px}
.pg-b{display:grid;place-items:center;min-width:40px;height:40px;padding:0 8px;border-radius:18px;border:1px solid var(--border);background:var(--background);font-size:14px;font-weight:500;font-variant-numeric:tabular-nums}
.pg-b.ghost{border-color:transparent;background:transparent}
.pg-b[aria-current="page"]{background:var(--brand-solid);color:var(--brand-solid-fg);border-color:transparent}
.pg-b[aria-disabled="true"]{opacity:.5}
.state{display:flex;flex-direction:column;align-items:center;text-align:center;gap:16px;padding:56px 24px;border-radius:24px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.state .tile{display:grid;place-items:center;width:40px;height:40px;border-radius:14px;background:var(--muted);color:var(--foreground)}
.state h3{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.02em;text-wrap:balance}
.state p{max-width:360px;font-size:14px;line-height:1.7;color:var(--muted-foreground)}
.state .acts{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.state .btn-outline{background:var(--card)}
.w390 .state{padding:40px 20px}
.w390 .state .acts{flex-direction:column;align-self:stretch;align-items:center}
.w390 .state .btn{min-height:44px;width:100%;max-width:240px}

/* footer (marketing Footer.astro, under the board) */
.ft{margin-top:64px;border-top:1px solid var(--border);padding:64px 32px 40px}
.ft-in{max-width:1216px;margin:0 auto;display:grid;grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr));gap:40px}
.ft-brand p{margin-top:16px;max-width:330px;font-size:15px;line-height:1.55;color:var(--muted-foreground)}
.ft-h{font:700 11px/1 var(--font-mono);letter-spacing:.28em;text-transform:uppercase;color:var(--foreground)}
.ft ul{margin-top:24px;display:grid;gap:14px}
.ft li a{font-size:15px;color:var(--muted-foreground)}
.ft li small{display:block;font-size:12px;color:var(--muted-foreground)}
.ft-legal{max-width:1216px;margin:48px auto 0;padding-top:28px;border-top:1px solid var(--border);display:flex;justify-content:space-between;font-size:15px;color:var(--muted-foreground)}
.ft-legal nav{display:flex;gap:20px}
.ft-legal a{text-decoration:underline;text-underline-offset:3px}
`;

const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></symbol>
<symbol id="i-gift" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></symbol>
<symbol id="i-bookmark" viewBox="0 0 24 24"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></symbol>
<symbol id="i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-left" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol>
<symbol id="i-right" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol>
<symbol id="i-first" viewBox="0 0 24 24"><path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/></symbol>
<symbol id="i-last" viewBox="0 0 24 24"><path d="m6 17 5-5-5-5M13 17l5-5-5-5"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></symbol>
<symbol id="i-cash" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></symbol>
<symbol id="i-brief" viewBox="0 0 24 24"><path d="M12 12h.01M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M22 13a18.15 18.15 0 0 1-20 0"/><rect x="2" y="6" width="20" height="14" rx="2"/></symbol>
<symbol id="i-case" viewBox="0 0 24 24"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></symbol>
<symbol id="i-listc" viewBox="0 0 24 24"><path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/></symbol>
<symbol id="i-zap" viewBox="0 0 24 24"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></symbol>
<symbol id="i-sort" viewBox="0 0 24 24"><path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/></symbol>
<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></symbol>
<symbol id="i-monitor" viewBox="0 0 24 24"><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/></symbol>
</svg>`;

/* ---------- pieces ---------- */
const header = (phone) => phone
  ? `<header class="sh"><div class="cp"><a class="brand" href="#" aria-label="PeopleFlow, ir al sitio"><span class="logo" role="img" aria-label="PeopleFlow"></span></a>
    <button type="button" class="ib" aria-label="Tema: según el sistema. Cambiar tema">${ic("monitor")}</button>
    <button type="button" class="ib" aria-label="Abrir menú" aria-expanded="false">${ic("menu")}</button></div></header>`
  : `<header class="sh"><div class="cp"><a class="brand" href="#" aria-label="PeopleFlow, ir al sitio"><span class="logo" role="img" aria-label="PeopleFlow"></span></a>
    <nav class="nav" aria-label="Sitio"><a class="ni" href="#">Para empresas</a><button type="button" class="ni" aria-expanded="false">Busca empleo${ic("down")}</button><a class="ni" href="#" aria-current="page">Vacantes</a></nav>
    <button type="button" class="ni" aria-expanded="false" aria-haspopup="menu">Ingresar${ic("down")}</button>
    <button type="button" class="ib" aria-label="Tema: según el sistema. Cambiar tema">${ic("monitor")}</button></div></header>`;

const search = (p, { float = false } = {}) => `<form class="sb${float ? " float" : ""}" role="search" aria-label="Buscar vacantes" onsubmit="return false">
  <label class="sf" for="${p}-q">${ic("search")}<span class="sr-only">Puesto o palabra clave</span><input id="${p}-q" placeholder="Puesto o palabra clave" autocomplete="off"></label>
  <span class="vsep" aria-hidden="true"></span>
  <button type="button" class="sf loc" aria-haspopup="listbox">${ic("pin")}Estado o municipio${ic("down")}</button>
  <button type="submit" class="btn btn-primary">${ic("search")}Buscar</button></form>`;
const searchPhone = (p) => `<div class="prow sb-p" role="search" aria-label="Buscar vacantes"><label class="sf" for="${p}-q">${ic("search")}<span class="sr-only">Puesto o palabra clave</span><input id="${p}-q" placeholder="Puesto o palabra clave" autocomplete="off"></label><button type="button" class="btn">${ic("sliders")}Filtros</button></div>`;

const modes = ["Todas", "Presencial", "Híbrido", "Remoto"];
const seg = () => `<div class="seg" role="radiogroup" aria-label="Modalidad">${modes.map((m, i) => `<button type="button" role="radio" aria-checked="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${ic("check")}${m}</button>`).join("")}</div>`;
const toolbar = (phone) => phone
  ? `<div class="tb">${seg()}</div>`
  : `<div class="tb" role="toolbar" aria-label="Filtros">${seg()}<span class="vsep" aria-hidden="true" style="margin:0 4px"></span>
    <button type="button" class="gb">${ic("pin")}Ubicación${ic("down")}</button><button type="button" class="gb">${ic("brief")}Condiciones${ic("down")}</button>
    <button type="button" class="gb">${ic("cash")}Salario${ic("down")}</button><button type="button" class="gb">${ic("user")}Tu perfil${ic("down")}</button></div>`;

function vcard(key, p) {
  const j = JOBS[key];
  const cond = [`<li>${ic("globe")}${j.mode}</li>`, j.loc ? `<li>${ic("pin")}${j.loc}</li>` : "", `<li>${ic("clock")}${j.sched}</li>`, `<li>${ic("users")}${j.applicants}</li>`].join("");
  return `<li><article class="vc" aria-labelledby="${p}-${key}">
  <div class="vc-h"><span class="vc-logo" aria-hidden="true">${j.ini}</span><h3 class="vc-t" id="${p}-${key}"><a href="#">${esc(j.title)}</a></h3><p class="vc-co">${esc(j.company)}</p>${j.nueva ? `<span class="vc-act"><span class="badge">Nueva</span></span>` : ""}</div>
  <div class="vc-b"><ul class="vc-cond" aria-label="Condiciones principales">${cond}</ul><p class="vc-ex">${esc(j.excerpt)}</p><p class="vc-sec">${esc(j.secondary)}</p>
    <div class="vc-sk" aria-label="Habilidades"><span>Habilidades</span>${j.skills.map((s) => `<span class="badge">${esc(s)}</span>`).join("")}${j.skillsMore ? `<span class="badge">+${j.skillsMore}</span>` : ""}</div>
    <p class="vc-ben" aria-label="Beneficios">${ic("gift")}<span>${j.benefits.join(" · ")}${j.benefitsMore ? ` <a href="#">y ${j.benefitsMore} beneficios más</a>` : ""}</span></p></div>
  <div class="vc-f"><div class="vc-sal"><p><span class="amt">${j.salary}</span> <span class="cur">${j.cur}</span></p><p class="cad">${j.cadence}</p></div>
    <div class="vc-cta"><div class="bar"><button type="button" class="btn btn-ghost btn-ic" aria-label="Guardar ${esc(j.title)}" aria-pressed="false">${ic("bookmark")}</button><a class="btn btn-primary" href="#">Ver vacante${ic("arrow")}</a></div><p class="vc-scr">${ic(j.scr)}${j.screening}</p></div></div>
</article></li>`;
}
const pager = () => {
  const a = (icn, label, dis) => `<a class="pg-b" href="#" aria-label="${label}"${dis ? ' aria-disabled="true"' : ""}>${ic(icn)}</a>`;
  const nums = [1, 2, 3, "…", 13].map((n) => n === "…" ? `<li class="pg-b ghost" aria-hidden="true">…</li>` : `<li><a class="pg-b ghost" href="#" aria-label="Página ${n}"${n === 1 ? ' aria-current="page"' : ""}>${n}</a></li>`).join("");
  return `<nav class="pager" aria-label="Paginación de vacantes"><div class="l"><span class="num">Mostrando 1–10 de 128</span></div><div class="r">${a("first", "Primera página", true)}${a("left", "Página anterior", true)}<ul aria-label="Páginas" style="display:flex;gap:4px">${nums}</ul>${a("right", "Página siguiente")}${a("last", "Última página")}</div></nav>`;
};
const emptyState = (p) => `<div class="state" role="region" aria-labelledby="${p}-empty"><span class="tile" aria-hidden="true">${ic("case")}</span>
  <h3 id="${p}-empty">Todavía no hay vacantes publicadas</h3>
  <p>Las oportunidades aparecerán aquí cuando las empresas las publiquen. No hay ninguna disponible por ahora; puedes volver al inicio de PeopleFlow.</p>
  <div class="acts"><a class="btn btn-primary" href="#">Ir al inicio</a><a class="btn btn-outline" href="#">Deja tu CV</a></div></div>`;

const results = (p, { empty, phone }) => {
  if (empty) return `<div class="rh"><h2>Vacantes disponibles</h2></div>${emptyState(p)}`;
  const keys = phone ? ["nomina", "montacargas"] : ["nomina", "montacargas", "frontend"];
  return `<div class="rh"><h2>Vacantes disponibles</h2><button type="button" class="sort" aria-haspopup="listbox" aria-label="Ordenar: Recientes">${ic("sort")}${phone ? "" : `<span class="k">Ordenar:</span>`}<b>Recientes</b>${ic("down")}</button></div>
  ${phone ? `<p class="pos"><b class="num">128</b> vacantes · página 1 de 13</p>` : `<p class="pos num">Página 1 de 13 · 1–10 de 128</p>`}
  <ul class="vlist" aria-label="Listado de vacantes">${keys.map((k) => vcard(k, p)).join("")}</ul>${phone ? "" : pager()}`;
};

const footer = () => `<footer class="ft"><div class="ft-in"><div class="ft-brand"><span class="logo" role="img" aria-label="PeopleFlow"></span><p>De la vacante publicada en la bolsa al candidato contratado en tu pipeline — un solo ecosistema.</p></div>
  <nav aria-label="Para empresas"><p class="ft-h">Para empresas</p><ul><li><a href="#">Bolsa de trabajo</a></li><li><a href="#">Pipeline</a></li><li><a href="#">Registrar empresa</a></li><li><a href="#">Ingresar como empresa</a></li><li><a href="#">Acceso a la base de talento</a><small>Para reclutadores</small></li></ul></nav>
  <nav aria-label="Buscar empleo"><p class="ft-h">Buscar empleo</p><ul><li><a href="#">Cómo funciona</a><small>Con registro</small></li><li><a href="#">Vacantes</a></li><li><a href="#">Ingresar a mi perfil</a></li></ul></nav>
  <nav aria-label="Talento PeopleFlow"><p class="ft-h">Talento PeopleFlow</p><ul><li><a href="#">Cómo funciona</a><small>Sin registro</small></li><li><a href="#">Subir mi CV</a></li></ul></nav></div>
  <div class="ft-legal"><p>© 2026 PeopleFlow — Todos los derechos reservados.</p><nav aria-label="Legal"><a href="#">Aviso de privacidad</a><a href="#">Términos</a></nav></div></footer>`;

/* heroes */
const count = (empty) => (empty ? "0" : "128");
const heroCard = (p, { phone, empty, aurora }) => `<section class="hc${aurora ? " aur" : ""}" aria-labelledby="${p}-h1">${aurora ? `<div class="fx fx-aurora" aria-hidden="true"></div>` : ""}
  <div><p class="eb">Bolsa de trabajo</p><h1 id="${p}-h1">Encuentra tu próximo trabajo</h1>${phone ? `<p class="pcnt${aurora ? " scrim" : ""}"><b class="num">${count(empty)}</b> vacantes con tu búsqueda</p>` : `<p class="sub">Busca por puesto y lugar; afina con los filtros de abajo.</p>`}</div>
  ${phone ? "" : `<p class="cnt"><b class="num">${count(empty)}</b><span>vacantes con tu búsqueda</span></p>${search(p)}`}</section>${phone ? searchPhone(p) : ""}`;
const heroOpen = (p, { phone, empty, centred, scrim }) => `<section class="ho${centred ? " ctr" : ""}" aria-labelledby="${p}-h1">
  <p class="em">Bolsa de trabajo</p>
  <h1 class="disp" id="${p}-h1">Encuentra tu próximo <span class="hl">trabajo.</span></h1>
  <p class="lead${scrim ? " scrim" : ""}">Busca por puesto y lugar; afina con los filtros de abajo.</p>
  ${phone ? searchPhone(p) : search(p, { float: true })}
  <p class="ocnt${scrim ? " scrim" : ""}"><b class="num">${count(empty)}</b> vacantes con tu búsqueda</p></section>`;

/* one page mock */
function page(p, { theme, phone, empty, hero, fx }) {
  const cls = `pg ${phone ? "w390" : "w1440"} ${theme === "dark" ? "dark" : "lt"}`;
  const layer = fx ? fx({ theme, phone }) : "";
  const h = hero === "card" ? heroCard(p, { phone, empty, aurora: false }) : hero === "card-aurora" ? heroCard(p, { phone, empty, aurora: true }) : heroOpen(p, { phone, empty, centred: hero === "open-centred", scrim: hero !== "open-plain" });
  return `<div class="${cls}" data-theme="${theme}">${layer}${header(phone)}<div class="bm">${h}${toolbar(phone)}${results(p, { empty, phone })}</div>${phone ? "" : footer()}</div>`;
}

/* ---------- effects ---------- */
const FX = {
  aurora: { js: ["fx-aurora.js"], mount: `PFX.mountAll('.fx-aurora',function(h){if(!h.closest('.hc'))PFX.centreOn(h,h.parentNode.querySelector('.sb,.sb-p'),h.parentNode.querySelector('.sh').offsetHeight);return PFXAurora(h);});` },
  rays: { js: ["fx-siderays.js"], mount: `PFX.mountAll('.fx-rays',function(h){var pg=h.parentNode,t=pg.getBoundingClientRect().top,sb=pg.querySelector('.sb,.sb-p').getBoundingClientRect(),tb=pg.querySelector('.tb').getBoundingClientRect();h.style.setProperty('--fa',(sb.top-t)+'px');h.style.setProperty('--fb',(tb.top-t)+'px');return PFXSideRays(h);});` },
  threads: { js: ["fx-webthreads.js"], mount: `PFX.mountAll('.fx-threads',function(h){var w=h.parentNode,pg=w.parentNode,sb=pg.querySelector('.sb,.sb-p'),tb=pg.querySelector('.tb');PFX.centreOn(w,sb,0);var t=w.getBoundingClientRect().top,s=sb.getBoundingClientRect(),b=tb.getBoundingClientRect();w.style.setProperty('--fa',(b.top-t)+'px');w.style.setProperty('--fb',(b.bottom+12-t)+'px');var ld=pg.querySelector('.lead').getBoundingClientRect(),oc=pg.querySelector('.ocnt').getBoundingClientRect();h.style.setProperty('--b0',(Math.max(ld.bottom+4,s.top-34)-t)+'px');h.style.setProperty('--b1',(s.top-2-t)+'px');h.style.setProperty('--b2',(s.bottom+2-t)+'px');h.style.setProperty('--b3',(Math.min(oc.top-4,s.bottom+14)-t)+'px');return PFXWebThreads(h);});` },
};
const RAYS_PROPS = { dark: { rayColor1: "#B266FF", rayColor2: "#9336EA" }, light: { rayColor1: "#7B22C9", rayColor2: "#5B1899", lightMode: true, opacity: 0.75 } };
const THREADS_PROPS = { dark: { colors: ["#9336EA", "#C89BFF"], coreColor: "#F6F2FF" }, light: { colors: ["#7B22C9", "#9336EA"], lightMode: true, glow: 0.018, brightness: 0.82, grain: 0.015 } };
const props = (o) => esc(JSON.stringify(o));

/* ---------- artboard ---------- */
const MOTION = `<div class="motion"><span id="mo-l">Movimiento</span><div class="seg2" role="group" aria-labelledby="mo-l" data-motion-switch><button type="button" value="full" aria-pressed="true">Animado</button><button type="button" value="reduce" aria-pressed="false">Reducido</button></div><small>«Reducido» simula <code>prefers-reduced-motion: reduce</code>; también se respeta el ajuste del sistema.</small></div>`;

function artboard(d) {
  const frames = [
    { p: "a", theme: "dark", phone: false, empty: false, cap: "1440 · oscuro · con vacantes", note: "Pie del sitio igual que hoy." },
    { p: "b", theme: "light", phone: false, empty: true, cap: "1440 · claro · sin vacantes", note: "Estado vacío con «Ir al inicio» y «Deja tu CV» (S6)." },
  ];
  const phones = [
    { p: "c", theme: "dark", phone: true, empty: false, cap: "390 · oscuro · con vacantes", note: "Pie omitido (igual que hoy)." },
    { p: "d", theme: "dark", phone: true, empty: true, cap: "390 · oscuro · sin vacantes", note: "" },
  ];
  const mock = (f) => `<section class="frame" aria-labelledby="${f.p}-cap"><p class="cap-l" id="${f.p}-cap">${f.cap}${f.note ? ` <span>${f.note}</span>` : ""}</p><div class="mock">${page(f.p, { ...f, hero: d.hero, fx: d.fx })}</div></section>`;
  const fx = d.effect ? FX[d.effect] : null;
  const scripts = fx ? `<script>${read("fx-runtime.js")}</script><script>${fx.js.map(read).join("\n")}</script><script>${fx.mount}</script>` : `<script>${read("fx-runtime.js")}</script>`;
  const costRows = d.cost.map(([k, v, s]) => `<dt>${k}</dt><dd>${v}${s ? `<small>${s}</small>` : ""}</dd>`).join("");
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=1520"><title>${esc(d.title)} · Firma de la bolsa</title>
<style>${css}
.pg{--logo-d:url(data:image/webp;base64,${LOGO.dark});--logo-l:url(data:image/webp;base64,${LOGO.light})}
${d.effect === "aurora" ? `.fx-aurora{--still-d:url(data:image/webp;base64,${STILL.dark});--still-l:url(data:image/webp;base64,${STILL.light});--still-dm:url(data:image/webp;base64,${STILL["dark-m"]});--still-lm:url(data:image/webp;base64,${STILL["light-m"]})}` : ""}
${d.css || ""}</style></head>
<body>${sprite}<main class="ab">
<header class="intro"><div><p class="kicker">Firma de la bolsa · ${d.n} de 05</p><h1>${esc(d.title)}</h1><p class="tradeoff">${d.tradeoff}</p>
  <div class="shows">${d.shows.map((s) => `<p>${s}</p>`).join("")}</div>${d.effect ? MOTION : ""}</div>
  <aside class="cost" aria-labelledby="cost-h"><h2 id="cost-h">Por qué / costo</h2><dl>${costRows}</dl></aside></header>
${frames.map(mock).join("\n")}
<div class="phones">${phones.map(mock).join("\n")}</div>
</main>${scripts}</body></html>`;
}

/* ---------- the five directions ---------- */
const S7 = (extra = "") => `Sin cambio: el HTML de /vacantes sigue siendo igual para todos (sin cookie, cabecera ni sesión). ${extra}`;
const b = (k) => BENCH[k] ? `${BENCH[k]}` : "ver audit/bench.json";
const ART = [
  {
    file: "01-aurora-sobre-el-buscador.html", n: "01", title: "Aurora sobre el buscador", hero: "open", effect: "aurora",
    fx: ({ theme, phone }) => `<div class="fx fx-aurora" aria-hidden="true"></div>`,
    tradeoff: "La misma aurora del inicio de peopleflow.tech detrás de un hero sin caja: rótulo mono, título en el estilo display del sitio y el buscador flotando sobre la banda de luz. Debajo, la bolsa de siempre, tranquila. Es la que más se siente «el mismo sitio»; a cambio la tarjeta morada de hoy desaparece y el buscador baja ~90 px.",
    shows: ["<b>Qué cambia:</b> hero sin caja (sin degradado ni brillo propio), aurora del sitio con su paleta de empresas (par violeta), centrada en el buscador; filtros, tarjetas, vacío y pie sin cambios.", "<b>Texto sobre la luz:</b> el párrafo y el conteo llevan el mismo velo local del sitio (fondo de página al 50 %, bordes difuminados) y el gris tirado a tinta (<code>--pf-on-aurora-muted</code>)."],
    cost: [
      ["JS", "≈ 11,3 KB min · 4,8 KB gzip", "mount + core + gl del sitio, sin dependencias. Fotograma fijo WebP: 3,4 KB oscuro, 4,0 KB claro, 2,5 / 1,8 KB celular."],
      ["GPU", "Perlin 3D, 2 capas × 2 octavas, a 0,35× (≤ 150 000 px), 30 fps", `Sondeo inicial: si un fotograma cuesta > 4 ms se queda el fotograma fijo; si va lento baja a 0,25× y luego se congela. Aquí, con SwiftShader (sin GPU): ${b("aurora")}, así que se queda el fotograma fijo; con GPU (RTX 3050 ≈ 1 ms según el sitio) corre en vivo.`],
      ["Movimiento reducido", "No crea WebGL: queda el fotograma fijo", "Igual que el sitio. Pruébalo con «Reducido»."],
      ["Celular", "Fotograma fijo propio (137 × 302) y el mismo shader si pasa el sondeo", "La banda queda detrás del buscador; el título no lleva velo porque cae en la zona oscura."],
      ["Presupuesto de color", "Es la única luz de la página (regla 4)", "Se quita el degradado + brillo de la tarjeta de hoy, así no hay dos luces. Paleta de empresas (#C89BFF / #9336EA; claro #7B22C9 / #5B1899) como el inicio y el 404; el shader tiñe los bordes hacia magenta y azul igual que en el sitio."],
      ["Caché CDN (S7)", "Solo cliente", S7("El fotograma fijo es un archivo estático con huella (inmutable) elegido por CSS según [data-theme]; el canvas se monta tras load + idle.")],
    ],
  },
  {
    file: "02-tarjeta-con-aurora.html", n: "02", title: "Tarjeta con aurora", hero: "card-aurora", effect: "aurora",
    fx: () => "",
    tradeoff: "La tarjeta del hero de hoy, igual en medidas y contenido, pero con la aurora del sitio adentro en lugar del degradado violeta plano. Es el cambio más chico y el que menos mueve el buscador; a cambio la aurora se ve recortada en una caja de ~235 px y pierde la amplitud que tiene en el inicio.",
    shows: ["<b>Qué cambia:</b> el fondo de la tarjeta pasa a «lavado de marca» liso y la aurora se mezcla adentro (screen en oscuro, multiply en claro), con la banda bajo el buscador para que el título quede en la zona tranquila.", "<b>Texto sobre la luz:</b> subtítulo y conteo con el gris tirado a tinta del sitio; el buscador es opaco."],
    cost: [
      ["JS", "≈ 11,3 KB min · 4,8 KB gzip", "El mismo módulo que 01. Fotograma fijo WebP 3,4–4,0 KB (se estira a la tarjeta)."],
      ["GPU", "Igual que 01 pero sobre ~1216 × 385 px (≈ 57 000 px a 0,35×)", `La caja más chica cuesta menos que 01. Sondeo medido aquí (SwiftShader): ${b("aurora")}.`],
      ["Movimiento reducido", "Fotograma fijo, sin WebGL", ""],
      ["Celular", "Tarjeta de 390 con la banda abajo", "La tarjeta del celular es baja (~110 px): la aurora casi solo se asoma por el borde inferior."],
      ["Presupuesto de color", "Una sola luz, dentro de la tarjeta", "Sustituye al degradado + brillo actuales (regla 5 de «Brand purple»: el único degradado es el del hero)."],
      ["Caché CDN (S7)", "Solo cliente", S7("Fotograma fijo estático por CSS; canvas tras load + idle.")],
    ],
  },
  {
    file: "03-solo-tipografia.html", n: "03", title: "Solo tipografía", hero: "open-plain", effect: null,
    fx: null,
    tradeoff: "Sin efecto: la firma es solo la tipografía del sitio (rótulo mono espaciado y título display grande con la frase en violeta) y el buscador flotando. Es el control: cero JS, cero GPU, y muestra cuánto aporta la tipografía por sí sola. A cambio, de lejos se parece más a una bolsa cualquiera que a peopleflow.tech.",
    shows: ["<b>Qué cambia:</b> se quita la tarjeta con degradado; queda el hero abierto de 01 sin luz detrás. Una sola frase en violeta sólido (regla 2 del presupuesto).", "<b>Compárala con 01:</b> misma composición; la diferencia es solo la aurora."],
    cost: [
      ["JS", "0 KB", "Geist Mono ya se descarga en la bolsa (lo usa el pie), así que el rótulo no agrega fuente."],
      ["GPU", "Ninguna", ""],
      ["Movimiento reducido", "No hay movimiento", ""],
      ["Celular", "Título 40 px, rótulo 11 px", "La misma jerarquía que el hero del sitio en 390."],
      ["Presupuesto de color", "Violeta solo en la frase del título, el CTA y los estados", "Sin degradados ni brillos en la página."],
      ["Caché CDN (S7)", "Nada que montar", S7()],
    ],
  },
  {
    file: "04-side-rays.html", n: "04", title: "Side Rays", hero: "open", effect: "rays",
    fx: ({ theme }) => `<div class="fx fx-rays" aria-hidden="true" data-seed="41" data-props="${props(RAYS_PROPS[theme])}"></div>`,
    tradeoff: "Tu opción modesta: rayos de luz que entran desde la esquina superior derecha, en la escalera violeta, detrás de la barra y del hero, y se apagan entre el buscador y los filtros. Se lee como «luz de marca» sin tocar el contenido; a cambio es un bucle continuo (el presupuesto pide no tener bucles decorativos) y sin degradación por GPU lenta.",
    shows: ["<b>Qué cambia:</b> hero abierto de 03 + Side Rays de React Bits con sus parámetros por defecto y solo los colores cambiados (#B266FF / #9336EA en oscuro; #7B22C9 / #5B1899 con <code>lightMode</code> y opacidad 0,75 en claro, para que la frase violeta del título no baje de 3:1). Una máscara vertical los apaga antes de la fila de filtros.", "<b>Ratón:</b> como en el original, los rayos se inclinan un poco hacia el cursor."],
    cost: [
      ["JS", "≈ 11,3 KB min · 4,6 KB gzip", "SideRays.jsx de React Bits, sin dependencias (WebGL2 directo, sin ogl ni three). React ya está en la app."],
      ["GPU", "4 ruidos + atan/exp por píxel a resolución completa (DPR ≤ 2, tope 2,4 M px), 60 fps continuo", `Sin sondeo ni bajada de calidad. Medido aquí con SwiftShader (CPU, solo para comparar): ${b("rays")}; a 60 fps es ~8× el trabajo por segundo de la aurora de 01. Para producción: DPR 1 y 30 fps.`],
      ["Movimiento reducido", "Un solo fotograma, sin intro, sin vaivén y sin seguir el ratón", "Comportamiento del original; no agenda más cuadros."],
      ["Celular", "Mismos rayos desde la esquina; en táctil no siguen el dedo", "A DPR 3 son ~1 M px por cuadro a 60 fps: conviene fotograma fijo en celular."],
      ["Presupuesto de color", "Escalera violeta, sin cian ni magenta", "Pasa a ser la única luz de la página (no se usa la aurora). Choca con «sin bucles decorativos» (regla 7): proponer detenerlo tras la intro."],
      ["Caché CDN (S7)", "Solo cliente", S7("Componente con next/dynamic ssr:false; el HTML solo lleva un div vacío.")],
    ],
  },
  {
    file: "05-web-threads.html", n: "05", title: "Web Threads", hero: "open-centred", effect: "threads",
    fx: ({ theme }) => `<div class="fx fx-tw" aria-hidden="true"><div class="fx-threads" data-seed="0.6" data-props="${props(THREADS_PROPS[theme])}"></div></div>`,
    tradeoff: "Tu opción llamativa: hilos de luz al centro de la página que se cruzan justo en el buscador y reaccionan al ratón (el hilo más cercano se enciende; un clic en el fondo manda un pulso). Es la más memorable; a cambio pasa por detrás del texto, de la barra y del inicio de los resultados, es la más cara en GPU y en celular no hay ratón.",
    shows: ["<b>Qué cambia:</b> hero centrado; Web Threads de React Bits con sus parámetros por defecto y solo los colores cambiados (#9336EA / #C89BFF con núcleo #F6F2FF; en claro #7B22C9 / #9336EA en <code>lightMode</code> con los ajustes claros del propio demo). El nudo de los hilos cae en el buscador.", "<b>Legibilidad:</b> con los valores por defecto los hilos cruzan el título y el texto (contraste 1:1 medido en el núcleo blanco). Aquí una máscara los deja a toda intensidad en la franja del buscador (opaco) y en los costados, al 16 % detrás del texto, y los apaga en la fila de filtros; el párrafo y el conteo llevan el velo local del sitio. Contraste medido: audit/contrast.json."],
    cost: [
      ["JS", "≈ 16,0 KB min · 6,4 KB gzip", "WebThreads.jsx de React Bits, sin dependencias (WebGL2 directo). React ya está en la app."],
      ["GPU", "Bucle de 6 hilos con sin/cos/pow por píxel, DPR ≤ 2, 60 fps continuo", `Sin sondeo ni bajada de calidad. Medido aquí con SwiftShader (CPU, solo para comparar): ${b("threads")}; a 60 fps es ~80× el trabajo por segundo de la aurora de 01 y ~10× el de Side Rays. Para producción: DPR 1, 30 fps, sondeo como la aurora y fotograma fijo en celular.`],
      ["Movimiento reducido", "Un solo fotograma sin intro ni fase", "En el artboard el ratón tampoco enciende hilos con «Reducido» (el original sí). El original deja un requestAnimationFrame vacío a 60 Hz aunque no dibuje: en producción hay que cortarlo."],
      ["Celular", "Sin hover: solo la fase lenta; un toque en el fondo manda un pulso", "Lo que la define (reaccionar al ratón) no existe en táctil; conviene fotograma fijo."],
      ["Presupuesto de color", "Escalera violeta, sin el rosa del original", "Es luz interactiva sobre el contenido: rompe «la aurora y el CTA mandan» (regla 8) y es un bucle (regla 7)."],
      ["Caché CDN (S7)", "Solo cliente", S7("Componente con next/dynamic ssr:false; la interacción es local al visitante.")],
    ],
  },
];

for (const d of ART) writeFileSync(join(out, d.file), artboard(d));

const manifest = {
  title: "Firma de la bolsa · /vacantes",
  brief: "A /vacantes le falta el estilo especial de PeopleFlow, pero algo puntual («no queremos un árbol de navidad», L21). Cinco formas de llevar la firma del sitio a la parte de arriba de la bolsa: tres propuestas (aurora sin caja, aurora en la tarjeta, solo tipografía) y las dos de React Bits del usuario (Side Rays, Web Threads). Cada una a 1440 oscuro con vacantes, 1440 claro sin vacantes y 390 oscuro con y sin vacantes, con su costo.",
  feature: "odd/tasks/public-board-chrome.md",
  artboards: ART.map((d) => ({ file: d.file, title: `${d.n} · ${d.title}`, tradeoff: d.tradeoff.replace(/<[^>]+>/g, ""), width: 1520, height: 0 })),
};
/* Heights are measured by audit.mjs (rendered page height) and kept here once known. */
const prev = (() => { try { return JSON.parse(readFileSync(join(out, "design.json"), "utf8")); } catch { return null; } })();
for (const a of manifest.artboards) a.height = prev?.artboards?.find((x) => x.file === a.file)?.height || 4000;
writeFileSync(join(out, "design.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("built", ART.map((d) => d.file).join(", "));
