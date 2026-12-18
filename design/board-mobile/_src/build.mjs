/* Builds design/board-mobile/NN-*.html: node design/board-mobile/_src/build.mjs
   Phone-only directions for /vacantes (research.md). Desktop stays as built (S10); each artboard embeds a thumbnail of the
   live desktop board as proof. Tokens and the vacancy card mirror design/board-signature/_src/build.mjs (today's board);
   Side Rays is the S10 port (design/board-signature/_src/fx-siderays.js + fx-runtime.js), inlined.
   Mock sizes are written in «r» units (1r = the phone's root font): the 360 frame sets 1r = 18.4px to reproduce Android
   large text (115 %), the same way the app's rem-based Tailwind scales. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..");
const SIG = join(here, "../../board-signature/_src");
const MK = "/tmp/pf-chrome/marketing/src/assets";
const b64 = (p) => readFileSync(p).toString("base64");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ic = (id, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;
const R = (css) => css.replace(/(?<![\w#.-])(-?\d*\.?\d+)r\b/g, (_, n) => `calc(var(--rem)*${n})`);

const LOGO = { dark: b64(`${MK}/brand/peopleflow-dark.webp`), light: b64(`${MK}/brand/peopleflow-light.webp`) };
const DESK = { dark: b64(join(out, "audit/baseline/desktop-1440-dark.jpg")), light: b64(join(out, "audit/baseline/desktop-1440-light.jpg")) };

/* ---------- content ---------- */
const JOBS = {
  nomina: { title: "Analista de Nómina", company: "Grupo Altavista", ini: "GA", mode: "Híbrido", loc: "Cuauhtémoc, Ciudad de México", sched: "Tiempo completo", applicants: "Menos de 10 postulantes", nueva: true,
    excerpt: "Nuestra Dirección de Capital Humano busca un(a) Analista de Nómina para el corporativo en la colonia Juárez. Calcularás nóminas quincenales y semanales de más de 300 colaboradores y prepararás la dispersión bancaria.",
    secondary: "Indefinido · Junior · Recursos humanos", skills: ["Nómina", "IMSS", "CONTPAQi"], skillsMore: 1, salary: "$22,000 – $26,000", cadence: "Mensual · Bruto", screening: "3 preguntas de filtro", scr: "listc" },
  montacargas: { title: "Operador(a) de Montacargas", company: "Logística Norteña del Golfo", ini: "LN", mode: "Presencial", loc: "Apodaca, Nuevo León", sched: "Tiempo completo", applicants: "Más de 10 postulantes", nueva: true,
    excerpt: "Centro de distribución en el parque industrial Stiva busca operador(a) de montacargas para el turno matutino. Moverás tarimas entre andenes y racks y llevarás el conteo cíclico en el escáner.",
    secondary: "Indefinido · Junior · Logística", skills: ["Montacargas", "Inventarios"], skillsMore: 0, salary: "$14,500 – $16,000", cadence: "Mensual · Bruto", screening: "Postulación rápida", scr: "zap" },
  ventas: { title: "Ejecutivo(a) de Ventas B2B", company: "Grupo Industrial Saltillo", ini: "GS", mode: "Presencial", loc: "Monterrey, Nuevo León", sched: "Tiempo completo", applicants: "Menos de 10 postulantes",
    excerpt: "Atenderás cuentas de distribuidores industriales en el área metropolitana, darás seguimiento a cotizaciones en el CRM y visitarás clientes dos días por semana.",
    secondary: "Indefinido · Semi senior · Ventas", skills: ["Ventas B2B", "CRM", "Negociación"], skillsMore: 0, salary: "$18,000 – $24,000", cadence: "Mensual · Bruto + comisiones", screening: "2 preguntas de filtro", scr: "listc" },
};
const LIST = ["nomina", "montacargas", "ventas"];

/* ---------- CSS: tokens (frontend globals.css via board-signature) ---------- */
const tokens = `
.lt{--background:#F7F5FB;--foreground:#1A1626;--card:#FFFFFF;--popover:#FFFFFF;
  --primary:oklch(0.491 0.27 292.581);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#F1EEF7;--muted:#F1EEF7;--muted-foreground:#6B6480;--border:#E4DFF0;--input:#E4DFF0;
  --brand-decorative-strong:oklch(0.54 0.15 292.581);--primary-text:var(--primary);
  --brand-wash:color-mix(in oklab,var(--primary) 6%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 10%,var(--card));
  --brand-selected-edge:color-mix(in oklab,var(--primary) 40%,var(--card));
  --brand-ring:var(--primary-text);--brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --shadow-float:0 18px 40px -24px rgb(26 22 38 / .35),0 2px 6px -2px rgb(26 22 38 / .08);
  --card-ring:color-mix(in srgb,var(--foreground) 5%,transparent);--overlay:0 0 0;--scrim:rgb(26 22 38 / .42);
  --pf-text-brand:rgb(147 54 234);color-scheme:light}
.dark{--background:#0C0912;--foreground:#F6F2FF;--card:#15121F;--popover:#1A1626;
  --primary:oklch(0.432 0.232 292.759);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#171226;--muted:#171226;--muted-foreground:#A79FBF;--border:#262233;--input:#262233;
  --brand-decorative-strong:oklch(0.70 0.14 292.759);--primary-text:var(--brand-decorative-strong);
  --brand-wash:color-mix(in oklab,var(--primary) 11%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 24%,var(--card));
  --brand-selected-edge:color-mix(in oklab,var(--brand-decorative-strong) 55%,var(--card));
  --brand-ring:var(--primary-text);--brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --shadow-float:0 24px 48px -28px rgb(0 0 0 / .9),0 0 0 1px color-mix(in srgb,var(--foreground) 10%,transparent);
  --card-ring:color-mix(in srgb,var(--foreground) 10%,transparent);--overlay:255 255 255;--scrim:rgb(0 0 0 / .6);
  --pf-text-brand:rgb(192 132 252);color-scheme:dark}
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
`;

/* ---------- CSS: artboard chrome (outside the phones) ---------- */
const chrome = `
.ab{width:1660px;padding:40px 40px 72px;display:flex;flex-direction:column;gap:40px}
.intro{display:grid;grid-template-columns:minmax(0,1fr) 560px;gap:40px;align-items:start}
.kicker{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.intro h1{margin-top:12px;font-size:34px;line-height:40px;font-weight:650;letter-spacing:-.03em;color:#1A1626}
.tradeoff{margin-top:12px;font-size:16px;line-height:26px;color:#1A1626;max-width:760px}
.shows{margin-top:16px;display:grid;gap:6px;font-size:14px;line-height:22px;color:#6B6480;max-width:760px}
.shows b{color:#1A1626;font-weight:600}
.motion{margin-top:20px;display:flex;align-items:center;gap:12px;font-size:14px;color:#1A1626}
.motion .seg2{display:inline-flex;gap:2px;padding:3px;border-radius:14px;background:#FFFFFF;box-shadow:inset 0 0 0 1px #E4DFF0}
.motion button{min-height:44px;padding:0 14px;border-radius:10px;font-size:14px;font-weight:500;color:#1A1626}
.motion button[aria-pressed="true"]{background:#1A1626;color:#FFFFFF}
.motion small{font-size:13px;color:#6B6480}
.side{display:flex;flex-direction:column;gap:16px}
.why{padding:22px 24px;border-radius:18px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0}
.why h2,.desk h2{font:600 12px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:#6B6480}
.why ul{margin-top:14px;display:grid;gap:10px;list-style:disc;padding-left:18px}
.why li{font-size:14px;line-height:21px;color:#1A1626}
.why cite{font-style:normal;color:#6B6480;font-size:12.5px}
.desk{padding:18px 20px;border-radius:18px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0;display:grid;gap:10px}
.desk img{display:block;width:100%;height:auto;border-radius:10px;box-shadow:0 0 0 1px #E4DFF0}
.desk p{font-size:13px;line-height:19px;color:#6B6480}
.desk .pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.grid{display:grid;grid-template-columns:repeat(3,max-content);gap:40px 24px;align-items:start}
.cell{display:flex;flex-direction:column;gap:10px}
.cap{display:grid;gap:2px;max-width:502px}
.cap b{font-size:15px;line-height:22px;font-weight:600;color:#1A1626}
.cap span{font-size:13px;line-height:19px;color:#6B6480}
.row{display:flex;gap:0}
.rail{position:relative;width:112px;flex:none}
.tick{position:absolute;right:0;display:flex;align-items:center;gap:6px;transform:translateY(-50%);font:500 11.5px/1.25 var(--font-mono);color:#6B6480;text-align:right}
.tick::after{content:"";width:14px;height:1px;background:currentColor}
.tick.first{color:#7008E7;font-weight:700}
.tick.first::after{width:22px;height:2px}
.note{max-width:390px;margin-left:112px;font-size:13px;line-height:19px;color:#6B6480}
.note b{color:#1A1626;font-weight:600}
.legend{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:#6B6480}
.legend b{color:#7008E7;font-family:var(--font-mono)}
`;

