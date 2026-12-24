/* Builds design/board-desktop-card/NN-*.html: node design/board-desktop-card/_src/build.mjs
   S6 of odd/tasks/ui-audit-fixes.md: the compact desktop vacancy card for /vacantes (audit #21) with «Ver vacante» out of
   the solid violet (audit #12: «Buscar» is the only solid). Tokens copied from design/system.md (globals.css light/dark +
   Brand purple ladder). Page chrome mirrors the live board (audit/baseline/*.png); the S10 rays are drawn static here. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..");
const MK = "/tmp/pf-chrome/marketing/src/assets";
const b64 = (p) => readFileSync(p).toString("base64");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ic = (id, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;
const LOGO = { dark: b64(`${MK}/brand/peopleflow-dark.webp`), light: b64(`${MK}/brand/peopleflow-light.webp`) };

/* ---------- content (public projection: title, company, location_label, work_mode, remote_scope, compensation,
   skills_preview/skills_total, published_at; «today» = 2026-12-19, formatRelativePublishedDate) ---------- */
const JOBS = [
  { id: "nomina", title: "Analista de Nómina", company: "Grupo Altavista", ini: "GA", loc: "Cuauhtémoc, Ciudad de México", mode: "Híbrido",
    salary: ["$22,000 – $26,000", "Mensual · Bruto"], skills: ["Nómina", "IMSS", "CONTPAQi"], more: 1, when: "Hace 3 h", iso: "2026-12-19T09:10:00Z", nueva: true, owner: true },
  { id: "montacargas", title: "Operador(a) de Montacargas", company: "Logística Norteña del Golfo", ini: "LN", loc: "Apodaca, Nuevo León", mode: "Presencial",
    salary: ["$14,500 – $16,000", "Mensual · Bruto"], skills: ["Montacargas", "Inventarios"], more: 0, when: "Ayer", iso: "2026-12-18T15:00:00Z", nueva: true, saved: true },
  { id: "backend", title: "Desarrollador(a) Backend Senior para la plataforma de pagos y conciliación bancaria", company: "Soluciones Financieras Integrales del Bajío, S.A.P.I. de C.V.", ini: "SF", loc: null, mode: "Remoto", scope: "Solo desde México",
    salary: null, skills: ["Go", "PostgreSQL", "Kafka"], more: 4, when: "Hace 4 días", iso: "2026-12-15T17:30:00Z" },
  { id: "ventas", title: "Ejecutivo(a) de Ventas B2B", company: "Grupo Industrial Saltillo", ini: "GS", loc: "Monterrey, Nuevo León", mode: "Presencial",
    salary: ["$18,000 – $24,000", "Mensual · Bruto"], skills: ["Ventas B2B", "CRM", "Negociación"], more: 0, when: "Hace 5 días", iso: "2026-12-14T16:00:00Z", saved: true },
  { id: "enfermeria", title: "Enfermera(o) General, turno nocturno", company: "Hospital San Ángel Sur", ini: "HS", loc: "Coyoacán, Ciudad de México", mode: "Presencial",
    salary: ["$16,800", "Mensual · Bruto"], skills: ["Urgencias", "Cuidados intensivos", "Cédula profesional"], more: 0, when: "12 de diciembre de 2026", iso: "2026-12-12T14:00:00Z" },
  { id: "ux", title: "Diseñador(a) UX/UI", company: "Caravana Digital", ini: "CD", loc: "Zapopan, Jalisco", mode: "Híbrido",
    salary: null, skills: ["Figma", "Investigación de usuarios", "Prototipos"], more: 2, when: "10 de diciembre de 2026", iso: "2026-12-10T18:00:00Z" },
  { id: "contable", title: "Auxiliar Contable", company: "Despacho Treviño y Asociados", ini: "DT", loc: "Querétaro, Querétaro", mode: "Presencial",
    salary: ["$13,000 – $15,000", "Mensual · Bruto"], skills: ["Excel", "Conciliaciones", "CFDI 4.0"], more: 1, when: "9 de diciembre de 2026", iso: "2026-12-09T15:00:00Z" },
  { id: "bilingue", title: "Agente de Atención a Clientes Bilingüe", company: "Conecta Contact Center", ini: "CC", loc: null, mode: "Remoto", scope: "Desde cualquier lugar",
    salary: ["$17,000 – $19,000", "Mensual · Bruto"], skills: ["Inglés C1", "Zendesk"], more: 0, when: "8 de diciembre de 2026", iso: "2026-12-08T15:00:00Z" },
];

