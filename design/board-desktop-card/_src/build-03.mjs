/* Artboard 03 «Compacta con violeta» (L17, odd/tasks/ui-audit-fixes.md T6):
   node design/board-desktop-card/_src/build-03.mjs → design/board-desktop-card/03-compacta-con-violeta.html
   Self-contained. Tokens: frontend/src/app/globals.css after T4 (brand violet #9336EA in both themes, --primary-text
   #7B22C9 light / --brand-decorative-strong dark ≈ #A28CED, the «Brand purple» ladder). The card mirrors the implemented
   card 01 (branch feat/board-card-compact: PublicVacancyCard.tsx, PublicVacancyHeader.tsx, public-vacancy-layout.ts). */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "..");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ic = (id, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;

/* ---------- edge-case data (the fixture /vacantes?q=tarjeta-casos, «today» 2026-12-19) ---------- */
const JOBS = [
  { id: "nomina", title: "Analista de Nómina", company: "Grupo Altavista", ini: "GA", logo: true, loc: "Cuauhtémoc, Ciudad de México", mode: "Híbrido",
    salary: { ends: ["$22,000", "$26,000"], cur: "MXN", cad: "Mensual · Bruto" }, skills: ["Nómina", "IMSS", "CONTPAQi"], total: 4,
    when: "Hace 3 h", iso: "2026-12-19T09:10:00Z", nueva: true, owner: true, saved: true },
  { id: "backend", title: "Desarrollador(a) Backend Senior para la plataforma de pagos, cobranza y conciliación bancaria en tiempo real con equipos distribuidos en México, Colombia y Argentina; guardias rotativas, viajes cortos",
    company: "Soluciones Financieras Integrales del Bajío para la Banca de Desarrollo, el Comercio Exterior y los Servicios Fiduciarios de Inversión Regional", ini: "SF",
    loc: null, mode: "Remoto", scope: "Solo desde México, Colombia y 2 más", salary: null, skills: ["Go", "PostgreSQL", "Kafka"], total: 9,
    when: "Hace 4 días", iso: "2026-12-15T17:30:00Z" },
  { id: "logistica", title: "Gerente regional de operaciones logísticas", company: "Logística Norteña del Golfo", ini: "LN",
    loc: "San Nicolás de los Garza, Nuevo León, Zona Metropolitana Extendida Noreste", mode: "Presencial",
    salary: { ends: ["$1,234,567", "$98,765,432"], cur: "USD", cad: "Anual · Bruto" }, skills: ["Conciliación bancaria multimoneda", "Gestión de almacenes de alto volumen", "Power BI"], total: 3,
    when: "Ayer", iso: "2026-12-18T15:00:00Z", nueva: true },
  { id: "enfermeria", title: "Enfermera(o) General, turno nocturno", company: "Hospital San Ángel Sur", ini: "HS", loc: "Coyoacán, Ciudad de México", mode: "Presencial",
    salary: { ends: ["$185.50"], cur: "MXN", cad: "Por hora · Neto" }, skills: [], total: 0, when: "10 de diciembre de 2026", iso: "2026-12-10T14:00:00Z" },
  { id: "contable", title: "Auxiliar Contable", company: "Despacho Treviño y Asociados", ini: "DT", loc: null, mode: "Remoto", salary: null, skills: [], total: 0,
    when: "20 de noviembre de 2026", iso: "2026-11-20T15:00:00Z" },
  { id: "plataformas", title: "Ingeniería de Plataformas para la plataformaoperativadedatosyobservabilidadintegraldistribuida", company: "Caravana Digital", ini: "CD",
    loc: "Zapopan, Jalisco", mode: "Presencial", salary: { ends: ["$45,000", "$60,000"], cur: "MXN", cad: "Mensual · Bruto" }, skills: ["Observabilidad"], total: 12,
    when: "Hace 12 min", iso: "2026-12-19T11:48:00Z", nueva: true },
];
/* forced states shown in every list frame: card 2 hovered, card 3 «Ver vacante» with keyboard focus */
const HOVER = "backend", FOCUS = "logistica";

/* ---------- tokens (globals.css after T4) ---------- */
const tokens = `
.lt{--background:#F7F5FB;--foreground:#1A1626;--card:#FFFFFF;--primary:#9336EA;--primary-foreground:#FFFFFF;
  --secondary:#F1EEF7;--muted:#F1EEF7;--muted-foreground:#6B6480;--border:#E4DFF0;
  --brand-decorative-strong:oklch(0.54 0.15 292.581);--primary-text:#7B22C9;
  --brand-wash:color-mix(in oklab,var(--primary) 6%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 10%,var(--card));
  --brand-selected-fg:var(--primary-text);
  --brand-selected-edge:color-mix(in oklab,var(--primary) 40%,var(--card));
  --brand-ring:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --selection:var(--primary);
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --card-ring:color-mix(in srgb,var(--foreground) 5%,transparent);color-scheme:light}
.dark{--background:#0C0912;--foreground:#F6F2FF;--card:#15121F;--primary:#9336EA;--primary-foreground:#FFFFFF;
  --secondary:#171226;--muted:#171226;--muted-foreground:#A79FBF;--border:#262233;
  --brand-decorative-strong:oklch(0.70 0.14 292.759);--primary-text:var(--brand-decorative-strong);
  --brand-wash:color-mix(in oklab,var(--primary) 11%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 24%,var(--card));
  --brand-selected-fg:var(--primary-text);
  --brand-selected-edge:color-mix(in oklab,var(--brand-decorative-strong) 55%,var(--card));
  --brand-ring:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --selection:var(--primary-text);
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
:focus-visible{outline:2px solid var(--brand-ring,#7B22C9);outline-offset:2px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.num{font-variant-numeric:tabular-nums}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:.01ms!important}}
`;

/* ---------- artboard chrome (outside the frames) ---------- */
const COLW = 1440, GAP = 48;
const chrome = `
.ab{width:${3 * COLW + 2 * GAP + 80}px;padding:40px 40px 96px;display:flex;flex-direction:column;gap:56px}
.kicker{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.intro{display:grid;grid-template-columns:${COLW}px minmax(0,1fr);gap:${GAP}px;align-items:start}
.intro h1{margin-top:12px;font-size:34px;line-height:40px;font-weight:650;letter-spacing:-.03em;color:#1A1626}
.lede{margin-top:12px;font-size:16px;line-height:26px;color:#1A1626;max-width:1100px}
.lede+.lede{margin-top:8px}
.box{padding:22px 24px;border-radius:18px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0}
.box h2{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.box ul{margin-top:14px;display:grid;gap:8px;list-style:disc;padding-left:18px}
.box li{font-size:14px;line-height:21px;color:#1A1626}
.box li b{font-weight:600}
.cols{display:grid;grid-template-columns:repeat(3,${COLW}px);gap:${GAP}px;align-items:start}
.note{padding:24px 28px;border-radius:18px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0;display:grid;grid-template-columns:minmax(0,1fr) 560px;gap:32px}
.note h2{font-size:22px;line-height:30px;font-weight:650;letter-spacing:-.02em;color:#1A1626}
.note .tr{margin-top:6px;font-size:14.5px;line-height:22px;color:#1A1626}
.note h3{margin-top:16px;font:600 11.5px/1 var(--font-mono);letter-spacing:.18em;text-transform:uppercase;color:#6B6480}
.note ul{margin-top:10px;display:grid;gap:6px;list-style:disc;padding-left:18px;font-size:14px;line-height:21px;color:#1A1626}
.note ul.risk li{color:#1A1626}
.ct{align-self:start;width:100%;border-collapse:collapse;font-size:13px;line-height:18px;color:#1A1626}
.ct caption{text-align:left;font:600 11.5px/1 var(--font-mono);letter-spacing:.18em;text-transform:uppercase;color:#6B6480;padding-bottom:10px}
.ct th,.ct td{padding:6px 8px;border-bottom:1px solid #E4DFF0;text-align:left;vertical-align:top}
.ct thead th{font-weight:600;color:#6B6480;font-size:12px}
.ct td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ct td.fail{color:#B42318;font-weight:700}
.ct td.min{color:#6B6480}
.sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px;box-shadow:0 0 0 1px rgb(0 0 0 / .15)}
.row{display:flex;flex-direction:column;gap:14px}
.row>h2{font-size:18px;line-height:26px;font-weight:650;color:#1A1626}
.row>p{font-size:13.5px;line-height:20px;color:#6B6480;max-width:1400px;margin-top:-8px}
.cell{display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.lab{font:600 12px/18px var(--font-mono);color:#6B6480}
.lab b{color:#1A1626}
.frame{position:relative;overflow:hidden;border-radius:14px;flex:none;box-shadow:0 0 0 1px #E4DFF0,0 24px 50px -30px rgb(26 22 38 / .45)}
.hlist{position:absolute;right:-4px;display:flex;flex-direction:column}
.htag{position:absolute;right:8px;transform:translateY(-50%);padding:1px 6px;border-radius:6px;background:#1A1626;color:#FFFFFF;font:600 11px/16px var(--font-mono);z-index:4;pointer-events:none}
.ba{display:grid;grid-template-columns:repeat(2,${COLW}px);gap:${GAP}px;align-items:start}
.ba768{display:grid;grid-template-columns:repeat(2,768px);gap:${GAP}px;align-items:start}
`;

/* ---------- the board inside frames ---------- */
const board = `
.pg{position:relative;background:var(--background);color:var(--foreground);font-family:var(--font-sans);font-size:14px;line-height:20px}
.pg .wrap{padding:28px 32px 40px}
.w1440 .wrap{padding-inline:112px}
.search{display:flex;align-items:center;min-height:62px;padding:6px;border-radius:20px;background:var(--card);box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,var(--border))}
.w768 .search{gap:8px;background:none;box-shadow:none;padding:0}
.fld{display:flex;align-items:center;gap:10px;min-height:48px;padding:0 16px;font-size:16px;color:var(--muted-foreground);flex:1;min-width:0}
.fld.loc{flex:0 0 34%;border-left:1px solid var(--border)}
.fld.loc .chev{margin-left:auto}
.w768 .fld.q{border-radius:18px;background:var(--card);box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,var(--border))}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 20px;border-radius:999px;font-size:14px;font-weight:500;white-space:nowrap;transition:background-color .15s,color .15s,border-color .15s}
.btn.solid{background:var(--brand-solid);color:var(--brand-solid-fg);min-height:48px;border-radius:16px}
.grp{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;font-weight:500}
.grp .i{color:var(--muted-foreground)}
.lh{display:flex;align-items:baseline;gap:14px;margin-top:24px}
.lh h3{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.01em}
.lh p{font-size:14px;color:var(--muted-foreground)}
.list{margin-top:16px;display:flex;flex-direction:column;gap:16px;container-type:inline-size}

/* ===== card 01 «Compacta», as implemented (public-vacancy-layout.ts) ===== */
.vc{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"head sal" "tags act";
  padding:20px 24px;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);overflow-wrap:anywhere;
  transition:background-color .15s}
.hd{grid-area:head;min-width:0;display:grid;grid-template-columns:64px minmax(0,max-content) auto minmax(0,1fr);
  grid-template-areas:"logo title badge ." "logo co co co" ". meta meta meta"}
.tile{grid-area:logo;align-self:start;display:grid;place-items:center;width:48px;height:48px;border-radius:14px;background:var(--muted);
  box-shadow:inset 0 0 0 1px var(--border);font-size:14px;font-weight:650;letter-spacing:.02em;color:var(--brand-decorative-strong)}
.tile.lg{background:#FFFFFF;box-shadow:inset 0 0 0 1px #E4DFF0;padding:4px}
.tile.lg svg{width:40px;height:40px}
.ttl{grid-area:title;align-self:baseline;min-width:0;font-size:18px;line-height:26px;font-weight:600;letter-spacing:-.01em}
.ttl a{border-radius:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;transition:color .15s}
.ttl a:hover,.is-hover .ttl a{color:var(--brand-decorative-strong)}
.badge{grid-area:badge;align-self:baseline;justify-self:start;margin-left:10px;display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:8px;
  background:var(--secondary);color:var(--foreground);font-size:12px;font-weight:500;line-height:1;white-space:nowrap}
.co{grid-area:co;min-width:0;font-size:14px;line-height:20px;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta{grid-area:meta;margin-top:8px;display:flex;align-items:center;gap:18px;min-width:0;font-size:14px;line-height:20px;color:var(--muted-foreground)}
.meta .where{display:flex;align-items:center;gap:6px;min-width:0;color:var(--foreground)}
.meta .where .i{color:var(--muted-foreground)}
.meta .wt{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta .when{display:flex;align-items:center;gap:6px;flex:none;white-space:nowrap}
.sal{grid-area:sal;margin-left:24px;text-align:right}
.amt{font-size:18px;line-height:26px;font-weight:650;letter-spacing:-.01em}
.amt .e{white-space:nowrap}
.amt small{font-size:13px;font-weight:500;color:var(--muted-foreground);letter-spacing:0}
.cad{font-size:13px;line-height:20px;color:var(--muted-foreground)}
.nosal{font-size:14px;line-height:26px;color:var(--muted-foreground);white-space:nowrap}
.tags{grid-area:tags;margin-top:14px;padding-left:64px;align-self:start;min-height:44px;display:grid;grid-auto-flow:column;grid-auto-columns:fit-content(10rem);
  justify-content:start;align-items:center;gap:6px;min-width:0;overflow:hidden}
.chip{display:flex;min-height:24px;min-width:0;overflow:hidden;align-items:center;padding:2px 8px;border-radius:8px;background:var(--secondary);
  box-shadow:inset 0 0 0 1px var(--border);color:var(--foreground);font-size:12px;line-height:16px;font-weight:500}
.chip span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chip.more{background:none;box-shadow:none;color:var(--muted-foreground);padding:2px 4px;overflow:visible}
.act{grid-area:act;margin-top:14px;margin-left:16px;align-self:start;display:flex;align-items:center;justify-content:flex-end;gap:8px}
.view{border:1px solid var(--border);background:var(--card);color:var(--foreground)}
.dark .view{background:transparent}
.view:hover{background:var(--muted)}
.icon{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:14px;color:var(--muted-foreground)}
.icon:hover{background:var(--muted)}
.icon[aria-pressed="true"]{color:var(--brand-selected-fg)}
.icon[aria-pressed="true"] .i{fill:currentColor}
.is-focus{outline:2px solid var(--brand-ring);outline-offset:2px}

/* no skills: no row. The actions join the meta line: the head spans both rows and keeps 12 px under the meta line, so a
   44 px button centres on the 20 px line. When the right column (salary 46 + 8 + button 44 = 98 px) is taller than the head
   (one-line title: 74 px), the meta line drops to meet the button (the space opens above it, never under the salary). */
.vc.nosk{grid-template-areas:"head sal" "head act";grid-template-rows:auto 1fr;row-gap:8px}
.vc.nosk .hd{padding-bottom:12px;grid-template-rows:auto auto 1fr}
.vc.nosk .meta{align-self:end}
.vc.nosk .act{align-self:end;margin-top:0}
/* «antes»: today's empty row */
.vc.keep .tags{display:block}

/* 768–1023: salary under the facts; tags | actions */
@container (max-width:760px){
  .vc{grid-template-areas:"head head" "sal sal" "tags act"}
  .sal{margin-left:0;margin-top:8px;padding-left:64px;text-align:left;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}
  .cad::before{content:"· "}
  .nosal{line-height:20px}
  .vc.nosk{grid-template-areas:"head head" "sal act";grid-template-rows:none;row-gap:0}
  .vc.nosk .hd{padding-bottom:0;grid-template-rows:none}
  .vc.nosk .meta{align-self:auto}
  .vc.nosk .sal{align-self:center;margin-top:14px}
  .vc.nosk .act{align-self:start;margin-top:14px}
  .vc.keep{grid-template-areas:"head head" "sal sal" "tags act"}
}

/* ===== A «Acentos» (also the base of B and C) ===== */
:is(.vA,.vB,.vC) .tile:not(.lg){background:var(--brand-selected-bg);box-shadow:none;color:var(--primary-text)}
:is(.vA,.vB,.vC) .meta .i,:is(.vA,.vB,.vC) .meta .where .i{color:var(--primary-text)}
:is(.vA,.vB,.vC) .amt{color:var(--primary-text)}
:is(.vA,.vB,.vC) .ttl a:hover,:is(.vA,.vB,.vC) .is-hover .ttl a{color:var(--primary-text)}
/* ===== B «Acentos + chips» ===== */
.vB .chip:not(.more){background:var(--brand-selected-bg);box-shadow:none;color:var(--primary-text)}
.vB .badge{background:var(--brand-selected-bg);color:var(--primary-text)}
.vB .view{border-color:var(--brand-selected-edge);color:var(--primary-text)}
.vB .view:hover,.vB .view.is-hov{background:var(--brand-wash)}
/* ===== C «Borde de marca» ===== */
.vC .view{color:var(--primary-text)}
.vC .vc:hover,.vC .vc:focus-within,.vC .vc.is-hover,.vC .vc.is-focusw{background:var(--brand-wash)}
.vC .vc::before{content:"";position:absolute;left:0;top:20px;bottom:20px;width:3px;border-radius:0 3px 3px 0;background:var(--selection);opacity:0;transition:opacity .15s}
.vC .vc:hover::before,.vC .vc:focus-within::before,.vC .vc.is-hover::before,.vC .vc.is-focusw::before{opacity:1}
.vC .vc:hover .view,.vC .vc.is-hover .view{background:var(--card)}
.vC.dark .vc:hover .view,.vC.dark .vc.is-hover .view{background:transparent}
`;

const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></symbol>
<symbol id="i-chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-bookmark" viewBox="0 0 24 24"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></symbol>
<symbol id="i-pencil" viewBox="0 0 24 24"><path d="M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/><path d="m15 5 4 4"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></symbol>
</svg>`;
/* a company logo on its light plate (L11): logos never take the violet tint */
const LOGO = `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect width="40" height="40" rx="9" fill="#0F766E"/><path d="M20 10 31 29H9z" fill="#FFFFFF"/></svg>`;

function where(j) { return j.loc ? `${esc(j.loc)} · ${j.mode}` : (j.scope ? `${j.mode} · ${esc(j.scope)}` : j.mode); }
function salary(j) {
  if (!j.salary) return `<p class="nosal">Salario no publicado</p>`;
  const s = j.salary;
  return `<p class="amt num">${s.ends.map((e) => `<span class="e">${e}</span>`).join(" – ")} <small>${s.cur}</small></p><p class="cad">${s.cad}</p>`;
}
function tags(j, keep) {
  if (!j.skills.length) return keep ? `<div class="tags" aria-hidden="true"></div>` : "";
  const more = j.total - j.skills.length;
  return `<ul class="tags" aria-label="Habilidades">${j.skills.map((s) => `<li class="chip" title="${esc(s)}"><span>${esc(s)}</span></li>`).join("")}${more > 0 ? `<li class="chip more"><span aria-hidden="true">+${more}</span><span class="sr-only">${more === 1 ? "1 habilidad más" : `${more} habilidades más`}</span></li>` : ""}</ul>`;
}
function actions(j, role, p, focus) {
  const view = `<a class="btn view${focus ? " is-focus" : ""}" href="#${p}-${j.id}">Ver vacante${ic("arrow")}</a>`;
  if (role === "recruiter") return j.owner ? `<a class="btn view" style="color:var(--foreground);border-color:var(--border)" href="#${p}-${j.id}-e" aria-label="Editar vacante ${esc(j.title)}">${ic("pencil")}Editar</a>${view}` : view;
  return `${view}<button type="button" class="icon" aria-pressed="${!!j.saved}" aria-label="Guardar ${esc(j.title)}">${ic("bookmark")}</button>`;
}
function card(j, { role, p, keep = false, states = true }) {
  const nosk = !j.skills.length;
  const hov = states && j.id === HOVER, foc = states && j.id === FOCUS;
  const cls = ["vc", nosk && !keep ? "nosk" : "", nosk && keep ? "keep" : "", hov ? "is-hover" : "", foc ? "is-focusw" : ""].filter(Boolean).join(" ");
  return `<li><article class="${cls}" data-card="${j.id}" aria-labelledby="${p}-${j.id}-t">
  <div class="hd">
    <div class="tile${j.logo ? " lg" : ""}" aria-hidden="true">${j.logo ? LOGO : j.ini}</div>
    <h4 class="ttl" id="${p}-${j.id}-t"><a href="#${p}-${j.id}" title="${esc(j.title)}">${esc(j.title)}</a></h4>
    ${j.nueva ? `<span class="badge">Nueva</span>` : ""}
    <p class="co" title="${esc(j.company)}">${esc(j.company)}</p>
    <p class="meta"><span class="where">${ic(j.loc ? "pin" : "globe")}<span class="wt" title="${where(j)}">${where(j)}</span></span><span class="when">${ic("clock")}<span class="sr-only">Publicada: </span><time datetime="${j.iso}">${j.when}</time></span></p>
  </div>
  <div class="sal">${salary(j)}</div>
  ${tags(j, keep)}
  <div class="act">${actions(j, role, p, foc)}</div>
</article></li>`;
}
function top(w) {
  return w >= 1024
    ? `<div class="search" role="search"><label class="fld q">${ic("search")}<span>Puesto o palabra clave</span></label><span class="fld loc">${ic("pin")}Estado o municipio${ic("chev", "chev")}</span><button type="button" class="btn solid">${ic("search")}Buscar</button></div>`
    : `<div class="search" role="search"><label class="fld q">${ic("search")}<span>Puesto o palabra clave</span></label><button type="button" class="grp">${ic("sliders")}Filtros</button></div>`;
}
function frame({ v, w, theme, role, p, jobs = JOBS, keep = false, states = true, head = true }) {
  return `<div class="frame" data-frame="${p}" data-v="${v}" data-theme="${theme}" data-w="${w}" style="width:${w}px">
  <div class="pg ${theme} w${w} v${v}"><div class="wrap">
    ${head ? `${top(w)}<div class="lh"><h3>Vacantes disponibles</h3><p>128 vacantes · página 1 de 13</p></div>` : ""}
    <ul class="list" aria-label="Vacantes (${p})">${jobs.map((j) => card(j, { role, p, keep, states })).join("")}</ul>
  </div></div></div>`;
}

/* ---------- notes per variant ---------- */
const V = {
  A: {
    name: "A · Acentos",
    tr: "El violeta vuelve como marca de la empresa y del dato que importa: la ficha, los íconos y el sueldo. Todo lo que se toca sigue neutro, así que la pantalla conserva un solo sólido («Buscar») y los chips no se confunden con filtros elegidos.",
    where: [
      "Ficha de iniciales: fondo <code>--brand-selected-bg</code> (10 % claro / 24 % oscuro) con iniciales en <code>--primary-text</code>. Los logos reales siguen en su placa clara (L11).",
      "Íconos de lugar, mundo y reloj: <code>--primary-text</code> (el texto sigue en su color: lugar en primario, fecha en secundario).",
      "Monto del sueldo: <code>--primary-text</code>; «MXN/USD» y «Mensual · Bruto» siguen en gris. «Salario no publicado» se queda gris.",
      "Título en hover: <code>--primary-text</code> (hoy usa <code>--brand-decorative-strong</code>, más apagado en claro).",
    ],
    risk: [
      "El sueldo en violeta es texto de marca fuera de enlaces/valores elegidos (system.md «Brand purple», regla 1). Se justifica como «la cifra que importa» (unslop · Color), pero hay que anotarlo como excepción.",
    ],
    pairs: ["tile", "tileEdge", "icon", "amt", "hoverTitle", "focus"],
  },
  B: {
    name: "B · Acentos + chips",
    tr: "La más violeta: además de A, las habilidades, «Nueva» y el contorno de «Ver vacante» se tiñen. Se parece más a la tarjeta de antes, pero el violeta deja de significar algo: cada tarjeta lleva 5–7 manchas violetas y los chips se ven iguales a un filtro elegido.",
    where: [
      "Todo lo de A.",
      "Chips de habilidades: fondo <code>--brand-selected-bg</code>, texto <code>--primary-text</code>, sin borde. «+N» sigue gris.",
      "«Nueva»: el mismo tinte con texto violeta.",
      "«Ver vacante»: contorno <code>--brand-selected-edge</code>, texto violeta, hover <code>--brand-wash</code>. «Editar» sigue neutro.",
    ],
    risk: [
      "Tinte + texto violeta es exactamente la receta de «elegido» (system.md «Brand purple», regla 2): en la misma pantalla los chips de la tarjeta y el «Todas» elegido de la barra de filtros se ven iguales.",
      "Muchos tonos de lila en una tarjeta (unslop · signs «many near identical tints»); el violeta del sueldo ya no destaca.",
      "El borde de «Ver vacante» es 1,78:1 claro / 2,64:1 oscuro: decorativo (el texto identifica el botón), pero en oscuro el botón parece deshabilitado al lado de «Editar».",
    ],
    pairs: ["tile", "tileEdge", "icon", "amt", "hoverTitle", "chip", "badge", "view", "viewEdge", "focus"],
  },
  C: {
    name: "C · Borde de marca",
    tr: "A en reposo; al pasar el puntero o enfocar con teclado, toda la tarjeta toma un tinte violeta muy suave y una barra de 3 px al inicio. «Ver vacante» lleva texto violeta. La lista en reposo es la de A; la marca aparece donde está la atención.",
    where: [
      "Todo lo de A.",
      "Hover y foco dentro de la tarjeta (<code>:focus-within</code>): fondo <code>--brand-wash</code> (6 % / 11 %) y barra de 3 px en <code>--selection</code> (<code>#9336EA</code> claro, ≈ <code>#A28CED</code> oscuro).",
      "«Ver vacante»: texto <code>--primary-text</code>, contorno neutro; sobre el tinte el botón vuelve a <code>--card</code> para seguir leyéndose como botón.",
    ],
    risk: [
      "system.md «Brand purple», regla 2: hover = <code>bg-muted</code> neutro; un tinte violeta en hover se lee como «elegido». La barra de 3 px es la misma marca que usa la selección (filas, opciones).",
      "Con el teclado, el tinte de toda la tarjeta acompaña al anillo de foco: ayuda a ubicar la tarjeta, pero son dos señales por un solo foco.",
      "Nada se ve en una captura en reposo: en la primera pantalla C es idéntica a A.",
    ],
    pairs: ["tile", "tileEdge", "icon", "amt", "view", "hoverTitle", "hoverMeta", "hoverMuted", "bar", "focus"],
  },
};
const PAIRS = {
  tile: ["Iniciales sobre la ficha", "text"],
  tileEdge: ["Ficha contra la tarjeta (decorativa)", "deco"],
  icon: ["Íconos de lugar/fecha", "ui"],
  amt: ["Monto del sueldo", "text"],
  hoverTitle: ["Título en hover", "text"],
  hoverMeta: ["Lugar sobre el tinte", "text"],
  hoverMuted: ["Empresa y fecha sobre el tinte", "text"],
  chip: ["Texto del chip", "text"],
  badge: ["«Nueva»", "text"],
  view: ["Texto de «Ver vacante»", "text"],
  viewEdge: ["Contorno de «Ver vacante» (decorativo)", "deco"],
  bar: ["Barra de 3 px", "ui"],
  focus: ["Anillo de foco", "ui"],
};
function note(k) {
  const v = V[k];
  const rows = v.pairs.map((id) => `<tr><th scope="row">${PAIRS[id][0]}</th><td class="n" data-cr="${k}-lt-${id}">—</td><td class="n" data-cr="${k}-dark-${id}">—</td><td class="n min">${PAIRS[id][1] === "text" ? "4,5" : PAIRS[id][1] === "ui" ? "3" : "—"}</td></tr>`).join("");
  return `<section class="note" aria-labelledby="n-${k}">
  <div><h2 id="n-${k}">${v.name}</h2><p class="tr">${v.tr}</p>
    <h3>Dónde aparece el violeta</h3><ul>${v.where.map((x) => `<li>${x}</li>`).join("")}</ul>
    <h3>Riesgos y reglas que toca</h3><ul class="risk">${v.risk.map((x) => `<li>${x}</li>`).join("")}</ul></div>
  <table class="ct"><caption>Contraste medido en este artboard</caption><thead><tr><th>Par</th><th>Claro</th><th>Oscuro</th><th>Mín.</th></tr></thead><tbody>${rows}</tbody></table>
</section>`;
}

/* ---------- live checks: contrast (canvas-composited, so color-mix and alpha are exact) + heights ---------- */
const script = `(() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
  const paint = (layers) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#fff"; cx.fillRect(0, 0, 1, 1); for (const c of layers) { cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); } return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  const bgStack = (el) => { const s = []; for (let e = el; e; e = e.parentElement) { const b = getComputedStyle(e).backgroundColor; if (b && b !== "rgba(0, 0, 0, 0)" && b !== "transparent") s.unshift(b); if (e.classList && e.classList.contains("pg")) break; } return s; };
  const pick = (fr, id) => {
    const q = (s) => fr.querySelector(s);
    switch (id) {
      case "tile": { const e = q(".vc:not(.is-hover):not(.is-focusw) .tile:not(.lg)"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "tileEdge": { const e = q(".vc:not(.is-hover):not(.is-focusw) .tile:not(.lg)"); return [e, getComputedStyle(e).backgroundColor, bgStack(e.closest(".vc"))]; }
      case "icon": { const e = q(".vc:not(.is-hover):not(.is-focusw) .meta .when .i"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "amt": { const e = q(".vc:not(.is-hover):not(.is-focusw) .amt"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "hoverTitle": { const e = q(".vc.is-hover .ttl a"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "hoverMeta": { const e = q(".vc.is-hover .meta .where"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "hoverMuted": { const e = q(".vc.is-hover .co"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "chip": { const e = q(".vc:not(.is-hover):not(.is-focusw) .chip:not(.more)"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "badge": { const e = q(".vc:not(.is-hover):not(.is-focusw) .badge"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "view": { const e = q(".vc:not(.is-hover):not(.is-focusw) .view:not([style])"); return [e, getComputedStyle(e).color, bgStack(e)]; }
      case "viewEdge": { const e = q(".vc:not(.is-hover):not(.is-focusw) .view:not([style])"); return [e, getComputedStyle(e).borderTopColor, bgStack(e.closest(".vc"))]; }
      case "bar": { const e = q(".vc.is-hover"); return [e, getComputedStyle(e, "::before").backgroundColor, bgStack(e)]; }
      case "focus": { const e = q(".is-focus"); return [e, getComputedStyle(e).outlineColor, bgStack(e.closest(".vc"))]; }
    }
  };
  const res = { contrast: {}, heights: {}, solids: {} };
  document.querySelectorAll("[data-cr]").forEach((td) => {
    const [v, theme, id] = td.dataset.cr.split("-");
    const fr = document.querySelector('[data-frame][data-v="' + v + '"][data-theme="' + theme + '"][data-w="1440"]');
    const got = fr && pick(fr, id);
    if (!got || !got[0]) { td.textContent = "n/a"; return; }
    const bg = paint(got[2]); const fg = paint([...got[2], got[1]]);
    const r = Math.round(ratio(fg, bg) * 100) / 100;
    const kind = { tile: "text", amt: "text", hoverTitle: "text", hoverMeta: "text", hoverMuted: "text", chip: "text", badge: "text", view: "text", icon: "ui", bar: "ui", focus: "ui" }[id];
    const min = kind === "text" ? 4.5 : kind === "ui" ? 3 : 0;
    td.innerHTML = '<span class="sw" style="background:' + hex(fg) + '"></span>' + String(r.toFixed(2)).replace(".", ",") + ":1";
    td.title = hex(fg) + " sobre " + hex(bg);
    if (r < min) td.classList.add("fail");
    res.contrast[td.dataset.cr] = { ratio: r, fg: hex(fg), bg: hex(bg), min };
  });
  document.querySelectorAll("[data-frame]").forEach((fr) => {
    const t0 = fr.getBoundingClientRect().top;
    res.heights[fr.dataset.frame] = [...fr.querySelectorAll("[data-card]")].map((c) => {
      const b = c.getBoundingClientRect(); const h = Math.round(b.height);
      const tag = document.createElement("span"); tag.className = "htag"; tag.textContent = h + " px"; tag.style.top = (b.top - t0 + (+fr.dataset.w < 1000 ? 0 : b.height / 2)) + "px"; if (+fr.dataset.w < 1000) tag.style.right = "48px"; fr.appendChild(tag);
      return { id: c.dataset.card, h };
    });
    const pg = fr.querySelector(".pg"); const probe = document.createElement("span"); probe.style.background = "var(--brand-solid)"; pg.appendChild(probe);
    const solid = getComputedStyle(probe).backgroundColor; probe.remove();
    res.solids[fr.dataset.frame] = [...fr.querySelectorAll("*")].filter((el) => getComputedStyle(el).backgroundColor === solid).map((el) => el.textContent.trim().slice(0, 20));
  });
  document.querySelectorAll("[data-h]").forEach((el) => { const [f, id] = el.dataset.h.split(":"); const x = (res.heights[f] || []).find((c) => c.id === id); if (x) el.textContent = x.h; });
  window.__checks = res;
})();`;

/* ---------- page ---------- */
const VS = ["A", "B", "C"];
const NOSK = JOBS.filter((j) => !j.skills.length);
const html = `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>03 · Compacta con violeta · Tarjeta de escritorio · /vacantes</title>
<style>${tokens}${chrome}${board}</style></head>
<body>${sprite}
<main class="ab">
  <header class="intro">
    <div>
      <p class="kicker">T6 · L17 · Tarjeta de vacante en escritorio · 03</p>
      <h1>03 · Compacta con violeta</h1>
      <p class="lede">La tarjeta 01 se queda igual en forma y en reglas (título de 2 líneas, empresa y lugar de 1 línea con «…», la fecha nunca se corta, sueldo con cada extremo entero, 3 chips + «+N» en una línea). Lo que cambia es cuánto violeta lleva. Tres dosis, de menos a más visible: A en reposo, B en reposo con más superficie, C en reposo como A pero con la marca en hover y foco.</p>
      <p class="lede">Por qué la de antes «se sentía violeta»: llevaba <b>un botón sólido violeta por tarjeta</b> («Ver vacante», hasta 10 por pantalla) más la ficha teñida. Ese sólido no vuelve (la auditoría #12 lo quitó: «Buscar» es el único sólido). Las tres variantes recuperan el color con tintes y texto, no con rellenos.</p>
    </div>
    <aside class="box" aria-labelledby="g-rules"><h2 id="g-rules">Para las tres</h2><ul>
      <li><b>Tokens</b> de globals.css después de T4: <code>--primary #9336EA</code> en ambos temas, <code>--primary-text #7B22C9</code> claro / ≈ <code>#A28CED</code> oscuro, escalera «Brand purple» (6 / 10 / 40 % claro, 11 / 24 % oscuro). Sin degradados ni brillos.</li>
      <li><b>Un solo sólido por pantalla:</b> «Buscar» (se mide en cada marco).</li>
      <li><b>Sin habilidades, sin fila:</b> los botones suben a la línea de lugar · fecha (abajo, antes/después con alturas medidas).</li>
      <li>Hover forzado en la 2.ª tarjeta y foco de teclado en «Ver vacante» de la 3.ª de cada marco.</li>
      <li>Contraste medido en vivo, componiendo los <code>color-mix</code> (tablas de cada variante; en rojo lo que no llega).</li>
    </ul></aside>
  </header>

  <div class="cols">${VS.map(note).join("")}</div>

  <section class="row" aria-labelledby="r1"><h2 id="r1">1440 · claro · candidata con sesión</h2>
    <p>Mariana tiene «Analista de Nómina» guardada (marcador relleno). Arriba, «Buscar»: el único relleno violeta de la pantalla.</p>
    <div class="cols">${VS.map((v) => `<div class="cell"><p class="lab"><b>${V[v].name}</b> · 1440 claro</p>${frame({ v, w: 1440, theme: "lt", role: "candidate", p: `${v}-1440-lt` })}</div>`).join("")}</div></section>

  <section class="row" aria-labelledby="r2"><h2 id="r2">1440 · oscuro · reclutadora con sesión</h2>
    <p>Daniela (Grupo Altavista) ve «Editar», neutro siempre, solo en su vacante; sin marcadores.</p>
    <div class="cols">${VS.map((v) => `<div class="cell"><p class="lab"><b>${V[v].name}</b> · 1440 oscuro</p>${frame({ v, w: 1440, theme: "dark", role: "recruiter", p: `${v}-1440-dark` })}</div>`).join("")}</div></section>

  <section class="row" aria-labelledby="r3"><h2 id="r3">768 · claro · candidata</h2>
    <p>Lista de ≈ 704 px: el sueldo baja bajo los datos; sin habilidades, el sueldo y los botones comparten la última fila.</p>
    <div class="cols">${VS.map((v) => `<div class="cell"><p class="lab"><b>${V[v].name}</b> · 768 claro</p>${frame({ v, w: 768, theme: "lt", role: "candidate", p: `${v}-768-lt` })}</div>`).join("")}</div></section>

  <section class="row" aria-labelledby="r4"><h2 id="r4">Sin habilidades: antes / después (las tres variantes)</h2>
    <p>Antes (hoy en :3300): la fila de habilidades se reserva vacía (44 px + 14 px) y los botones quedan solos abajo. Después: desde 1024 px los botones se centran en la línea de lugar · fecha (si el sueldo trae periodicidad y el título ocupa una línea, esa línea baja 12 px hasta el botón; el hueco queda arriba, nunca bajo el sueldo); a 768 el sueldo y los botones comparten la última fila. 174 → 128–140 px en 1440 y 210 → 174 px en 768. Se ve con los colores de A; el cambio es de forma y aplica igual a B y C.</p>
    <div class="ba">
      <div class="cell"><p class="lab"><b>Antes</b> · 1440 · <span data-h="ba-1440-antes:enfermeria">—</span> px y <span data-h="ba-1440-antes:contable">—</span> px</p>${frame({ v: "A", w: 1440, theme: "lt", role: "candidate", p: "ba-1440-antes", jobs: NOSK, keep: true, states: false, head: false })}</div>
      <div class="cell"><p class="lab"><b>Después</b> · 1440 · <span data-h="ba-1440-despues:enfermeria">—</span> px y <span data-h="ba-1440-despues:contable">—</span> px</p>${frame({ v: "A", w: 1440, theme: "lt", role: "candidate", p: "ba-1440-despues", jobs: NOSK, states: false, head: false })}</div>
    </div>
    <div class="ba768">
      <div class="cell"><p class="lab"><b>Antes</b> · 768 · <span data-h="ba-768-antes:enfermeria">—</span> px y <span data-h="ba-768-antes:contable">—</span> px</p>${frame({ v: "A", w: 768, theme: "lt", role: "candidate", p: "ba-768-antes", jobs: NOSK, keep: true, states: false, head: false })}</div>
      <div class="cell"><p class="lab"><b>Después</b> · 768 · <span data-h="ba-768-despues:enfermeria">—</span> px y <span data-h="ba-768-despues:contable">—</span> px</p>${frame({ v: "A", w: 768, theme: "lt", role: "candidate", p: "ba-768-despues", jobs: NOSK, states: false, head: false })}</div>
    </div>
  </section>
</main>
<script>${script}</script>
</body></html>`;
writeFileSync(join(out, "03-compacta-con-violeta.html"), html);
console.log("ok", html.length);