/* ---------- CSS: phone mock (r units) ---------- */
const mock = R(`
.ph{--rem:16px;position:relative;isolation:isolate;overflow:hidden;width:390px;height:844px;border-radius:36px;background:var(--background);color:var(--foreground);font-family:var(--font-sans);font-size:.875r;line-height:1.5;box-shadow:0 0 0 1px #E4DFF0,0 0 0 8px #FFFFFF,0 0 0 9px #E4DFF0,0 24px 50px -30px rgb(26 22 38 / .5)}
.ph.xl{--rem:18.4px;width:360px;height:800px}
.ph .i{width:1r;height:1r}
.scr{position:absolute;left:0;right:0;top:0}
.fx{position:absolute;left:0;right:0;top:0;z-index:0;pointer-events:none}
.fx canvas{position:absolute;inset:0;display:block;width:100%;height:100%}
.fx-rays{height:15r;-webkit-mask-image:linear-gradient(#000 35%,transparent 96%);mask-image:linear-gradient(#000 35%,transparent 96%)}
.scr>*:not(.fx){position:relative;z-index:1}

/* header: S6 capsule, compacted to 56 (3.5r) */
.mh{padding:.375r .75r 0}
.mh-cp{display:flex;align-items:center;gap:.25r;height:3.125r;padding:.1875r;padding-left:.75r;border:1px solid color-mix(in srgb,var(--border) 85%,transparent);border-radius:1r;background:color-mix(in srgb,var(--card) 92%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
.mh-logo{display:inline-flex;align-items:center;min-height:2.75r;margin-right:auto}
.logo{display:inline-block;width:6r;height:1.5r;background:var(--logo-l) left center / contain no-repeat}
.dark .logo{background-image:var(--logo-d)}
.mbtn{display:inline-flex;align-items:center;justify-content:center;gap:.5r;min-height:2.75r;min-width:2.75r;padding:0 .75r;border-radius:.75r;border:1px solid var(--border);background:color-mix(in srgb,var(--card) 40%,transparent);font-size:.875r;font-weight:500;color:var(--foreground)}
.mbtn .i{width:1.125r;height:1.125r}
.av{display:inline-grid;place-items:center;width:1.75r;height:1.75r;border-radius:999px;background:var(--brand-selected-bg);color:var(--brand-accent);font-size:.75r;font-weight:700}
.mbtn.acct{padding:0 .5r 0 .3125r}

/* hero (01, 03) */
.hero{padding:.75r 1.25r 0}
.dh{font-weight:650;letter-spacing:-.03em;font-size:1.5r;line-height:1.875r;text-wrap:balance}
.hl{color:var(--pf-text-brand)}
.capf{display:flex;align-items:center;gap:.625r;min-height:3r;margin-top:.875r;padding:0 1r;border-radius:1.125r;background:var(--card);box-shadow:var(--shadow-float),0 0 0 1px var(--card-ring);font-size:1r;color:var(--muted-foreground)}
.capf .i{width:1.125r;height:1.125r;color:var(--brand-accent)}
.capf input{all:unset;flex:1;min-width:0;color:var(--foreground);font-size:1r}
.capf input::placeholder{color:var(--muted-foreground)}
.capb{display:flex;align-items:center;gap:.75r;width:100%;min-height:3.5r;margin-top:.875r;padding:.375r 1r;border-radius:1.25r;background:var(--card);box-shadow:var(--shadow-float),0 0 0 1px var(--card-ring);text-align:left}
.capb .i{width:1.25r;height:1.25r;color:var(--brand-accent)}
.capb span{display:grid;min-width:0}
.capb b{font-size:1r;line-height:1.375r;font-weight:600}
.capb small{font-size:.8125r;line-height:1.125r;color:var(--muted-foreground)}

/* two-field search (02) */
.two{margin:.5r 1.25r 0;}
.d02 .chips{margin-top:.625r}
.d02 .rl{margin-top:.25r}
.d02 .vlist{margin-top:.5r}
.two{border-radius:1.125r;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);overflow:hidden}
.two .f{display:flex;align-items:center;gap:.625r;width:100%;min-height:3r;padding:0 1r;font-size:1r;color:var(--muted-foreground);text-align:left}
.two .f+.f{border-top:1px solid var(--border)}
.two .i{width:1.125r;height:1.125r;color:var(--brand-accent)}
.two .f .i.end{margin-left:auto;width:1r;height:1r;color:var(--muted-foreground)}
.two input{all:unset;flex:1;min-width:0;color:var(--foreground);font-size:1r}
.two input::placeholder{color:var(--muted-foreground)}

/* chip row: one row, scrolls sideways, never fixed-width segments */
.chips{display:flex;gap:.5r;margin-top:1r;padding:0 1.25r;overflow-x:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 1.5r),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 1.5r),transparent)}
.chips::-webkit-scrollbar{display:none}
.chips::after{content:"";flex:0 0 .75r}
.chip{display:inline-flex;align-items:center;gap:.375r;flex:none;min-height:2.75r;padding:0 .875r;border-radius:999px;border:1px solid var(--border);background:var(--card);font-size:.875r;font-weight:500;white-space:nowrap;color:var(--foreground)}
.chip .i{width:.875r;height:.875r;color:var(--muted-foreground)}
.chip .i.lead{width:1r;height:1r;color:var(--brand-accent)}
.chip[aria-pressed="true"],.chip[aria-checked="true"]{background:var(--brand-selected-bg);border-color:var(--brand-selected-edge);color:var(--brand-accent);font-weight:600}
.chip[aria-pressed="true"] .i,.chip[aria-checked="true"] .i{color:var(--brand-accent)}
.chip .ck{display:none}
.chip[aria-pressed="true"] .ck,.chip[aria-checked="true"] .ck{display:block}
.pill{display:inline-grid;place-items:center;min-width:1.25r;height:1.25r;padding:0 .3125r;border-radius:999px;background:var(--brand-solid);color:var(--brand-solid-fg);font-size:.75r;font-weight:700}
.gsep{flex:0 0 1px;align-self:center;height:1.5r;background:var(--border)}

/* applied filters (system.md Catalog filters rule 4) */
.applied{display:flex;align-items:center;gap:.5r;margin-top:.5r;padding:0 1.25r;overflow-x:auto;scrollbar-width:none}
.applied::-webkit-scrollbar{display:none}
.ap{display:inline-flex;align-items:center;flex:none;min-height:2.75r;padding-left:.75r;border-radius:.75r;background:var(--brand-selected-bg);font-size:.8125r;white-space:nowrap}
.ap .k{color:color-mix(in srgb,var(--foreground) 85%,transparent)}
.ap b{margin-left:.25r;font-weight:600;color:var(--brand-accent)}
.ap button{display:inline-grid;place-items:center;width:2.75r;height:2.75r;color:var(--brand-accent)}
.ap button .i{width:.875r;height:.875r}
.clr{flex:none;min-height:2.75r;padding:0 .5r;font-size:.8125r;font-weight:600;color:var(--brand-accent);text-decoration:underline;text-underline-offset:3px;white-space:nowrap}

/* results line: one count, the sort */
.rl{display:flex;align-items:center;justify-content:space-between;gap:.75r;min-height:2.75r;margin-top:.5r;padding:0 1.25r}
.rc{font-size:.875r;color:var(--muted-foreground)}
.rc b{color:var(--foreground);font-weight:600}
h1.rc{font-size:1r;font-weight:500}
h1.rc b{font-weight:700}
.sortb{display:inline-flex;align-items:center;gap:.375r;min-height:2.75r;padding:0 .25r 0 .5r;border-radius:.75r;font-size:.875r;color:var(--foreground);white-space:nowrap}
.sortb .k{color:var(--muted-foreground)}
.sortb b{font-weight:600}
.sortb .i{width:.875r;height:.875r;color:var(--muted-foreground)}

/* list + card (PublicVacancyCard at 390, today) */
.vlist{display:flex;flex-direction:column;gap:1r;margin-top:.75r;padding:0 1.25r 1.5r}
.vc{background:var(--card);border-radius:1.125r;box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);display:flex;flex-direction:column;gap:1.25r;padding-top:1.25r;overflow-wrap:anywhere;min-width:0}
.vc-h{display:grid;grid-template-columns:2.75r minmax(0,1fr) auto;column-gap:.875r;row-gap:.125r;padding:0 1.25r}
.vc-logo{grid-row:1 / span 2;display:grid;place-items:center;width:2.75r;height:2.75r;border-radius:.875r;border:1px solid var(--border);background:var(--background);color:var(--primary-text);font-weight:600;font-size:.875r}
.vc-t{font-size:1.125r;line-height:1.5r;font-weight:600;letter-spacing:-.015em}
.vc-t a{display:inline-block}
.vc-co{grid-column:2;font-size:.875r;color:var(--muted-foreground)}
.vc-act{grid-column:3;grid-row:1}
.badge{display:inline-flex;align-items:center;gap:.25r;min-height:1.25r;padding:0 .5r;border-radius:.5r;font-size:.75r;line-height:1r;font-weight:500;white-space:nowrap;background:var(--secondary);color:var(--foreground)}
.vc-b{padding:0 1.25r;display:flex;flex-direction:column;gap:1r;min-width:0}
.vc-cond{display:flex;flex-wrap:wrap;align-items:center;gap:.5r 1r;font-size:.875r}
.vc-cond li{display:flex;align-items:center;gap:.5r;min-width:0}
.vc-cond .i{color:var(--muted-foreground)}
.vc-ex{font-size:.875r;line-height:1.6;color:var(--muted-foreground);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.vc-sk{display:flex;flex-wrap:wrap;align-items:center;gap:.5r}
.vc-f{display:flex;flex-direction:column;gap:1r;padding:1.25r;border-top:1px solid var(--border);background:color-mix(in srgb,var(--muted) 40%,var(--card));border-radius:0 0 1.125r 1.125r}
.vc-sal .amt{font-size:1.125r;line-height:1.5r;font-weight:600;font-variant-numeric:tabular-nums}
.vc-sal .cur,.vc-sal .cad{font-size:.875r;color:var(--muted-foreground)}
.vc-cta{display:flex;align-items:center;gap:.25r}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.5r;min-height:2.75r;padding:0 1r;border-radius:1.125r;font-size:.875r;font-weight:500;border:1px solid transparent;white-space:nowrap;text-align:center}
.btn-primary{background:var(--brand-solid);color:var(--brand-solid-fg)}
.btn-outline{background:var(--card);border-color:var(--border);color:var(--foreground)}
.btn-ghost{color:var(--foreground)}
.btn-ic{width:2.75r;padding:0}
.vc-cta .btn-primary{flex:1}
.vc-scr{display:flex;align-items:center;gap:.375r;font-size:.8125r;color:var(--muted-foreground)}
.more{display:grid;justify-items:center;gap:.5r;padding:.5r 1.25r 2r}
.more .btn{width:100%;min-height:3r}
.more p{font-size:.8125r;color:var(--muted-foreground)}

/* empty / no results (StateCard, mobile) */
.state{display:flex;flex-direction:column;align-items:center;text-align:center;gap:.75r;margin:.75r 1.25r 0;padding:1.75r 1.25r;border-radius:1.5r;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.tile{display:grid;place-items:center;width:2.5r;height:2.5r;border-radius:.875r;background:var(--muted);color:var(--foreground)}
.tile .i{width:1.25r;height:1.25r}
.state h2{font-size:1.25r;line-height:1.75r;font-weight:600;letter-spacing:-.02em;text-wrap:balance}
.state p{font-size:.875r;line-height:1.6;color:var(--muted-foreground);max-width:20r}
.state .acts{display:flex;flex-direction:column;align-self:stretch;gap:.5r;margin-top:.25r}
.state .btn{width:100%}

/* sticky bar on scroll-up */
.stick{position:absolute;left:0;right:0;top:0;z-index:5;display:flex;align-items:center;gap:.5r;padding:.5r .75r;background:color-mix(in srgb,var(--background) 92%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-bottom:1px solid var(--border);box-shadow:0 8px 20px -18px rgb(0 0 0 / .6)}
.stick .capf,.stick .capb{margin:0;flex:1;min-height:2.75r;box-shadow:0 0 0 1px var(--card-ring);border-radius:.875r}
.stick .capb{padding:0 .75r}
.stick .capb b{font-size:.9375r;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stick .capb span{min-width:0}
.stick .chip{border-radius:.875r}
.stick .capf{min-width:0}
.stick>*:not(.capf):not(.capb){flex:none}

/* modal surfaces (menu, filters): scrim + locked page (inert) */
.scrim{position:absolute;inset:0;z-index:6;background:var(--scrim)}
.sheet{position:absolute;left:0;right:0;bottom:0;z-index:7;display:flex;flex-direction:column;background:var(--popover);border-radius:1.5r 1.5r 0 0;box-shadow:0 -20px 40px -24px rgb(0 0 0 / .5),0 0 0 1px var(--card-ring)}
.full{position:absolute;inset:0;z-index:7;display:flex;flex-direction:column;background:var(--background)}
.drawer{position:absolute;top:0;bottom:0;right:0;z-index:7;width:88%;display:flex;flex-direction:column;background:var(--popover);border-radius:1.5r 0 0 1.5r;box-shadow:-20px 0 40px -24px rgb(0 0 0 / .5),0 0 0 1px var(--card-ring)}
.grab{display:block;width:2.5r;height:.25r;margin:.5r auto 0;border-radius:999px;background:var(--border)}
.mhd{display:flex;align-items:center;justify-content:space-between;gap:.75r;min-height:3.5r;padding:.375r .75r .375r 1.25r;border-bottom:1px solid var(--border)}
.mhd h2{font-size:1.125r;line-height:1.5r;font-weight:600}
.mbody{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:.5r 0 1r}
.mfoot{display:flex;gap:.5r;padding:.75r 1.25r 1r;border-top:1px solid var(--border);background:var(--popover)}
.mfoot .btn{min-height:3r}
.mfoot .btn-primary{flex:1}
.sec{padding:.75r 1.25r}
.sec+.sec{border-top:1px solid var(--border)}
.sec h3{font-size:.9375r;line-height:1.375r;font-weight:600;margin-bottom:.5r}
.wrapc{display:flex;flex-wrap:wrap;gap:.5r}
.fld{display:flex;align-items:center;gap:.5r;width:100%;min-height:2.75r;padding:0 .875r;margin-top:.5r;border-radius:.875r;border:1px solid var(--border);background:var(--card);font-size:.9375r;text-align:left}
.fld .k{color:var(--muted-foreground);font-size:.8125r;min-width:5.5r}
.fld b{font-weight:600}
.fld .i{margin-left:auto;color:var(--muted-foreground)}
.fld.on{background:var(--brand-wash);border-color:var(--brand-selected-edge)}
.acc{display:flex;align-items:center;gap:.75r;width:100%;min-height:3.5r;padding:0 1.25r;text-align:left;border-top:1px solid var(--border)}
.acc span{display:grid;flex:1;min-width:0}
.acc b{font-size:.9375r;font-weight:600}
.acc small{font-size:.8125r;color:var(--muted-foreground)}
.acc small.on{color:var(--brand-accent);font-weight:600}
.acc .i{color:var(--muted-foreground)}
.applied.in{margin:0;padding:.5r 1.25r .75r;border-bottom:1px solid var(--border)}

/* menu list: 48 px rows (3r) */
.nl{display:grid;padding:.5r .75r}
.nl a,.nl button.nrow{display:flex;align-items:center;gap:.75r;min-height:3r;padding:0 .75r;border-radius:.75r;font-size:1r;font-weight:500;text-align:left;width:100%}
.nl a .i,.nl .nrow .i{color:var(--muted-foreground)}
.nl a .i.end{margin-left:auto;width:.875r;height:.875r}
.nl a[aria-current="page"]{background:var(--brand-selected-bg);color:var(--brand-accent);font-weight:600}
.nl a[aria-current="page"] .i{color:var(--brand-accent)}
.mlab{padding:.75r 1.5r .25r;font:600 .6875r/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:var(--muted-foreground)}
.mrow{display:flex;align-items:center;gap:.5r;min-height:3r;padding:.25r 1.25r .25r 1.5r;flex-wrap:wrap}
.mrow>.k{font-size:1r;font-weight:500;margin-right:auto}
.mrow .btn{min-height:2.75r}
.tseg{display:inline-flex;gap:0;padding:0;border-radius:.875r;background:var(--card);box-shadow:inset 0 0 0 1px var(--border)}
.tseg button{display:inline-flex;align-items:center;gap:.375r;min-height:2.75r;padding:0 .625r;border-radius:.875r;font-size:.8125r;font-weight:500}
.tseg button .i{width:.875r;height:.875r}
.tseg button[aria-checked="true"]{background:var(--brand-solid);color:var(--brand-solid-fg);font-weight:600}
.dark .tseg button[aria-checked="true"]{box-shadow:0 0 0 1px var(--brand-selected-edge)}
.hr{height:1px;margin:.5r 1.25r;background:var(--border)}
.who{display:flex;align-items:center;gap:.75r;padding:.75r 1.5r .25r}
.who .av{width:2.5r;height:2.5r;font-size:.875r}
.who b{display:block;font-size:1r}
.who small{font-size:.8125r;color:var(--muted-foreground)}

/* full-screen search (03) */
.sbar{display:flex;align-items:center;gap:.25r;padding:.375r .5r;border-bottom:1px solid var(--border)}
.sbar .capf{margin:0;flex:1;box-shadow:0 0 0 2px var(--brand-ring);min-height:2.75r}
.srow{display:flex;align-items:center;gap:.75r;width:100%;min-height:3r;padding:0 1.25r;font-size:.9375r;text-align:left}
.srow .i{color:var(--muted-foreground)}
.srow mark{background:none;color:var(--foreground);font-weight:700}
.srow small{margin-left:auto;font-size:.8125r;color:var(--muted-foreground)}
.srow a{flex:1;display:flex;align-items:center;min-height:2.75r}
.tagcv{margin-left:auto;font-size:.8125r;font-weight:400;color:var(--muted-foreground)}
.srow .x{margin-left:auto;display:inline-grid;place-items:center;width:2.75r;height:2.75r;margin-right:-.75r}
`);