/* ---------- CSS: tokens (design/system.md) ---------- */
const tokens = `
.lt{--background:#F7F5FB;--foreground:#1A1626;--card:#FFFFFF;--popover:#FFFFFF;
  --primary:oklch(0.491 0.27 292.581);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#F1EEF7;--muted:#F1EEF7;--muted-foreground:#6B6480;--border:#E4DFF0;--input:#E4DFF0;
  --brand-decorative-strong:oklch(0.54 0.15 292.581);--primary-text:var(--primary);
  --brand-wash:color-mix(in oklab,var(--primary) 6%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 10%,var(--card));
  --brand-selected-fg:var(--primary-text);
  --brand-selected-edge:color-mix(in oklab,var(--primary) 40%,var(--card));
  --brand-ring:var(--primary-text);--brand-ring-halo:color-mix(in oklab,var(--primary) 22%,transparent);
  --brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-hero:linear-gradient(180deg,color-mix(in oklab,var(--primary) 9%,var(--background)) 0%,var(--background) 100%);
  --brand-header-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,var(--border)),0 10px 24px -18px color-mix(in srgb,var(--primary) 55%,transparent);
  --ray:color-mix(in oklab,var(--primary) 34%,transparent);
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --card-ring:color-mix(in srgb,var(--foreground) 5%,transparent);color-scheme:light}
.dark{--background:#0C0912;--foreground:#F6F2FF;--card:#15121F;--popover:#1A1626;
  --primary:oklch(0.432 0.232 292.759);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#171226;--muted:#171226;--muted-foreground:#A79FBF;--border:#262233;--input:#262233;
  --brand-decorative-strong:oklch(0.70 0.14 292.759);--primary-text:var(--brand-decorative-strong);
  --brand-wash:color-mix(in oklab,var(--primary) 11%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 24%,var(--card));
  --brand-selected-fg:var(--primary-text);
  --brand-selected-edge:color-mix(in oklab,var(--brand-decorative-strong) 55%,var(--card));
  --brand-ring:var(--primary-text);--brand-ring-halo:color-mix(in oklab,var(--brand-decorative-strong) 30%,transparent);
  --brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-hero:linear-gradient(180deg,color-mix(in oklab,var(--primary) 18%,var(--background)) 0%,var(--background) 100%);
  --brand-header-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 34%,var(--border));
  --ray:color-mix(in oklab,var(--brand-decorative-strong) 30%,transparent);
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --card-ring:color-mix(in srgb,var(--foreground) 10%,transparent);color-scheme:dark}
:root{--font-sans:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--font-mono:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
ul,ol{list-style:none}
a{color:inherit;text-decoration:none}
button,input{font:inherit;color:inherit}
button{cursor:pointer;background:none;border:0}
html{background:#F1EEF7}
body{font-family:var(--font-sans);font-size:14px;line-height:1.5;color:#1A1626;-webkit-font-smoothing:antialiased}
.i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
:focus-visible{outline:2px solid var(--brand-ring,#7008E7);outline-offset:2px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.num{font-variant-numeric:tabular-nums}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:.01ms!important;animation-duration:.01ms!important}}
`;

/* ---------- CSS: artboard chrome (outside the frames) ---------- */
const chrome = `
.ab{width:1800px;padding:40px 40px 80px;display:flex;flex-direction:column;gap:48px}
.intro{display:grid;grid-template-columns:minmax(0,1fr) 620px;gap:40px;align-items:start}
.kicker{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.intro h1{margin-top:12px;font-size:34px;line-height:40px;font-weight:650;letter-spacing:-.03em;color:#1A1626}
.tradeoff{margin-top:12px;font-size:16px;line-height:26px;color:#1A1626;max-width:820px}
.shows{margin-top:16px;display:grid;gap:6px;font-size:14px;line-height:22px;color:#6B6480;max-width:820px}
.shows b{color:#1A1626;font-weight:600}
.metrics{margin-top:22px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;max-width:820px}
.metric{padding:14px 16px;border-radius:14px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0}
.metric dt{font-size:12.5px;line-height:18px;color:#6B6480}
.metric dd{margin-top:4px;font-size:22px;line-height:28px;font-weight:650;letter-spacing:-.02em;color:#1A1626;font-variant-numeric:tabular-nums}
.metric dd small{font-size:13px;font-weight:500;color:#6B6480;letter-spacing:0}
.metric.was dd{color:#6B6480}
.why{padding:22px 24px;border-radius:18px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0}
.why h2{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.why ul{margin-top:14px;display:grid;gap:10px;list-style:disc;padding-left:18px}
.why li{font-size:14px;line-height:21px;color:#1A1626}
.why cite{font-style:normal;color:#6B6480;font-size:12.5px}
.sec{display:flex;flex-direction:column;gap:14px}
.cap{display:grid;gap:3px;max-width:1300px;margin-left:120px}
.cap h2{font-size:17px;line-height:24px;font-weight:600;color:#1A1626}
.cap p{font-size:13.5px;line-height:20px;color:#6B6480}
.fw{display:flex;align-items:flex-start}
.rail{position:relative;width:120px;flex:none;align-self:stretch}
.rail.r{width:150px}
.tick{position:absolute;display:flex;align-items:center;gap:6px;transform:translateY(-50%);font:500 11.5px/1.25 var(--font-mono);color:#6B6480;white-space:nowrap}
.rail:not(.r) .tick{right:8px;text-align:right}
.rail:not(.r) .tick::after{content:"";width:14px;height:1px;background:currentColor}
.rail.r .tick{left:8px}
.rail.r .tick::before{content:"";width:14px;height:1px;background:currentColor}
.tick.fold{color:#7008E7;font-weight:700}
.tick.fold::after,.tick.fold::before{width:22px!important;height:2px!important}
.span{position:absolute;left:10px;width:10px;border:2px solid #7008E7;border-right:0;border-radius:4px 0 0 4px}
.spanlab{position:absolute;left:26px;transform:translateY(-50%);font:700 11.5px/1.3 var(--font-mono);color:#7008E7;white-space:normal;width:90px}
.foldline{position:absolute;left:0;right:0;height:0;border-top:2px dashed #7008E7;pointer-events:none;z-index:5}
.foldline span{position:absolute;right:8px;top:-22px;padding:2px 8px;border-radius:6px;background:#7008E7;color:#FFFFFF;font:600 11px/16px var(--font-mono)}
.frame{position:relative;overflow:hidden;border-radius:14px;flex:none;box-shadow:0 0 0 1px #E4DFF0,0 24px 50px -30px rgb(26 22 38 / .45)}
.vpbadge{position:absolute;left:12px;bottom:12px;z-index:6;padding:4px 10px;border-radius:8px;background:#1A1626;color:#FFFFFF;font:600 11.5px/18px var(--font-mono)}
`;