const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></symbol>
<symbol id="i-back" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></symbol>
<symbol id="i-bookmark" viewBox="0 0 24 24"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></symbol>
<symbol id="i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-right" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></symbol>
<symbol id="i-cash" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></symbol>
<symbol id="i-case" viewBox="0 0 24 24"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></symbol>
<symbol id="i-searchx" viewBox="0 0 24 24"><path d="m13.5 8.5-5 5M8.5 8.5l5 5"/><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></symbol>
<symbol id="i-listc" viewBox="0 0 24 24"><path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/></symbol>
<symbol id="i-zap" viewBox="0 0 24 24"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></symbol>
<symbol id="i-sort" viewBox="0 0 24 24"><path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/></symbol>
<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></symbol>
<symbol id="i-monitor" viewBox="0 0 24 24"><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></symbol>
<symbol id="i-file" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 13h4M10 17h4"/></symbol>
<symbol id="i-building" viewBox="0 0 24 24"><rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/></symbol>
<symbol id="i-history" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/></symbol>
<symbol id="i-layout" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M9 21V9"/></symbol>
<symbol id="i-send" viewBox="0 0 24 24"><path d="M14.5 21.7a.5.5 0 0 0 .9-.1l6.5-19a.5.5 0 0 0-.6-.6l-19 6.5a.5.5 0 0 0-.1.9l7.9 3.2a2 2 0 0 1 1.1 1.1z"/><path d="m21.9 2.1-10.9 10.9"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></symbol>
<symbol id="i-gear" viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></symbol>
<symbol id="i-logout" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></symbol>
</svg>`;

/* ---------- pieces ---------- */
const STATE = {}; // per-frame id prefix
const header = (p, { signedIn = false, menuOpen = false, controls = "" } = {}) => `<header class="mh"><div class="mh-cp">
  <a class="mh-logo" href="#" aria-label="PeopleFlow, ir al sitio"><span class="logo" aria-hidden="true"></span></a>
  ${signedIn
    ? `<button type="button" class="mbtn acct" aria-label="Menú y cuenta de Mariana González" aria-expanded="${menuOpen}"${menuOpen ? ` aria-controls="${controls}"` : ""}><span class="av" aria-hidden="true">MG</span>${ic(menuOpen ? "x" : "menu")}</button>`
    : `<button type="button" class="mbtn" aria-expanded="${menuOpen}"${menuOpen ? ` aria-controls="${controls}"` : ""}>${ic(menuOpen ? "x" : "menu")}${menuOpen ? "Cerrar" : "Menú"}</button>`}
</div></header>`;

const capField = (p, ph = "Puesto o empresa") => `<form class="capf" role="search" aria-label="Buscar vacantes" onsubmit="return false">${ic("search")}<label class="sr-only" for="${p}-q">Buscar por puesto o empresa</label><input id="${p}-q" type="search" enterkeyhint="search" placeholder="${ph}" autocomplete="off"></form>`;
const capButton = (p, { compact = false } = {}) => `<button type="button" class="capb" aria-haspopup="dialog">${ic("search")}<span>${compact ? "<b>Buscar vacantes</b>" : "<b>¿Qué trabajo buscas?</b><small>Toda la república · Cualquier modalidad</small>"}</span></button>`;

const MODES = ["Presencial", "Híbrido", "Remoto"];
const chip = (label, { pressed = null, icon = null, caret = false, pill = 0, cls = "" } = {}) =>
  `<button type="button" class="chip ${cls}"${pressed === null ? ' aria-haspopup="dialog"' : ` aria-pressed="${pressed}"`}>${pressed !== null ? ic("check", "ck") : ""}${icon ? ic(icon, "lead") : ""}${label}${pill ? `<span class="pill num" aria-hidden="true">${pill}</span><span class="sr-only">, ${pill} aplicados</span>` : ""}${caret ? ic("down") : ""}</button>`;
const filtersChip = (n) => chip("Filtros", { icon: "sliders", pill: n });

const applied = (items, { inSheet = false } = {}) => `<div class="applied${inSheet ? " in" : ""}" role="group" aria-label="Filtros aplicados">${inSheet ? `<button type="button" class="clr">Limpiar todo</button>` : ""}${items.map(([k, v]) => `<span class="ap"><span class="k">${k}:</span><b>${v}</b><button type="button" aria-label="Quitar ${k}: ${v}">${ic("x")}</button></span>`).join("")}${inSheet ? "" : `<button type="button" class="clr">Limpiar todo</button>`}</div>`;

const sortBtn = (short = false) => `<button type="button" class="sortb" aria-haspopup="listbox" aria-label="Ordenar: Recientes">${ic("sort")}${short ? "" : `<span class="k">Orden:</span>`}<b>Recientes</b>${ic("down")}</button>`;

function vcard(key, p) {
  const j = JOBS[key];
  const cond = [`<li>${ic("globe")}${j.mode}</li>`, j.loc ? `<li>${ic("pin")}${j.loc}</li>` : "", `<li>${ic("clock")}${j.sched}</li>`, `<li>${ic("users")}${j.applicants}</li>`].join("");
  return `<li><article class="vc" aria-labelledby="${p}-${key}">
  <div class="vc-h"><span class="vc-logo" aria-hidden="true">${j.ini}</span><h3 class="vc-t" id="${p}-${key}"><a href="#">${esc(j.title)}</a></h3><p class="vc-co">${esc(j.company)}</p>${j.nueva ? `<span class="vc-act"><span class="badge">Nueva</span></span>` : ""}</div>
  <div class="vc-b"><ul class="vc-cond" aria-label="Condiciones principales">${cond}</ul><p class="vc-ex">${esc(j.excerpt)}</p>
    <div class="vc-sk" aria-label="Habilidades">${j.skills.map((s) => `<span class="badge">${esc(s)}</span>`).join("")}${j.skillsMore ? `<span class="badge">+${j.skillsMore}</span>` : ""}</div></div>
  <div class="vc-f"><div class="vc-sal"><p><span class="amt">${j.salary}</span> <span class="cur">MXN</span></p><p class="cad">${j.cadence}</p></div>
    <div class="vc-cta"><button type="button" class="btn btn-ghost btn-ic" aria-label="Guardar ${esc(j.title)}" aria-pressed="false">${ic("bookmark")}</button><a class="btn btn-primary" href="#">Ver vacante${ic("arrow")}</a></div><p class="vc-scr">${ic(j.scr)}${j.screening}</p></div>