/* ---------- CSS: the board (inside frames) ---------- */
const board = `
.pg{position:relative;isolation:isolate;background:var(--background);color:var(--foreground);font-family:var(--font-sans);font-size:14px;line-height:20px;min-height:100%}
.pg .wrap{width:100%;max-width:1280px;margin:0 auto;padding-inline:32px}
.w1440 .wrap{padding-inline:112px;max-width:none}
.rays{position:absolute;inset:0 0 auto 0;height:620px;z-index:-1;overflow:hidden;background:var(--brand-hero);
  -webkit-mask-image:linear-gradient(#000 40%,transparent 96%);mask-image:linear-gradient(#000 40%,transparent 96%)}
.rays::before,.rays::after{content:"";position:absolute;top:-180px;right:-120px;width:760px;height:760px;transform:rotate(28deg);
  background:repeating-linear-gradient(90deg,transparent 0 46px,var(--ray) 60px 92px,transparent 120px 150px);filter:blur(18px);opacity:.85;
  -webkit-mask-image:radial-gradient(80% 70% at 85% 10%,#000,transparent 70%);mask-image:radial-gradient(80% 70% at 85% 10%,#000,transparent 70%)}
.rays::after{transform:rotate(36deg);opacity:.5;filter:blur(28px)}
/* header (S6 capsule) */
.hd{padding-top:16px}
.cp{display:flex;align-items:center;gap:4px;height:60px;padding:0 10px 0 24px;border-radius:18px;background:color-mix(in srgb,var(--card) 88%,transparent);box-shadow:0 0 0 1px var(--border),0 10px 30px -20px rgb(26 22 38 / .4)}
.logo{display:inline-block;width:110px;height:44px;background:var(--logo-l) left center / contain no-repeat;margin-right:24px}
.dark .logo{background-image:var(--logo-d)}
.nav{display:flex;gap:2px}
.nav a{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 14px;border-radius:12px;font-size:15px;font-weight:500;color:color-mix(in srgb,var(--foreground) 78%,var(--card))}
.nav a[aria-current]{background:var(--muted);color:var(--foreground);font-weight:600}
.nav .i{width:14px;height:14px}
.hd-r{margin-left:auto;display:flex;align-items:center;gap:8px}
.hbtn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;padding:0 12px;border-radius:12px;border:1px solid var(--border);font-size:14px;font-weight:500;color:var(--foreground)}
.hbtn.ghost{border-color:transparent}
.av{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:999px;background:var(--brand-selected-bg);color:var(--brand-selected-fg);font-size:12px;font-weight:700}
/* hero */
.hero{padding:88px 0 0}
.w1024 .hero{padding-top:72px}.w768 .hero{padding-top:56px}
.eyebrow{font:600 12px/1 var(--font-mono);letter-spacing:.28em;text-transform:uppercase;color:var(--muted-foreground)}
.display{margin-top:20px;font-size:68px;line-height:72px;font-weight:650;letter-spacing:-.035em}
.w1024 .display{font-size:64px;line-height:68px}.w768 .display{margin-top:14px;font-size:42px;line-height:48px}
.display em{font-style:normal;color:var(--brand-decorative-strong)}
.sub{margin-top:18px;font-size:17px;line-height:26px;color:var(--muted-foreground)}
.w768 .sub{margin-top:10px;font-size:16px}
.search{margin-top:44px;display:flex;align-items:center;gap:0;min-height:62px;padding:6px;border-radius:20px;background:var(--card);box-shadow:var(--brand-header-shadow)}
.w768 .search{margin-top:20px;gap:8px;background:none;box-shadow:none;padding:0}
.fld{display:flex;align-items:center;gap:10px;min-height:48px;padding:0 16px;font-size:16px;color:var(--muted-foreground);flex:1;min-width:0}
.fld .i{color:var(--muted-foreground)}
.fld input{all:unset;flex:1;min-width:0;font-size:16px;color:var(--foreground)}
.fld input::placeholder{color:var(--muted-foreground)}
.fld.loc{flex:0 0 34%;border-left:1px solid var(--border)}
.fld.loc .chev{margin-left:auto}
.w768 .fld.q{border-radius:18px;background:var(--card);box-shadow:var(--brand-header-shadow)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:18px;font-size:14px;font-weight:500;white-space:nowrap}
.btn.solid{background:var(--brand-solid);color:var(--brand-solid-fg);min-height:48px;padding:0 20px}
.btn.outline{border:1px solid color-mix(in oklab,var(--foreground) 18%,var(--card));background:var(--card);color:var(--foreground)}
.btn.outline:hover{background:var(--muted)}
.btn.outline .i{color:var(--muted-foreground)}
.btn.icon{width:44px;flex:none;padding:0;border-radius:14px;color:var(--muted-foreground)}
.btn.icon:hover{background:var(--muted)}
.btn.icon[aria-pressed="true"]{color:var(--brand-selected-fg)}
.btn.icon[aria-pressed="true"] .i{fill:currentColor}
.count{margin-top:14px;font-size:14px;color:var(--muted-foreground)}
.count b{color:var(--foreground);font-weight:600}
.fbar{margin-top:28px;display:flex;align-items:center;gap:8px;padding-bottom:14px;border-bottom:1px solid var(--border)}
.w768 .fbar{margin-top:16px}
.seg{display:inline-flex;gap:2px;padding:0;border-radius:14px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border)}
.w768 .seg{display:flex;width:100%}
.w768 .seg button{flex:1}
.seg button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 16px;border-radius:14px;font-size:14px;font-weight:500;color:color-mix(in srgb,var(--foreground) 78%,var(--card))}
.seg button[aria-checked="true"]{background:var(--brand-selected-bg);color:var(--brand-selected-fg);font-weight:600;box-shadow:inset 0 0 0 1px var(--brand-selected-edge)}
.seg button .i{width:14px;height:14px}
.vsep{width:1px;height:28px;background:var(--border);margin:0 6px}
.grp{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;font-weight:500}
.grp .i{color:var(--muted-foreground)}
.grp .chev{width:14px;height:14px}
/* list head */
.lh{display:flex;align-items:center;gap:16px;padding-top:28px}
.lh h3{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.01em}
.sort{margin-left:auto;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;color:var(--muted-foreground)}
.sort b{color:var(--foreground);font-weight:600}
.pgl{margin-top:6px;font-size:14px;color:var(--muted-foreground)}
.list{margin-top:18px;display:flex;flex-direction:column;gap:16px;container-type:inline-size}
.list.flush{margin-top:0}
.pager{display:flex;align-items:center;justify-content:center;gap:6px;padding:32px 0 64px}
.pager a{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:0 12px;border-radius:14px;font-size:14px;font-weight:500;color:var(--foreground)}
.pager a[aria-current]{background:var(--brand-selected-bg);color:var(--brand-selected-fg);font-weight:600;box-shadow:inset 0 0 0 1px var(--brand-selected-edge)}
.pager .gap{color:var(--muted-foreground);padding:0 4px}
.pager .edge{border:1px solid var(--border);background:var(--card)}

/* ===== 01 · compact card ===== */
.vc{position:relative;display:grid;grid-template-columns:48px minmax(0,1fr) auto;grid-template-areas:"logo head sal" "logo meta sal" ". tags act";
  column-gap:16px;padding:20px 24px;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);overflow-wrap:anywhere}
.tile{grid-area:logo;display:grid;place-items:center;width:48px;height:48px;border-radius:14px;background:var(--muted);box-shadow:inset 0 0 0 1px var(--border);font-size:14px;font-weight:650;color:var(--muted-foreground);letter-spacing:.02em}
.head{grid-area:head;min-width:0}
.ttl{display:flex;align-items:baseline;gap:10px;min-width:0}
.ttl h3,.ttl h4{font-size:18px;line-height:26px;font-weight:600;letter-spacing:-.01em;min-width:0}
.ttl a{border-radius:4px}
.ttl a:hover{color:var(--brand-decorative-strong)}
.badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:8px;background:var(--muted);color:var(--foreground);font-size:12px;font-weight:500;line-height:1;white-space:nowrap;flex:none;transform:translateY(-2px)}
.co{font-size:14px;line-height:20px;color:var(--muted-foreground)}
.meta{grid-area:meta;margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 18px;font-size:14px;line-height:20px;color:var(--muted-foreground)}
.meta span{display:inline-flex;align-items:center;gap:6px}
.meta .lm{color:var(--foreground)}
.sal{grid-area:sal;text-align:right;min-width:200px}
.amt{font-size:18px;line-height:26px;font-weight:650;letter-spacing:-.01em;white-space:nowrap}
.amt small{font-size:13px;font-weight:500;color:var(--muted-foreground);letter-spacing:0}
.cad{font-size:13px;line-height:20px;color:var(--muted-foreground)}
.nosal{font-size:14px;line-height:26px;color:var(--muted-foreground)}
.tags{grid-area:tags;margin-top:14px;display:flex;flex-wrap:wrap;align-items:center;gap:6px;align-self:center;min-width:0}
.chip{display:inline-flex;align-items:center;min-height:24px;padding:2px 9px;border-radius:8px;background:var(--secondary);box-shadow:inset 0 0 0 1px var(--border);color:var(--foreground);font-size:12px;line-height:16px;font-weight:500}
.chip.more{background:none;box-shadow:none;color:var(--muted-foreground);padding:2px 4px}
.act{grid-area:act;margin-top:14px;display:flex;align-items:center;justify-content:flex-end;gap:8px}
/* narrow container (768 board: list ≈ 704 px) */
@container (max-width:760px){
  .vc{grid-template-columns:48px minmax(0,1fr) auto;grid-template-areas:"logo head head" "logo meta meta" ". sal sal" ". tags act";padding:18px 20px}
  .sal{text-align:left;min-width:0;margin-top:8px;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}
  .cad::before{content:"· "}
  .nosal{line-height:20px}
  .tags{margin-top:12px}
  .act{margin-top:12px}
}

/* ===== 02 · dense rows ===== */
.dl{margin-top:18px;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);overflow:hidden}
.list.dense{gap:0}
.dr{position:relative;display:grid;grid-template-columns:40px minmax(0,1fr) 210px 196px;grid-template-areas:"logo head sal act" "logo meta sal act" ". tags when act";
  column-gap:16px;padding:20px 24px;border-top:1px solid var(--border);overflow-wrap:anywhere}
.dr:first-child{border-top:0}
.rec .dr{grid-template-columns:40px minmax(0,1fr) 210px 252px}
.dr .tile{width:40px;height:40px;border-radius:12px;font-size:13px}
.dr .ttl h3,.dr .ttl h4{font-size:16px;line-height:24px}
.dr .meta{margin-top:2px;gap:4px 14px}
.dr .meta .co2{color:var(--foreground)}
.dr .sal{min-width:0;text-align:right}
.dr .amt{font-size:15px;line-height:24px}
.dr .amt small{font-size:12px}
.dr .nosal{font-size:13px;line-height:24px}
.dr .when{grid-area:when;margin-top:8px;align-self:center;text-align:right;font-size:13px;line-height:20px;color:var(--muted-foreground)}
.dr .tags{margin-top:10px}
.dr .chip{min-height:22px;padding:1px 8px}
.dr .act{margin-top:0;align-self:center;padding-left:8px}
@container (max-width:760px){
  .dr,.rec .dr{grid-template-columns:40px minmax(0,1fr) auto;grid-template-areas:"logo head act" "logo meta act" ". sal when" ". tags tags"}
  .dr .sal{text-align:left;margin-top:6px;display:flex;gap:6px;align-items:baseline}
  .dr .when{margin-top:6px}
  .dr .cad{display:none}
}
`;

/* ---------- markup ---------- */
const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></symbol>
<symbol id="i-chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-left" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol>
<symbol id="i-right" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
<symbol id="i-bookmark" viewBox="0 0 24 24"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></symbol>
<symbol id="i-pencil" viewBox="0 0 24 24"><path d="M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/><path d="m15 5 4 4"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></symbol>
<symbol id="i-brief" viewBox="0 0 24 24"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></symbol>
<symbol id="i-money" viewBox="0 0 24 24"><rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></symbol>
<symbol id="i-sort" viewBox="0 0 24 24"><path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/></symbol>
<symbol id="i-monitor" viewBox="0 0 24 24"><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></symbol>
<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 12h16M4 6h16M4 18h16"/></symbol>
</svg>`;

/* role: "candidate" (bookmarks, some saved) | "recruiter" (no bookmarks, «Editar» on her company's card) */
function where(j) { return j.loc ? `${esc(j.loc)} · ${j.mode}` : `${j.mode} · ${esc(j.scope)}`; }
function actions(j, role, p) {
  const t = esc(j.title);
  const view = `<a class="btn outline" href="#${p}-${j.id}">Ver vacante<span class="sr-only">: ${t}</span>${ic("arrow")}</a>`;
  if (role === "recruiter") return j.owner
    ? `<a class="btn outline" href="#${p}-${j.id}-editar" aria-label="Editar vacante &quot;${t}&quot;">${ic("pencil")}Editar</a>${view}`
    : view;
  const saved = !!j.saved;
  return `<button type="button" class="btn icon" aria-pressed="${saved}" aria-label="Guardar ${t}" title="${saved ? "Guardada" : "Guardar"}">${ic("bookmark")}</button>${view}`;
}
function salary(j) {
  return j.salary
    ? `<p class="amt num">${j.salary[0]} <small>MXN</small></p><p class="cad">${j.salary[1]}</p>`
    : `<p class="nosal">Sueldo no publicado</p>`;
}
function tags(j) {
  return `<ul class="tags" aria-label="Habilidades">${j.skills.map((s) => `<li class="chip">${esc(s)}</li>`).join("")}${j.more ? `<li class="chip more" aria-label="${j.more} habilidades más">+${j.more}</li>` : ""}</ul>`;
}
function card(j, role, p) {
  return `<li><article class="vc" data-card aria-labelledby="${p}-${j.id}-t">
  <div class="tile" aria-hidden="true">${j.ini}</div>
  <div class="head"><div class="ttl"><h3 id="${p}-${j.id}-t"><a href="#${p}-${j.id}">${esc(j.title)}</a></h3>${j.nueva ? `<span class="badge">Nueva</span>` : ""}</div>
    <p class="co">${esc(j.company)}</p></div>
  <p class="meta"><span class="lm">${ic(j.loc ? "pin" : "globe")}${where(j)}</span><span>${ic("clock")}<time datetime="${j.iso}">${j.when}</time></span></p>
  <div class="sal">${salary(j)}</div>
  ${tags(j)}
  <div class="act">${actions(j, role, p)}</div>