</article></li>`;
}
const list = (p) => `<ul class="vlist" aria-label="Vacantes">${LIST.map((k) => vcard(k, p)).join("")}</ul>
  <div class="more"><button type="button" class="btn btn-outline">Ver más vacantes</button><p class="num">Mostrando 10 de 128</p></div>`;

const emptyCatalog = (p) => `<section class="state" aria-labelledby="${p}-empty"><span class="tile" aria-hidden="true">${ic("case")}</span>
  <h2 id="${p}-empty">Aún no hay vacantes</h2>
  <p>Deja tu CV sin registrarte y podrán contactarte cuando aparezca una vacante para tu perfil.</p>
  <div class="acts"><a class="btn btn-primary" href="#">${ic("file")}Deja tu CV</a><a class="btn btn-outline" href="#">Ir al inicio</a></div></section>`;
const noResults = (p) => `<section class="state" aria-labelledby="${p}-nr"><span class="tile" aria-hidden="true">${ic("searchx")}</span>
  <h2 id="${p}-nr">Sin resultados</h2>
  <p>Nada para «montacargas» presencial en Yucatán. Quita un filtro para ver más.</p>
  <div class="acts"><button type="button" class="btn btn-primary">Limpiar filtros</button><a class="btn btn-outline" href="#">${ic("file")}Deja tu CV</a></div></section>`;

/* ---------- direction tops: header + search + filters + count ---------- */
const NOF = { filters: 0, mode: null, applied: [] };
const NRF = { filters: 2, mode: "Presencial", applied: [["Estado", "Yucatán"]] };

const chipsRow = (d, f) => {
  const fs = f.filt || NOF;
  const modes = MODES.map((m) => chip(m, { pressed: fs.mode === m })).join("");
  if (d === "02") return `<div class="chips" role="group" aria-label="Filtros rápidos">${filtersChip(fs.filters)}<span class="gsep" aria-hidden="true"></span>${modes}${chip("Salario", { caret: true })}${chip("Jornada", { caret: true })}</div>`;
  if (d === "03") return `<div class="chips" role="group" aria-label="Filtros rápidos">${filtersChip(fs.filters)}${chip("Recientes", { icon: "sort", caret: true, cls: "srt" }).replace('aria-haspopup="dialog"', 'aria-haspopup="listbox" aria-label="Ordenar: Recientes"')}<span class="gsep" aria-hidden="true"></span>${modes}</div>`;
  return `<div class="chips" role="group" aria-label="Filtros rápidos">${filtersChip(fs.filters)}<span class="gsep" aria-hidden="true"></span>${modes}${chip("Ubicación", { caret: true })}${chip("Salario", { caret: true })}</div>`;
};

function top(d, p, f) {
  const empty = f.kind === "empty", nr = f.kind === "noresults";
  const fs = f.filt || NOF;
  const ap = fs.applied.length && d !== "02" ? applied(fs.applied) : "";
  if (d === "02") {
    const loc = nr ? `<b style="color:var(--foreground);font-weight:600">Yucatán</b>` : "Ciudad o estado";
    const q = nr ? ' value="montacargas"' : "";
    return `${header(p, f)}
<form class="two" role="search" aria-label="Buscar vacantes" onsubmit="return false">
  <div class="f">${ic("search")}<label class="sr-only" for="${p}-q">Puesto, empresa o palabra clave</label><input id="${p}-q" type="search" enterkeyhint="search" placeholder="Puesto o empresa"${q} autocomplete="off"></div>
  <button type="button" class="f" aria-haspopup="dialog">${ic("pin")}<span class="sr-only">Ubicación: </span>${loc}${ic("down", "end")}</button>