</article></li>`;
}
function row(j, role, p) {
  return `<li class="dr" data-card><article style="display:contents" aria-labelledby="${p}-${j.id}-t">
  <div class="tile" aria-hidden="true">${j.ini}</div>
  <div class="head"><div class="ttl"><h3 id="${p}-${j.id}-t"><a href="#${p}-${j.id}">${esc(j.title)}</a></h3>${j.nueva ? `<span class="badge">Nueva</span>` : ""}</div></div>
  <p class="meta"><span class="co2">${esc(j.company)}</span><span>${ic(j.loc ? "pin" : "globe")}${where(j)}</span></p>
  <div class="sal">${salary(j)}</div>
  <p class="when"><time datetime="${j.iso}">${j.when}</time></p>
  ${tags(j)}
  <div class="act">${actions(j, role, p)}</div>
</article></li>`;
}

function header(w, role, p) {
  const acct = role === "recruiter"
    ? `<a class="hbtn" href="#${p}-panel">Mi panel</a><button type="button" class="hbtn ghost" aria-label="Cuenta de Daniela Ríos"><span class="av">DR</span>${ic("chev")}</button>`
    : `<button type="button" class="hbtn ghost" aria-label="Cuenta de Mariana Torres"><span class="av">MT</span>Mariana${ic("chev")}</button>`;
  if (w < 1280) return `<div class="hd wrap"><div class="cp"><a class="logo" href="#${p}" aria-label="PeopleFlow, inicio"></a>
    <div class="hd-r"><button type="button" class="hbtn" aria-label="Tema: sistema">${ic("monitor")}</button><button type="button" class="hbtn" aria-label="Abrir menú">${ic("menu")}</button></div></div></div>`;
  return `<div class="hd wrap"><div class="cp"><a class="logo" href="#${p}" aria-label="PeopleFlow, inicio"></a>
    <nav class="nav" aria-label="Sitio (${p})"><a href="#${p}-empresas">Para empresas</a><a href="#${p}-busca">Busca empleo${ic("chev")}</a><a href="#${p}-vac" aria-current="page">Vacantes</a></nav>
    <div class="hd-r">${acct}<button type="button" class="hbtn" aria-label="Tema: sistema">${ic("monitor")}</button></div></div></div>`;
}
function hero(w, p) {
  const narrow = w < 1024;
  const search = narrow
    ? `<div class="search"><label class="fld q">${ic("search")}<input type="search" placeholder="Puesto o palabra clave" aria-label="Puesto o palabra clave"></label><button type="button" class="grp">${ic("sliders")}Filtros</button></div>`
    : `<div class="search" role="search"><label class="fld q">${ic("search")}<input type="search" placeholder="Puesto o palabra clave" aria-label="Puesto o palabra clave"></label>
       <button type="button" class="fld loc" aria-haspopup="listbox">${ic("pin")}Estado o municipio${ic("chev", "chev")}</button>
       <button type="button" class="btn solid">${ic("search")}Buscar</button></div>`;
  const groups = narrow ? "" : `<span class="vsep" aria-hidden="true"></span>
       <button type="button" class="grp">${ic("pin")}Ubicación${ic("chev", "chev")}</button><button type="button" class="grp">${ic("brief")}Condiciones${ic("chev", "chev")}</button>
       <button type="button" class="grp">${ic("money")}Salario${ic("chev", "chev")}</button><button type="button" class="grp">${ic("user")}Tu perfil${ic("chev", "chev")}</button>`;
  return `<div class="hero wrap"><p class="eyebrow">Bolsa de trabajo</p>
    <p class="display">Encuentra tu próximo <em>trabajo.</em></p>
    <p class="sub">Busca por puesto y lugar; afina con los filtros de abajo.</p>
    ${search}
    <p class="count"><b class="num">128</b> vacantes publicadas</p>
    <div class="fbar"><div class="seg" role="radiogroup" aria-label="Modalidad (${p})">
      <button type="button" role="radio" aria-checked="true">${ic("check")}Todas</button><button type="button" role="radio" aria-checked="false" tabindex="-1">Presencial</button><button type="button" role="radio" aria-checked="false" tabindex="-1">Híbrido</button><button type="button" role="radio" aria-checked="false" tabindex="-1">Remoto</button></div>${groups}</div></div>`;
}
function listHead() {
  return `<div class="lh"><h2 class="lhh" style="font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.01em">Vacantes disponibles</h2><button type="button" class="sort">${ic("sort")}Ordenar: <b>Recientes</b>${ic("chev")}</button></div>
    <p class="pgl">Página 1 de 13 · 1–10 de 128</p>`;
}
function pager(p) {
  return `<nav class="pager" aria-label="Páginas (${p})"><a class="edge" href="#${p}-prev" aria-label="Página anterior">${ic("left")}</a><a href="#${p}-1" aria-current="page">1</a><a href="#${p}-2">2</a><a href="#${p}-3">3</a><span class="gap" aria-hidden="true">…</span><a href="#${p}-13">13</a><a class="edge" href="#${p}-next">Siguiente${ic("right")}</a></nav>`;
}
function items(kind, role, p, from = 0, n = JOBS.length) {
  const js = JOBS.slice(from, from + n);
  return kind === "dense"
    ? `<div class="dl"><ul class="list dense flush${role === "recruiter" ? " rec" : ""}" aria-label="Vacantes (${p})">${js.map((j) => row(j, role, p)).join("")}</ul></div>`
    : `<ul class="list" aria-label="Vacantes (${p})">${js.map((j) => card(j, role, p)).join("")}</ul>`;
}

/* A frame. full: whole page (header → pager); list: viewport scrolled inside the list. */
function frame({ kind, w, h, theme, role, mode, title, note, p, from = 0 }) {
  const top = mode === "full"
    ? `<div class="rays" aria-hidden="true"></div>${header(w, role, p)}${hero(w, p)}<div class="wrap">${listHead()}${items(kind, role, p)}${pager(p)}</div>`
    : `<div class="wrap" style="padding-top:16px">${items(kind, role, p, from)}</div>`;
  return `<section class="sec" aria-labelledby="${p}-cap">
  <div class="cap"><h2 id="${p}-cap">${title}</h2><p>${note}</p></div>
  <div class="fw"><div class="rail" data-rail-l></div>
    <div class="frame" data-frame data-w="${w}" data-h="${h}" data-mode="${mode}" data-kind="${kind}" style="width:${w}px${mode === "full" ? "" : `;height:${h}px`}">
      <div class="pg ${theme} w${w}" style="${mode === "full" ? "" : `height:${h}px`}">${top}</div>
    </div>
    <div class="rail r" data-rail-r></div></div>
</section>`;
}

/* Live measurement: card heights, fold lines and cards per screen (fills the rails and the metrics). */
const measure = `(() => {
  const GAP = 16;
  const res = {};
  document.querySelectorAll("[data-frame]").forEach((fr, idx) => {
    const fw = fr.parentElement, L = fw.querySelector("[data-rail-l]"), R = fw.querySelector("[data-rail-r]");
    const W = +fr.dataset.w, H = +fr.dataset.h, full = fr.dataset.mode === "full", dense = fr.dataset.kind === "dense";
    const top0 = fr.getBoundingClientRect().top;
    const cards = [...fr.querySelectorAll("[data-card]")];
    const hs = cards.map((c) => Math.round(c.getBoundingClientRect().height));
    const gap = dense ? 0 : GAP;
    cards.forEach((c, i) => {
      const b = c.getBoundingClientRect();
      if (b.top - top0 > fr.clientHeight) return;
      const t = document.createElement("span");
      t.className = "tick";
      t.style.top = (b.top - top0 + b.height / 2) + "px";
      t.textContent = hs[i] + " px";
      R.appendChild(t);
    });
    const typical = hs.slice().sort((a, b) => a - b)[Math.floor(hs.length / 2)];
    const per = H / (typical + gap);
    const m = { w: W, h: H, heights: hs, median: typical, min: Math.min(...hs), max: Math.max(...hs), perScreen: Math.round(per * 10) / 10 };
    if (full) {
      const first = cards[0].getBoundingClientRect().top - top0;
      m.firstCardY = Math.round(first);
      for (const y of [H, 2 * H]) {
        if (y > fr.clientHeight) break;
        const line = document.createElement("div");
        line.className = "foldline"; line.style.top = y + "px";
        line.innerHTML = "<span>" + (y === H ? "Pliegue " + W + " × " + H : "Segunda pantalla") + "</span>";
        fr.appendChild(line);
      }
      /* how many cards fit in one screen once the list reaches the top */
      let y = 0, n = 0; for (const h of hs) { if (y + h > H) break; y += h + gap; n++; }
      m.fullyVisibleScrolled = n;
      const s = document.createElement("div"); s.className = "span";
      const a = cards[0].getBoundingClientRect().top - top0;
      s.style.top = a + "px"; s.style.height = Math.min(H, fr.clientHeight - a) + "px"; L.appendChild(s);
      const l = document.createElement("span"); l.className = "spanlab"; l.style.top = (a + H / 2) + "px";
      l.textContent = "900 px al bajar: " + n + " completas"; L.appendChild(l);
    } else {
      let n = 0; cards.forEach((c) => { const b = c.getBoundingClientRect(); if (b.top - top0 >= 0 && b.bottom - top0 <= H) n++; });
      m.fullyVisible = n;
      const s = document.createElement("div"); s.className = "span"; s.style.top = "0px"; s.style.height = H + "px"; L.appendChild(s);
      const l = document.createElement("span"); l.className = "spanlab"; l.style.top = (H / 2) + "px";
      l.textContent = n + " completas en " + H + " px"; L.appendChild(l);
    }
    res[fr.closest("section").querySelector("h2").id] = m;
  });
  window.__measure = res;
  document.querySelectorAll("[data-m]").forEach((el) => {
    const [id, key] = el.dataset.m.split(":"); const v = res[id] && res[id][key];
    if (v !== undefined) el.textContent = String(v).replace(".", ",");
  });
})();`;

function artboard({ n, slug, title, kind, tradeoff, shows, why, metricsNote }) {
  const P = (s) => `a${n}-${s}`;
  const frames = [
    frame({ kind, w: 1440, h: 900, theme: "lt", role: "candidate", mode: "full", p: P("1440l"),
      title: "1440 · claro · candidata con sesión — página completa",
      note: "Mariana tiene dos vacantes guardadas (marcador relleno, aria-pressed). La línea punteada es el pliegue de 1440 × 900; el corchete marca una pantalla de 900 px una vez que la lista llega arriba." }),
    frame({ kind, w: 1440, h: 900, theme: "dark", role: "recruiter", mode: "list", p: P("1440d"), from: 0,
      title: "1440 · oscuro · reclutadora con sesión — una pantalla dentro de la lista",
      note: "Daniela (Grupo Altavista) ve «Editar» solo en su vacante; sin marcadores para la reclutadora, como hoy (S3). «Ver vacante» de contorno en todas." }),
    frame({ kind, w: 1024, h: 768, theme: "lt", role: "candidate", mode: "list", p: P("1024l"), from: 1,
      title: "1024 · claro · candidata — una pantalla dentro de la lista",
      note: "Misma tarjeta; la columna de sueldo sigue a la derecha. Título largo y razón social larga en la tercera." }),
    frame({ kind, w: 1024, h: 768, theme: "dark", role: "candidate", mode: "list", p: P("1024d"), from: 1,
      title: "1024 · oscuro · candidata — una pantalla dentro de la lista",
      note: "Marcador guardado en --brand-selected-fg (5,85:1 sobre la tarjeta); la tarjeta no lleva tinte ni borde violeta (Presupuesto de marca, regla 1)." }),
    frame({ kind, w: 768, h: 1024, theme: "lt", role: "candidate", mode: "full", p: P("768l"),
      title: "768 · claro · candidata — página completa",
      note: "Con la lista a ≈ 704 px el sueldo baja a su propia línea y «Ver vacante» toma el ancho restante. Debajo de 768 sigue la tarjeta de celular de S11." }),
  ].join("");
  return `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Tarjeta de escritorio · /vacantes</title>