</form>
${empty ? "" : chipsRow(d, f)}${ap}
${empty || nr ? `<h1 class="sr-only" id="${p}-h1">Vacantes</h1>` : `<div class="rl"><h1 class="rc" id="${p}-h1"><b class="num">128</b> vacantes en México</h1>${sortBtn(true)}</div>`}`;
  }
  const hero = `<section class="hero" aria-labelledby="${p}-h1"><h1 class="dh" id="${p}-h1">Encuentra tu próximo <span class="hl">trabajo.</span></h1>
  ${d === "03" ? (nr ? capButton(p).replace("<b>¿Qué trabajo buscas?</b><small>Toda la república · Cualquier modalidad</small>", "<b>montacargas</b><small>Yucatán · Presencial</small>") : capButton(p)) : capField(p).replace(nr ? 'placeholder' : '\u0000', nr ? 'value="montacargas" placeholder' : '')}</section>`;
  const count = empty || nr ? "" : d === "03"
    ? `<div class="rl"><p class="rc" role="status"><b class="num">128</b> vacantes</p></div>`
    : `<div class="rl"><p class="rc" role="status"><b class="num">128</b> vacantes</p>${sortBtn()}</div>`;
  return `${header(p, f)}${hero}${empty ? "" : chipsRow(d, f)}${ap}${count}`;
}

/* ---------- overlays ---------- */
const themeRow = (p) => `<div class="mrow"><span class="k" id="${p}-tl">Tema</span><div class="tseg" role="radiogroup" aria-labelledby="${p}-tl"><button type="button" role="radio" aria-checked="true" tabindex="0">${ic("monitor")}Sistema</button><button type="button" role="radio" aria-checked="false" tabindex="-1">${ic("sun")}Claro</button><button type="button" role="radio" aria-checked="false" tabindex="-1">${ic("moon")}Oscuro</button></div></div>`;
const siteRows = (withCv = true) => `<a href="#" aria-current="page">${ic("search")}Vacantes</a>${withCv ? `<a href="#">${ic("file")}Deja tu CV<small class="tagcv">Sin registro</small></a>` : ""}<a href="#">${ic("building")}Para empresas${ic("right", "end")}</a>`;
function menuBody(p, signedIn) {
  if (!signedIn) return `<nav aria-label="Sitio"><div class="nl">${siteRows()}</div></nav><div class="hr" aria-hidden="true"></div>
  <div class="mrow"><span class="k">Ingresar</span><a class="btn btn-outline" href="#">Candidato</a><a class="btn btn-outline" href="#">Empresa</a></div>
  <div class="hr" aria-hidden="true"></div>${themeRow(p)}`;
  return `<div class="who"><span class="av" aria-hidden="true">MG</span><span><b>Mariana González</b><small>Cuenta de candidato</small></span></div>
  <nav aria-label="Tu cuenta"><div class="nl"><a href="#">${ic("layout")}Mi panel</a><a href="#">${ic("send")}Mis postulaciones</a><a href="#">${ic("bookmark")}Guardadas</a><a href="#">${ic("user")}Mi perfil</a><a href="#">${ic("file")}Mis CV</a><a href="#">${ic("gear")}Configuración</a></div></nav>
  <div class="hr" aria-hidden="true"></div><nav aria-label="Sitio"><div class="nl">${siteRows(false)}</div></nav>
  <div class="hr" aria-hidden="true"></div>${themeRow(p)}<div class="nl"><button type="button" class="nrow">${ic("logout")}Cerrar sesión</button></div>`;
}
function menu(d, p, f) {
  const signedIn = !!f.signedIn;
  const label = signedIn ? "Menú y cuenta" : "Menú";
  if (d === "01") return `<div class="full" role="dialog" aria-modal="true" aria-label="${label}" id="${p}-menu">${header(p + "m", { signedIn, menuOpen: true, controls: `${p}-menu` })}<div class="mbody">${menuBody(p, signedIn)}</div></div>`;
  if (d === "02") return `<div class="scrim" aria-hidden="true"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="${p}-mt" id="${p}-menu" style="max-height:92%"><span class="grab" aria-hidden="true"></span><div class="mhd"><h2 id="${p}-mt">${label}</h2><button type="button" class="mbtn" aria-label="Cerrar menú">${ic("x")}</button></div><div class="mbody">${menuBody(p, signedIn)}</div></div>`;
  return `<div class="scrim" aria-hidden="true"></div><div class="drawer" role="dialog" aria-modal="true" aria-labelledby="${p}-mt" id="${p}-menu"><div class="mhd"><h2 id="${p}-mt">${label}</h2><button type="button" class="mbtn" aria-label="Cerrar menú">${ic("x")}</button></div><div class="mbody">${menuBody(p, signedIn)}</div></div>`;
}

const SHEET_APPLIED = [["Modalidad", "Presencial"], ["Estado", "Nuevo León"], ["Salario", "desde $15,000"]];
const sortSec = (p) => `<section class="sec" aria-labelledby="${p}-so"><h3 id="${p}-so">Ordenar</h3><div class="wrapc" role="radiogroup" aria-labelledby="${p}-so">${["Recientes", "Mayor salario", "Menor salario"].map((s, i) => `<button type="button" class="chip" role="radio" aria-checked="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${ic("check", "ck")}${s}</button>`).join("")}</div></section>`;
const modeSec = (p) => `<section class="sec" aria-labelledby="${p}-mo"><h3 id="${p}-mo">Modalidad</h3><div class="wrapc" role="group" aria-labelledby="${p}-mo">${MODES.map((m) => chip(m, { pressed: m === "Presencial" })).join("")}</div></section>`;
const locSec = (p) => `<section class="sec" aria-labelledby="${p}-lo"><h3 id="${p}-lo">Ubicación</h3><button type="button" class="fld on" aria-haspopup="listbox"><span class="k">Estado</span><b>Nuevo León</b>${ic("down")}</button><button type="button" class="fld" aria-haspopup="listbox"><span class="k">Municipio</span>Todos${ic("down")}</button></section>`;
const salSec = (p) => `<section class="sec" aria-labelledby="${p}-sa"><h3 id="${p}-sa">Salario mensual</h3><label class="fld on" for="${p}-sal"><span class="k">Desde</span><b>$</b><input id="${p}-sal" inputmode="numeric" value="15,000" style="all:unset;font-weight:600;flex:1;min-width:0"><span style="color:var(--muted-foreground);font-size:calc(var(--rem)*.8125)">MXN</span></label></section>`;
const schedSec = (p) => `<section class="sec" aria-labelledby="${p}-jo"><h3 id="${p}-jo">Jornada</h3><div class="wrapc" role="group" aria-labelledby="${p}-jo">${["Tiempo completo", "Medio tiempo", "Por horas"].map((m) => chip(m, { pressed: false })).join("")}</div></section>`;
const foot = (n = 23) => `<div class="mfoot"><button type="button" class="btn btn-ghost">Limpiar</button><button type="button" class="btn btn-primary"><span>Ver <span class="num">${n}</span> vacantes</span></button></div>`;
const accRow = (t, s, on = false) => `<button type="button" class="acc" aria-expanded="false"><span><b>${t}</b><small${on ? ' class="on"' : ""}>${s}</small></span>${ic("down")}</button>`;

function filters(d, p) {
  if (d === "01") return `<div class="scrim" aria-hidden="true"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="${p}-ft" style="top:calc(var(--rem)*3.5)"><span class="grab" aria-hidden="true"></span>
  <div class="mhd"><h2 id="${p}-ft">Filtros</h2><button type="button" class="mbtn" aria-label="Cerrar filtros">${ic("x")}</button></div>${applied(SHEET_APPLIED, { inSheet: true })}
  <div class="mbody">${sortSec(p)}${modeSec(p)}${locSec(p)}${salSec(p)}${schedSec(p)}</div>${foot()}</div>`;
  if (d === "02") return `<div class="full" role="dialog" aria-modal="true" aria-labelledby="${p}-ft">
  <div class="mhd"><h2 id="${p}-ft">Filtros</h2><button type="button" class="mbtn">${ic("x")}Cerrar</button></div>${applied(SHEET_APPLIED, { inSheet: true })}
  <div class="mbody" style="padding-top:0">${sortSec(p)}${modeSec(p)}<div>${accRow("Ubicación", "Nuevo León", true)}${accRow("Salario", "desde $15,000", true)}${accRow("Condiciones", "Jornada, contrato, beneficios")}${accRow("Tu perfil", "Experiencia, estudios, idiomas")}</div></div>${foot()}</div>`;
  return `<div class="scrim" aria-hidden="true"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="${p}-ft" style="height:56%"><span class="grab" aria-hidden="true"></span>
  <div class="mhd"><h2 id="${p}-ft">Filtros</h2><button type="button" class="mbtn" aria-label="Cerrar filtros">${ic("x")}</button></div>${applied(SHEET_APPLIED, { inSheet: true })}
  <div class="mbody">${sortSec(p)}${modeSec(p)}<div>${accRow("Ubicación", "Nuevo León", true)}${accRow("Salario", "desde $15,000", true)}</div></div>${foot()}</div>`;
}

const searchView = (p) => `<div class="full" role="dialog" aria-modal="true" aria-label="Buscar vacantes" id="${p}-search">
  <div class="sbar"><button type="button" class="mbtn" aria-label="Volver" style="border:0">${ic("back")}</button>
    <form class="capf" role="search" onsubmit="return false">${ic("search")}<label class="sr-only" for="${p}-sq">Puesto o empresa</label><input id="${p}-sq" type="search" enterkeyhint="search" value="vent" autocomplete="off"><button type="button" class="mbtn" style="border:0;min-width:calc(var(--rem)*2.75);margin-right:calc(var(--rem)*-.75)" aria-label="Borrar búsqueda">${ic("x")}</button></form></div>
  <div class="mbody" style="padding-top:calc(var(--rem)*.25)">
    <div class="sec"><h3 id="${p}-dn">Dónde</h3><button type="button" class="fld" aria-haspopup="listbox" aria-describedby="${p}-dn">${ic("pin").replace('class="i "', 'class="i " style="margin:0;color:var(--brand-accent)"')}<b>Toda la república</b>${ic("down")}</button></div>
    <div class="sec"><h3 id="${p}-sm">Modalidad</h3><div class="wrapc" role="group" aria-labelledby="${p}-sm">${MODES.map((m) => chip(m, { pressed: false })).join("")}</div></div>
    <section aria-labelledby="${p}-sg"><h3 class="mlab" id="${p}-sg">Puestos con vacantes</h3><ul>
      <li><button type="button" class="srow">${ic("search")}<span>Ejecutivo(a) de <mark>Vent</mark>as B2B</span></button></li>
      <li><button type="button" class="srow">${ic("search")}<span>Asesor(a) de <mark>vent</mark>as en piso</span></button></li>
      <li><button type="button" class="srow">${ic("search")}<span>Coordinador(a) de <mark>vent</mark>as</span></button></li></ul></section>
    <section aria-labelledby="${p}-rc"><h3 class="mlab" id="${p}-rc">Recientes en este teléfono</h3><ul>
      <li><div class="srow">${ic("history")}<a href="#">Analista de nómina</a><button type="button" class="x" aria-label="Quitar «Analista de nómina» de recientes">${ic("x")}</button></div></li>
      <li><div class="srow">${ic("history")}<a href="#">Montacargas · Nuevo León</a><button type="button" class="x" aria-label="Quitar «Montacargas · Nuevo León» de recientes">${ic("x")}</button></div></li></ul></section>
  </div><div class="mfoot"><button type="submit" class="btn btn-primary">${ic("search")}Buscar «vent»</button></div></div>`;

const stickyBar = (d, p) => {
  if (d === "02") return `<div class="stick"><button type="button" class="capb" aria-haspopup="dialog" aria-label="Editar búsqueda: todas las vacantes, toda la república">${ic("search")}<span><b>Todas las vacantes</b></span></button>${filtersChip(0)}</div>`;
  if (d === "03") return `<div class="stick">${capButton(p, { compact: true })}${filtersChip(0)}<button type="button" class="mbtn" aria-expanded="false" aria-label="Menú">${ic("menu")}</button></div>`;
  return `<div class="stick">${capField(p + "s")}${filtersChip(0)}</div>`;
};

/* ---------- one phone ---------- */
const RAYS = { dark: { rayColor1: "#B266FF", rayColor2: "#9336EA" }, light: { rayColor1: "#7B22C9", rayColor2: "#5B1899", lightMode: true, opacity: 0.75 } };
function phone(d, f) {
  const p = `p${d}${f.id}`;
  const theme = f.theme === "dark" ? "dark" : "lt";
  const rays = (d === "01" || d === "03") && f.rays !== false && !["scrollDown", "scrollUp"].includes(f.kind);
  const fx = rays ? `<div class="fx fx-rays" aria-hidden="true" data-seed="41" data-props="${esc(JSON.stringify(RAYS[f.theme]))}"></div>` : "";
  const modal = ["menu", "filters", "search"].includes(f.kind);
  const body = f.kind === "empty" ? emptyCatalog(p) : f.kind === "noresults" ? noResults(p) : list(p);
  const shift = f.kind === "scrollDown" ? f.shiftDown : f.kind === "scrollUp" ? f.shiftUp : 0;
  const page = `<div class="scr"${modal ? " inert" : ""}${f.kind === "scrollUp" ? ' data-scroll="end"' : shift ? ` style="transform:translateY(-${shift}px)"` : ""}>${fx}${top(d, p, f)}${body}</div>`;
  const over = f.kind === "menu" ? menu(d, p, f) : f.kind === "filters" ? filters(d, p) : f.kind === "search" ? searchView(p) : f.kind === "scrollUp" ? stickyBar(d, p) : "";
  const measure = ["first", "empty", "noresults"].includes(f.kind) ? ` data-measure="${f.kind === "first" ? ".vc" : ".state"}"` : "";
  return `<div class="ph d${d} ${theme}${f.xl ? " xl" : ""}" data-theme="${f.theme}"${measure} data-frame="${f.id}">${page}${over}</div>`;
}

function cell(d, f) {
  return `<section class="cell" aria-labelledby="c${d}${f.id}"><p class="cap" id="c${d}${f.id}"><b>${f.cap}</b><span>${f.sub}</span></p>
  <div class="row"><div class="rail" aria-hidden="true"></div>${phone(d, f)}</div>${f.note ? `<p class="note">${f.note}</p>` : ""}</section>`;
}

/* ---------- frames per direction ---------- */
function frames(d) {
  const brand = d !== "02";
  const sticky = { "01": "Solo regresa la cápsula de búsqueda + «Filtros» (60 px); el logo y el menú no.", "02": "Regresa un resumen de la búsqueda (toca para editar los dos campos) + «Filtros».", "03": "Regresa una barra con la cápsula (abre la búsqueda a pantalla completa), «Filtros» y el menú." }[d];
  const menuKind = { "01": "pantalla completa", "02": "hoja inferior (al alcance del pulgar)", "03": "cajón desde la derecha" }[d];
  const filt = { "01": "Hoja casi completa (debajo del encabezado).", "02": "Pantalla completa estilo Get on Board: «Ordenar» primero, grupos plegados con su resumen.", "03": "Hoja al 50 % que se arrastra a pantalla completa; los grupos largos van plegados." }[d];
  const F = [
    { id: "a", kind: "first", theme: "dark", cap: "390 × 844 · oscuro · visitante con vacantes", sub: "Primera pantalla.", note: brand ? "Rayos de S10 en un fondo de ≈ 200 px detrás del encabezado, el título y la búsqueda; se apagan antes de los filtros." : "Sin efecto de marca: la marca vive solo en el encabezado." },
    { id: "b", kind: "first", theme: "light", cap: "390 × 844 · claro · visitante con vacantes", sub: "Primera pantalla." },
    { id: "c", kind: "first", theme: "dark", xl: true, cap: "360 × 800 · texto grande (115 %)", sub: "Android con texto grande: todo escala con la fuente raíz, nada se sale.", note: "Los chips siguen en una fila que se desliza; los botones crecen en alto, no se recortan." },
    { id: "d", kind: "empty", theme: "dark", cap: "390 × 844 · oscuro · catálogo vacío (staging hoy)", sub: "Sin filtros ni orden: no hay nada que filtrar.", note: "Título de una línea, una línea de apoyo y dos acciones de 44 px. Sin «Avísame»: el producto no tiene alertas." },
    { id: "e", kind: "noresults", theme: "light", filt: NRF, cap: "390 × 844 · claro · sin resultados con filtros", sub: "La búsqueda y los filtros se quedan visibles.", note: "«Limpiar filtros» conserva la búsqueda; «Limpiar todo» en la fila de aplicados hace lo mismo." },
    { id: "f", kind: "scrollDown", theme: "dark", shiftDown: d === "02" ? 560 : 620, cap: "Bajando la lista", sub: "La barra se oculta: toda la pantalla es contenido." },
    { id: "g", kind: "scrollUp", theme: "dark", shiftUp: d === "02" ? 1640 : 1700, cap: "Subiendo (o al final de la lista)", sub: sticky, note: "Al final: «Ver más vacantes» en lugar de paginación o scroll infinito." },
    { id: "h", kind: "filters", theme: "dark", cap: "Filtros abiertos", sub: filt, note: "Pie fijo: «Limpiar» + «Ver 23 vacantes» (N sale de /v2/jobs con el borrador; mientras carga dice «Ver vacantes»). Página detrás bloqueada." },
    { id: "i", kind: "menu", theme: "dark", cap: "Menú abierto · visitante", sub: `Menú como ${menuKind}; la página no se desplaza detrás.`, note: "Filas de 48 px: Vacantes · Deja tu CV · Para empresas; una fila «Ingresar: Candidato / Empresa»; el tema vive aquí." },
    { id: "j", kind: "menu", signedIn: true, theme: "light", cap: "Menú abierto · candidato con sesión", sub: "El botón del encabezado lleva sus iniciales; la cuenta reemplaza a «Ingresar».", note: "Contenido de S1 + «Configuración» (L11). «Deja tu CV» sale: ya tiene cuenta y CV." },
  ];
  if (d === "03") F.splice(8, 0, { id: "k", kind: "search", theme: "dark", cap: "Búsqueda a pantalla completa", sub: "Se abre al tocar la cápsula: escribir, dónde, modalidad, puestos y recientes.", note: "«Puestos con vacantes» sale de títulos publicados (no inventa); «Recientes» vive solo en el teléfono." });
  return F;
}

/* ---------- artboards ---------- */
const MOTION = `<div class="motion"><span id="mo-l">Movimiento</span><div class="seg2" role="group" aria-labelledby="mo-l" data-motion-switch><button type="button" value="full" aria-pressed="true">Animado</button><button type="button" value="reduce" aria-pressed="false">Reducido</button></div><small>«Reducido» simula <code>prefers-reduced-motion</code>: un solo fotograma.</small></div>`;
const MEASURE = `
document.querySelectorAll('.scr[data-scroll="end"]').forEach(function (s) { s.style.transform = 'translateY(-' + Math.max(0, s.offsetHeight - s.parentNode.offsetHeight) + 'px)'; });
document.querySelectorAll('.ph').forEach(function (ph) {
  var rail = ph.parentNode.querySelector('.rail'); if (!rail) return;
  var add = function (y, html, cls, nudge) { var t = document.createElement('span'); t.className = 'tick' + (cls ? ' ' + cls : ''); t.style.top = y + 'px'; if (nudge) t.style.transform = 'translateY(calc(-50% + ' + nudge + 'px))'; t.innerHTML = html; rail.appendChild(t); return t; };
  var h = ph.offsetHeight, third = Math.round(h / 3);
  add(0, 'y 0');
  var sel = ph.dataset.measure, el = sel && ph.querySelector(sel), y = null;
  if (el) { y = Math.round(el.getBoundingClientRect().top - ph.getBoundingClientRect().top); ph.dataset.firstY = y; }
  add(third, '⅓ · ' + third, '', y !== null && Math.abs(y - third) < 36 ? (y >= third ? -22 : 22) : 0);
  if (y !== null) add(y, (sel === '.vc' ? '1.er resultado' : 'estado vacío') + '<br>y ' + y, 'first');
});`;

const why = {
  "01": [
    ["El primer resultado queda en y 284 (34 % de 844) contra 508 hoy (60 %); con texto al 115 % en 360, y 361 contra 569.", "research.md · Measured audit; Principle 1"],
    ["Se queda la firma que te gustó (S10), pero comprimida a ≈ 200 px: los sitios de resultados no llevan h1 grande; los inicios sí.", "research.md · Benchmark («Homes carry the brand…»)"],
    ["Un solo conteo y una fila de chips que se desliza en lugar del segmento de ancho fijo que se desbordaba a 360 con texto grande.", "research.md · Principio 2; Medición (115 %)"],
    ["Al bajar solo regresa la búsqueda: encabezados fijos pequeños y parcialmente persistentes.", "research.md · Evidence (nngroup sticky-headers)"],
    ["Menú y filtros como superficies modales reales con pie fijo y objetivos ≥ 44 px.", "research.md · Principio 3; WCAG 2.5.5"],
  ],
  "02": [
    ["El primer resultado sube a y 270 (315 a 360 con texto al 115 %): el rango de Indeed / OCC / Computrabajo (262–305).", "research.md · Benchmark"],
    ["El h1 es el conteo («128 vacantes en México»): un solo conteo y nada de título display en una página de resultados.", "research.md · Dirección 2; Principio 2"],
    ["Dos campos (qué / dónde) como los líderes en México; la ubicación usa el mismo estado/municipio del escritorio.", "research.md · Benchmark (Indeed, Computrabajo)"],
    ["Filtros a pantalla completa con «Ordenar» primero y «Ver N vacantes» fijo, como Get on Board.", "research.md · Benchmark; nngroup applying-filters"],
    ["Costo: la bolsa pierde la firma de S10 en celular; se ve como cualquier bolsa.", "research.md · Dirección 2"],
  ],
  "03": [
    ["La cápsula ocupa una sola fila y abre una vista dedicada: la búsqueda es el foco y se expande al tocarla.", "research.md · Evidence (Material 3 search)"],
    ["El primer resultado cae en y 292 aun con los rayos de S10 compactos detrás del título (386 a 360 con texto al 115 %).", "research.md · Principle 1"],
    ["Filtros en hoja inferior que arranca al 50 % y se arrastra a completa, con «Ver N vacantes» fijo.", "research.md · Evidence (M3 sheets; nngroup mobile-faceted-search)"],
    ["Recientes y puestos sugeridos ayudan a quien vuelve; las sugerencias salen de títulos publicados, no de un catálogo inventado.", "research.md · Dirección 3"],
    ["Costo: una pantalla más que construir y probar (foco, Escape, atrás del navegador) y la búsqueda ya no se ve como campo de texto.", "research.md · Dirección 3"],
  ],
};

const ART = [
  { n: "01", file: "01-compacto-con-marca.html", title: "Compacto con marca", rec: true,
    tradeoff: "La firma de S10 se queda, pero en un fondo de ≈ 200 px detrás de un encabezado de 56 px y un título de una línea; debajo, cápsula de búsqueda, una fila de chips que se desliza y una sola línea «N vacantes · Orden». El primer resultado sube de y=508 a y=284. A cambio se pierden el rótulo, el subtítulo y el título de dos líneas que hoy dan la presencia de marca.",
    shows: ["<b>Cambia solo en celular:</b> encabezado compacto (cápsula de S6 a 56 px, tema dentro del menú), título de una línea, cápsula de 48 px, chips «Filtros (n)» · Presencial · Híbrido · Remoto · Ubicación · Salario (sin «Todas»: tocar otra vez el chip activo lo quita), un conteo con el orden al lado.", "<b>Superficies:</b> filtros en hoja casi completa; menú a pantalla completa."] },
  { n: "02", file: "02-utilidad-pura.html", title: "Utilidad pura",
    tradeoff: "El patrón de Indeed / OCC: sin título display ni rayos en celular; la búsqueda en dos campos (qué / dónde) arriba de todo, chips, y el h1 es el propio conteo. Es la que más contenido muestra (primer resultado en y=270) y la más fácil de construir; a cambio la bolsa en celular pierde la firma que acabas de aprobar en S10 y se parece a cualquier bolsa.",
    shows: ["<b>Cambia solo en celular:</b> sin hero; dos campos (Puesto o empresa / Ciudad o estado), chips «Filtros (n)» · modalidades · Salario · Jornada, h1 «128 vacantes en México» con el orden.", "<b>Superficies:</b> filtros a pantalla completa con grupos plegados; menú como hoja inferior."] },
  { n: "03", file: "03-busqueda-a-pantalla-completa.html", title: "Búsqueda a pantalla completa",
    tradeoff: "Rayos compactos y título de una línea como 01, pero la búsqueda es un botón-cápsula de dos líneas que abre una vista dedicada (qué, dónde, modalidad, puestos con vacantes, recientes). La lista arranca en y=292 y la búsqueda tiene todo el espacio; a cambio hay una pantalla más que construir y la búsqueda ya no se ve como un campo donde escribir.",
    shows: ["<b>Cambia solo en celular:</b> cápsula «¿Qué trabajo buscas? / Toda la república · Cualquier modalidad», chips «Filtros (n)» · «Recientes ▾» · modalidades, una línea con el conteo.", "<b>Superficies:</b> búsqueda a pantalla completa; filtros en hoja al 50 %; menú en cajón desde la derecha."] },
];

const read = (f) => readFileSync(join(SIG, f), "utf8");
function artboard(a) {
  const F = frames(a.n);
  const rays = a.n !== "02";
  const scripts = `<script>${read("fx-runtime.js")}</script>${rays ? `<script>${read("fx-siderays.js")}</script><script>PFX.mountAll('.fx-rays',function(h){return PFXSideRays(h);});</script>` : ""}<script>${MEASURE}</script>`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=1660"><title>${a.n} · ${esc(a.title)} · Bolsa en celular</title>
<style>${tokens}${chrome}${mock}
.ph{--logo-d:url(data:image/webp;base64,${LOGO.dark});--logo-l:url(data:image/webp;base64,${LOGO.light})}</style></head>
<body>${sprite}<main class="ab">
<header class="intro"><div><p class="kicker">Bolsa en celular · ${a.n} de 03${a.rec ? " · recomendada" : ""}</p><h1>${esc(a.title)}</h1><p class="tradeoff">${a.tradeoff}</p>
  <div class="shows">${a.shows.map((s) => `<p>${s}</p>`).join("")}</div>${rays ? MOTION : ""}
  <p class="legend" style="margin-top:16px"><span><b>y</b> en la regla de cada teléfono: medido en vivo desde el borde superior del viewport.</span><span>Línea <b>⅓</b>: tope sugerido del cromo (Principio 1).</span><span>Hoy: primer resultado en <b>y 508</b>.</span></p></div>
  <div class="side"><aside class="why" aria-labelledby="why-h"><h2 id="why-h">Por qué</h2><ul>${why[a.n].map(([t, c]) => `<li>${t} <cite>— ${c}</cite></li>`).join("")}</ul></aside>
  <figure class="desk"><h2>Escritorio · sin cambios</h2><div class="pair"><img alt="Captura de app.staging.peopleflow.tech/vacantes a 1440 px, tema oscuro, tal como está hoy" src="data:image/jpeg;base64,${DESK.dark}"><img alt="La misma página a 1440 px en tema claro" src="data:image/jpeg;base64,${DESK.light}"></div><figcaption><p>Captura del sitio en staging (18 dic 2026). Esta dirección solo cambia la vista de celular; el escritorio queda como en S10.</p></figcaption></figure></div></header>
<div class="grid">${F.map((f) => cell(a.n, f)).join("\n")}</div>
</main>${scripts}</body></html>`;
}

for (const a of ART) writeFileSync(join(out, a.file), artboard(a));
const prev = (() => { try { return JSON.parse(readFileSync(join(out, "design.json"), "utf8")); } catch { return null; } })();
const manifest = {
  title: "Bolsa en celular · /vacantes",
  brief: "«La mayoría ingresa desde un celular» (L24): la bolsa en 390 deja el primer resultado en y=508. Tres direcciones solo para celular (research.md): 01 Compacto con marca (recomendada), 02 Utilidad pura, 03 Búsqueda a pantalla completa. Cada una muestra primera pantalla oscuro/claro con vacantes, 360 con texto al 115 %, catálogo vacío, sin resultados, scroll abajo/arriba, filtros, menú de visitante y de candidato. Escritorio sin cambios.",
  feature: "odd/tasks/public-board-chrome.md",
  artboards: ART.map((a) => ({ file: a.file, title: `${a.n} · ${a.title}`, tradeoff: a.tradeoff, width: 1660, height: prev?.artboards?.find((x) => x.file === a.file)?.height || 4200 })),
};
writeFileSync(join(out, "design.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("built", ART.map((a) => a.file).join(", "));