<style>${tokens}${chrome}${board}
.pg{--logo-d:url(data:image/webp;base64,${LOGO.dark});--logo-l:url(data:image/webp;base64,${LOGO.light})}</style></head>
<body>${sprite}
<main class="ab">
  <header class="intro">
    <div>
      <p class="kicker">S6 · Tarjeta de vacante en escritorio · ${n}</p>
      <h1>${title}</h1>
      <p class="tradeoff">${tradeoff}</p>
      <div class="shows">${shows}</div>
      <dl class="metrics">
        <div class="metric was"><dt>Hoy en 1440 (1,9 por pantalla)</dt><dd class="num">458 <small>px</small></dd></div>
        <div class="metric"><dt>Altura en 1440 (mín.–máx. <span data-m="${P("1440l")}-cap:min">—</span>–<span data-m="${P("1440l")}-cap:max">—</span>)</dt><dd class="num"><span data-m="${P("1440l")}-cap:median">—</span> <small>px</small></dd></div>
        <div class="metric"><dt>Completas en 1440 × 900 (<span data-m="${P("1440l")}-cap:perScreen">—</span> en promedio)</dt><dd class="num"><span data-m="${P("1440d")}-cap:fullyVisible">—</span></dd></div>
        <div class="metric"><dt>Completas en 1024 × 768 / 768 × 1024</dt><dd class="num"><span data-m="${P("1024l")}-cap:fullyVisible">—</span> / <span data-m="${P("768l")}-cap:fullyVisibleScrolled">—</span></dd></div>
      </dl>
      <p class="shows" style="margin-top:10px">${metricsNote}</p>
    </div>
    <aside class="why" aria-labelledby="a${n}-why"><h2 id="a${n}-why">Por qué</h2><ul>${why}</ul></aside>
  </header>
  ${frames}
</main>
<script>${measure}</script>
</body></html>`;
}

const WHY_COMMON = `
<li>La tarjeta de escritorio mide hoy ≈ 458 px: en 1440 × 900 caben 1,9 vacantes. <cite>Auditoría #21 «Tarjeta de vacante alta en escritorio → versión compacta (~180 px) como en celular», encontrada por las dos skills.</cite></li>
<li>«Ver vacante» sólido en cada tarjeta suma un bloque violeta por vacante. Pasa a contorno; «Buscar» queda como el único sólido de la pantalla. La opción elegida en «Todas» y la página actual pasan a tinte con palomita. <cite>Auditoría #12 «Un solo sólido por pantalla («Buscar»); el resto neutro o contorno».</cite></li>
<li>Misma jerarquía que la tarjeta de celular de S11: título, empresa, «lugar · modalidad», sueldo, acciones; la descripción, los beneficios, el contrato/nivel/área, los postulantes y las preguntas de filtro viven solo en el detalle. <cite>S6 · L2 «Sí, compacta como recomiendas».</cite></li>
<li>Sin sueldo, la tarjeta lo dice en gris («Sueldo no publicado»), sin hueco ni ícono de alerta: no castiga a la empresa ni engaña a quien busca. <cite>unslop-anything · Verdad.</cite></li>`;

const A1 = artboard({
  n: "01", kind: "card", title: "01 · Compacta",
  tradeoff: "La recomendación aprobada (L2): una tarjeta por vacante de ≈ 172 px con logo/iniciales, título, empresa, «lugar · modalidad», fecha, sueldo a la derecha, hasta 3 habilidades y, abajo a la derecha, guardar + «Ver vacante» de contorno. Se ven 4 vacantes completas por pantalla en lugar de 1,9 y se conserva la tarjeta de 18 px que el usuario quiso mantener (S5 de vacantes-redesign). A cambio, la tarjeta ya no adelanta la descripción, los beneficios ni las preguntas de filtro: para eso hay que abrir el detalle.",
  shows: `<p><b>Muestra:</b> 1440 claro (página completa, candidata con 2 guardadas), 1440 oscuro (reclutadora con «Editar» en su vacante), 1024 claro y oscuro, 768 claro. Vacantes con y sin sueldo, remota/híbrida/presencial, «Nueva», título y razón social largos.</p>
<p><b>Anatomía:</b> padding 20 × 24 · logo 48 px · título 18/26 600 · empresa 14 muted · meta 14 con ícono · sueldo 18/650 + «MXN» y periodicidad 13 · chips 12/500 · acciones 44 px.</p>`,
  why: WHY_COMMON,
  metricsNote: "Alturas medidas en vivo en este artboard (regla derecha de cada marco); las que pasan de ≈ 172 px son las de título en dos líneas o, en 768, las que bajan el sueldo a su propia línea.",
});
const A2 = artboard({
  n: "02", kind: "dense", title: "02 · Compacta en lista densa",
  tradeoff: "Para comparar: filas de ≈ 120 px dentro de una sola superficie con divisores, al estilo Indeed / Get on Board. Logo de 40 px, título 16/24, «empresa · lugar · modalidad» en una línea, sueldo y fecha en una columna alineada a la derecha (se comparan de un vistazo) y las acciones centradas al final. Caben ≈ 7 vacantes por pantalla. A cambio, la bolsa se ve más como una tabla que como el resto de PeopleFlow: se pierde la tarjeta de 18 px que el usuario quiso mantener, el título largo pelea con la columna de sueldo y en 768 la fila ya necesita tres líneas.",
  shows: `<p><b>Muestra:</b> los mismos cinco marcos y las mismas vacantes que 01, para comparar lado a lado.</p>
<p><b>Anatomía:</b> fila 20 × 24 · logo 40 px · título 16/24 600 · meta 14 · columna derecha 210 px (sueldo 15/650, fecha 13) · chips 12 · acciones 44 px.</p>`,
  why: WHY_COMMON + `<li>Más densidad sirve a quien compara muchas vacantes parecidas (sueldo y fecha alineados en columna). <cite>gentle-ui-design · browse-and-compare «Compact aligned rows».</cite></li>`,
  metricsNote: "Alturas medidas en vivo; en 02 no hay hueco entre filas (divisor de 1 px), por eso el cálculo por pantalla usa la altura sola.",
});
writeFileSync(join(out, "01-compacta.html"), A1);
writeFileSync(join(out, "02-compacta-lista-densa.html"), A2);
console.log("ok", A1.length, A2.length);
