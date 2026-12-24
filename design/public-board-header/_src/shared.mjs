/* Shared pieces for design/public-board-header (board content as it is today on /vacantes). */
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const ic = (id, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;

/* ---------- people ---------- */
export const EMPLOYER = { name: "Mariana Ortiz", ini: "MO", company: "Grupo Altavista", email: "mariana.ortiz@grupoaltavista.mx" };

/* ---------- jobs (same projection PublicVacancyCard renders) ---------- */
export const JOBS = {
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
export const LIST = ["nomina", "montacargas", "frontend"];

/* ---------- tokens and base CSS (design/system.md: light/dark, Brand purple, Radius, Shadows, Geist) ---------- */
export const baseCss = `
:root,.lt{
  --background:#F7F5FB;--foreground:#1A1626;--card:#FFFFFF;--popover:#FFFFFF;
  --primary:oklch(0.491 0.27 292.581);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#F1EEF7;--muted:#F1EEF7;--accent:#F1EEF7;--muted-foreground:#6B6480;--border:#E4DFF0;--input:#E4DFF0;
  --brand-decorative-strong:oklch(0.54 0.15 292.581);--primary-text:var(--primary);
  --brand-wash:color-mix(in oklab,var(--primary) 6%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 10%,var(--card));
  --brand-selected-fg:var(--primary-text);
  --brand-selected-edge:color-mix(in oklab,var(--primary) 40%,var(--card));
  --brand-ring:var(--primary-text);--brand-ring-halo:color-mix(in oklab,var(--primary) 22%,transparent);
  --brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-glow:radial-gradient(38% 160% at 100% 0%,color-mix(in oklab,var(--primary-text) 12%,transparent),transparent 72%),radial-gradient(30% 120% at 0% 100%,color-mix(in oklab,var(--primary-text) 5%,transparent),transparent 70%);
  --brand-header-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,var(--border)),0 10px 24px -18px color-mix(in srgb,var(--primary) 55%,transparent);
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --shadow-lg:0 10px 15px -3px rgb(0 0 0 / .1),0 4px 6px -4px rgb(0 0 0 / .1);
  --card-ring:color-mix(in srgb,var(--foreground) 5%,transparent);
  --overlay:0 0 0;
  --font-sans:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  --font-mono:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
  color-scheme:light;
}
.dark{
  --background:#0C0912;--foreground:#F6F2FF;--card:#15121F;--popover:#1A1626;
  --primary:oklch(0.432 0.232 292.759);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#171226;--muted:#171226;--accent:#171226;--muted-foreground:#A79FBF;--border:#262233;--input:#262233;
  --brand-decorative-strong:oklch(0.70 0.14 292.759);--primary-text:var(--brand-decorative-strong);
  --brand-wash:color-mix(in oklab,var(--primary) 11%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 24%,var(--card));
  --brand-selected-fg:var(--primary-text);
  --brand-selected-edge:color-mix(in oklab,var(--brand-decorative-strong) 55%,var(--card));
  --brand-ring:var(--primary-text);--brand-ring-halo:color-mix(in oklab,var(--brand-decorative-strong) 30%,transparent);
  --brand-accent:var(--primary-text);--brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-glow:radial-gradient(38% 160% at 100% 0%,color-mix(in oklab,var(--primary-text) 22%,transparent),transparent 72%),radial-gradient(30% 120% at 0% 100%,color-mix(in oklab,var(--primary-text) 9%,transparent),transparent 70%);
  --brand-header-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 34%,var(--border));
  --card-ring:color-mix(in srgb,var(--foreground) 10%,transparent);
  --overlay:255 255 255;
  color-scheme:dark;
}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
ul,ol{list-style:none}
a{color:inherit;text-decoration:none}
button{font:inherit;color:inherit;cursor:pointer}
html{background:#F1EEF7}
body{font-family:var(--font-sans);font-size:14px;line-height:1.5;color:var(--foreground);-webkit-font-smoothing:antialiased}
.i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
:focus-visible{outline:2px solid var(--brand-ring);outline-offset:2px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.num{font-variant-numeric:tabular-nums}

/* ---------- artboard chrome ---------- */
.board{width:1520px;padding:40px 40px 64px;display:flex;flex-direction:column;gap:56px;background:#F1EEF7;color:#1A1626}
.intro{display:grid;grid-template-columns:minmax(0,1fr) 520px;gap:40px;align-items:start}
.intro .eyebrow{font:600 12px/1 var(--font-sans);letter-spacing:.08em;text-transform:uppercase;color:#6B6480}
.intro h1{margin-top:10px;font-size:32px;line-height:40px;font-weight:650;letter-spacing:-.03em}
.intro .why{margin-top:10px;font-size:16px;line-height:26px;color:#1A1626;max-width:760px}
.intro dl{display:grid;gap:12px;padding:20px 24px;border-radius:18px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0}
.intro dt{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#6B6480}
.intro dd{font-size:14px;line-height:22px;color:#1A1626}
.intro dd+dt{margin-top:4px}
.frame{display:flex;flex-direction:column;gap:12px}
.frame-label{font-size:15px;line-height:22px;font-weight:600;color:#1A1626;display:flex;flex-wrap:wrap;gap:8px 10px;align-items:baseline}
.frame-label code{font:600 12px/1 var(--font-mono);padding:5px 8px;border-radius:8px;background:#FFFFFF;box-shadow:0 0 0 1px #E4DFF0;color:#1A1626}
.frame-note{font-size:14px;line-height:22px;color:#6B6480;max-width:1180px}
.frame-body{position:relative;width:1440px;border-radius:20px;overflow:hidden;background:var(--background);color:var(--foreground);box-shadow:0 0 0 1px #E4DFF0,0 18px 40px -30px rgb(26 22 38 / .45)}
.frame-body.crop{overflow:hidden}
.phones{display:grid;grid-template-columns:repeat(3,390px);gap:48px}
.phone-wrap{display:flex;flex-direction:column;gap:10px}
.phone-wrap .frame-label{font-size:14px}
.phone{position:relative;width:390px;height:844px;border-radius:32px;overflow:hidden;background:var(--background);color:var(--foreground);box-shadow:0 0 0 1px #E4DFF0,0 18px 40px -30px rgb(26 22 38 / .45)}
.row-title{font-size:20px;line-height:28px;font-weight:650;letter-spacing:-.02em;margin-bottom:-24px}

/* ---------- product primitives ---------- */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 16px;border-radius:18px;font-size:14px;font-weight:500;border:1px solid transparent;background:transparent;white-space:nowrap;text-align:center}
.btn-primary{background:var(--brand-solid);color:var(--brand-solid-fg)}
.btn-primary:hover{background:color-mix(in srgb,var(--primary) 85%,var(--background))}
.btn-outline{background:var(--background);border-color:var(--border)}
.btn-outline:hover,.btn-ghost:hover{background:var(--muted)}
.btn-ghost{color:var(--foreground)}
.btn-ic{width:40px;padding:0}
.btn-lg{min-height:44px;padding:0 20px}
.badge{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:8px;font-size:12px;line-height:16px;font-weight:500;white-space:nowrap;background:var(--secondary);color:var(--foreground)}
.avatar{display:grid;place-items:center;width:32px;height:32px;border-radius:999px;background:var(--muted);box-shadow:inset 0 0 0 1px var(--border);font-size:13px;font-weight:600;color:var(--foreground);flex:none}
.avatar.lg{width:40px;height:40px;font-size:14px}
.wordmark{display:inline-flex;align-items:baseline;font-size:21px;line-height:1;font-weight:800;letter-spacing:-.04em;color:var(--foreground);white-space:nowrap}
.wordmark em{font-style:italic;font-weight:500;letter-spacing:-.02em;color:var(--primary-text);margin-left:1px}
.icon-btn{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;border:0;background:none;color:var(--muted-foreground)}
.icon-btn:hover{background:rgb(var(--overlay) / .05);color:var(--foreground)}
.menu{position:absolute;z-index:60;display:grid;gap:2px;padding:4px;border-radius:18px;background:var(--popover);box-shadow:var(--shadow-lg),0 0 0 1px var(--card-ring)}
.menu[hidden]{display:none}
.menu .mi{display:flex;align-items:center;gap:8px;min-height:36px;padding:6px 10px;border-radius:14px;font-size:14px;color:var(--foreground)}
.menu .mi .i{color:var(--muted-foreground)}
.menu .mi:hover,.menu .mi:focus-visible{background:var(--accent)}
.menu .sep{height:1px;margin:4px -4px;background:var(--border)}
.menu .who{display:flex;align-items:center;gap:10px;padding:8px 10px}
.menu .who b{display:block;font-size:14px;font-weight:600}
.menu .who small{display:block;font-size:12px;color:var(--muted-foreground)}
.menu .grp{padding:6px 10px 2px;font-size:12px;color:var(--muted-foreground)}
.opt{display:grid;gap:2px;padding:10px 12px;border-radius:14px}
.opt b{font-size:14px;font-weight:600}
.opt small{font-size:13px;line-height:1.4;color:var(--muted-foreground)}
.opt:hover,.opt:focus-visible,.opt[aria-current="page"]{background:var(--accent)}
.viewas{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--border);background:var(--muted);font-size:13px;font-weight:500;color:var(--foreground);white-space:nowrap}
.viewas .i{width:14px;height:14px;color:var(--muted-foreground)}
.pop{position:absolute;z-index:60;width:300px;padding:14px 16px;border-radius:18px;background:var(--popover);box-shadow:var(--shadow-lg),0 0 0 1px var(--card-ring);font-size:13px;line-height:20px;color:var(--muted-foreground)}
.pop b{display:block;margin-bottom:2px;font-size:14px;color:var(--foreground)}
.pop[hidden]{display:none}
.skel{display:block;border-radius:18px;background:var(--muted)}

/* ---------- board content: hero (JobsNavigationIsland, lg) ---------- */
.content{max-width:1280px;margin:0 auto;padding:24px 24px 40px;display:flex;flex-direction:column;gap:20px}
.hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;column-gap:40px;row-gap:24px;padding:28px 32px;border-radius:24px;background:var(--brand-glow),linear-gradient(135deg,var(--brand-selected-bg),var(--brand-wash));box-shadow:var(--brand-header-shadow)}
.eyebrow-b{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;letter-spacing:.025em;text-transform:uppercase;color:var(--brand-accent)}
.eyebrow-b::before{content:"";width:6px;height:6px;border-radius:999px;background:var(--brand-accent)}
.hero h1,.hero .h1{margin-top:4px;font-size:30px;line-height:38px;font-weight:600;letter-spacing:-.025em}
.hero .sub{margin-top:2px;font-size:15px;line-height:24px;color:var(--muted-foreground)}
.hero .count{display:grid;justify-items:end;gap:2px;text-align:right}
.hero .count b{font-size:40px;line-height:44px;font-weight:600;letter-spacing:-.025em;color:var(--primary-text)}
.hero .count span{font-size:13px;line-height:18px;color:var(--muted-foreground)}
.searchbar{grid-column:1 / -1;display:flex;align-items:center;padding:6px;border-radius:22px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.sfield{flex:1;min-width:0;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 16px;border-radius:18px;font-size:16px;color:var(--muted-foreground)}
.sfield .i{width:18px;height:18px;color:var(--brand-accent)}
.sfield.loc{flex:none;width:320px}
.sfield.loc .i:last-child{margin-left:auto;color:var(--muted-foreground);width:16px;height:16px}
.vsep{width:1px;height:28px;background:var(--border);flex:none}
.searchbar .btn-primary{min-height:48px;padding:0 24px}
.toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 -24px;padding:12px 24px;border-bottom:1px solid var(--border)}
.seg{display:inline-flex;align-items:center;gap:2px;height:44px;padding:3px;border-radius:14px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border)}
.seg button{display:inline-flex;align-items:center;gap:6px;height:100%;padding:0 14px;border:0;border-radius:10px;background:none;font-size:14px;font-weight:500;color:color-mix(in srgb,var(--foreground) 80%,transparent)}
.seg button .i{display:none;width:14px;height:14px}
.seg button[aria-checked="true"]{background:var(--brand-solid);color:var(--brand-solid-fg);font-weight:600}
.dark .seg button[aria-checked="true"]{box-shadow:0 0 0 1px var(--brand-selected-edge)}
.seg button[aria-checked="true"] .i{display:block}
.grpbtn{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 12px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;font-weight:500}
.grpbtn .i:first-child{color:var(--brand-accent)}
.grpbtn .i:last-child{width:14px;height:14px;color:var(--muted-foreground)}
.res-h{display:flex;align-items:center;justify-content:space-between;gap:12px}
.res-h h2{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.02em}
.sortsel{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:0 12px;border-radius:18px;border:0;background:color-mix(in srgb,var(--input) 50%,transparent);font-size:14px}
.sortsel .k{color:var(--muted-foreground)}
.pos{font-size:14px;color:var(--muted-foreground)}

/* ---------- vacancy card (PublicVacancyCard, unchanged) ---------- */
.vlist{display:flex;flex-direction:column;gap:16px}
.vc{background:var(--card);border-radius:18px;box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);display:flex;flex-direction:column;gap:24px;padding-top:24px;overflow-wrap:anywhere;min-width:0}
.vc-h{display:grid;grid-template-columns:48px minmax(0,1fr) auto;column-gap:16px;row-gap:2px;padding:0 24px}
.vc-logo{grid-row:1 / span 2;display:grid;place-items:center;width:48px;height:48px;border-radius:14px;border:1px solid var(--border);background:var(--background);color:var(--primary);font-weight:600;font-size:15px}
.dark .vc-logo{color:var(--primary-text)}
.vc-t{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.015em}
.vc-t a:hover{text-decoration:underline;text-underline-offset:3px}
.vc-co{grid-column:2;font-size:14px;color:var(--muted-foreground)}
.vc-act{grid-column:3;grid-row:1}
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
.vc-f{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:24px;padding:24px;border-top:1px solid var(--border);background:color-mix(in srgb,var(--muted) 40%,transparent);border-radius:0 0 18px 18px}
.vc-sal{display:flex;flex-direction:column;gap:4px;min-width:0}
.vc-sal p:first-child{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:6px}
.vc-sal .amt{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.015em;font-variant-numeric:tabular-nums}
.vc-sal .cur{font-size:14px;font-weight:500;color:var(--muted-foreground)}
.vc-sal .cad{font-size:14px;color:var(--muted-foreground)}
.vc-cta{display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.vc-cta .bar{display:flex;align-items:center;gap:4px}
.vc-cta .btn-primary{min-height:44px;padding:0 20px}
.vc-scr{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--muted-foreground)}

/* ---------- pager ---------- */
.pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-top:16px;border-top:1px solid var(--border)}
.pager .l{display:flex;align-items:center;gap:16px;font-size:14px;color:var(--muted-foreground)}
.pager .r{display:flex;align-items:center;gap:4px}
.pg{display:grid;place-items:center;min-width:36px;height:36px;padding:0 8px;border-radius:18px;border:1px solid var(--border);background:var(--background);font-size:14px;font-weight:500;font-variant-numeric:tabular-nums}
.pg.ghost{border-color:transparent;background:transparent}
.pg[aria-current="page"]{background:var(--brand-solid);color:var(--brand-solid-fg);border-color:transparent}
.pg[aria-disabled="true"]{opacity:.5}
.perpage{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:0 12px;border-radius:18px;background:color-mix(in srgb,var(--input) 50%,transparent);font-size:14px;border:0;color:var(--foreground)}

/* ---------- empty state (StateCard tone="empty") ---------- */
.state{display:flex;flex-direction:column;align-items:center;text-align:center;gap:16px;padding:56px 24px;border-radius:24px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.state .tile{display:grid;place-items:center;width:40px;height:40px;border-radius:14px;background:var(--muted);color:var(--foreground)}
.state h3{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.02em}
.state p{max-width:340px;font-size:14px;line-height:1.7;color:var(--muted-foreground)}

/* ---------- detail page top (PublicJobDetailView) ---------- */
.crumb{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--muted-foreground)}
.crumb a{display:inline-flex;align-items:center;gap:6px;min-height:40px}
.crumb a:hover{color:var(--foreground)}
.crumb [aria-current]{color:var(--foreground);font-weight:500}
.dgrid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:24px;align-items:start}
.dhero{padding:32px;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);display:flex;flex-direction:column;gap:28px}
.dhero .top{display:grid;grid-template-columns:64px minmax(0,1fr);column-gap:20px;row-gap:4px}
.dhero .vc-logo{width:64px;height:64px;border-radius:14px;font-size:18px}
.dhero h1{font-size:28px;line-height:36px;font-weight:600;letter-spacing:-.025em}
.dhero .co{grid-column:2;font-size:15px;color:var(--muted-foreground)}
.facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px 20px}
.facts dt{font-size:13px;color:var(--muted-foreground)}
.facts dd{margin-top:4px;font-size:15px;font-weight:500}
.dside{padding:24px;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);display:flex;flex-direction:column;gap:16px}
.dside .amt{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.02em}
.dside small{font-size:14px;color:var(--muted-foreground)}
.dside .btn{min-height:44px;width:100%}

/* ---------- phone content ---------- */
.ph .content{padding:12px 16px 24px;gap:12px}
.ph .hero{display:block;padding:16px;border-radius:22px}
.ph .hero h1,.ph .hero .h1{font-size:22px;line-height:28px}
.ph .hero .cnt{margin-top:2px;font-size:13px;line-height:18px;color:var(--muted-foreground)}
.ph .hero .cnt b{font-weight:600;color:var(--primary-text)}
.ph .sbar{position:sticky;top:0;z-index:30;display:flex;gap:8px;margin:0 -16px;padding:10px 16px;border-bottom:1px solid var(--border);background:color-mix(in srgb,var(--background) 92%,transparent)}
.ph .sbar .sfield{min-height:44px;padding:0 12px;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);font-size:16px}
.ph .sbar .btn{min-height:44px;border-radius:18px;padding:0 14px;font-weight:500}
.ph .sbar .btn .i{color:var(--brand-accent)}
.ph .seg{display:flex;width:100%}
.ph .seg button{flex:1;justify-content:center;padding:0 8px}
.ph .res-c{font-size:14px;color:var(--muted-foreground)}
.ph .res-c b{color:var(--foreground);font-weight:600}
.ph .vc-f{flex-direction:column;align-items:stretch;gap:20px}
.ph .vc-cta{align-items:stretch}
.ph .vc-cta .bar .btn-primary{flex:1}
.ph .vc-cond{gap:10px 16px}
.ph .state{padding:40px 20px}
.ph .state .btn{min-height:44px;width:100%;max-width:220px}
.scrim{position:absolute;inset:0;z-index:55;background:rgb(0 0 0 / .3)}

@media (prefers-reduced-motion:no-preference){
  [data-disclosure] .chev{transition:transform .2s}
}
[data-disclosure][aria-expanded="true"] .chev{transform:rotate(180deg)}
`;

export const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></symbol>
<symbol id="i-gift" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></symbol>
<symbol id="i-back" viewBox="0 0 24 24"><path d="m12 19-7-7 7-7M19 12H5"/></symbol>
<symbol id="i-bookmark" viewBox="0 0 24 24"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></symbol>
<symbol id="i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-left" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol>
<symbol id="i-right" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol>
<symbol id="i-first" viewBox="0 0 24 24"><path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/></symbol>
<symbol id="i-last" viewBox="0 0 24 24"><path d="m6 17 5-5-5-5M13 17l5-5-5-5"/></symbol>
<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></symbol>
<symbol id="i-cash" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></symbol>
<symbol id="i-brief" viewBox="0 0 24 24"><path d="M12 12h.01M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M22 13a18.15 18.15 0 0 1-20 0"/><rect x="2" y="6" width="20" height="14" rx="2"/></symbol>
<symbol id="i-case" viewBox="0 0 24 24"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></symbol>
<symbol id="i-listc" viewBox="0 0 24 24"><path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/></symbol>
<symbol id="i-zap" viewBox="0 0 24 24"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></symbol>
<symbol id="i-sort" viewBox="0 0 24 24"><path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/></symbol>
<symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></symbol>
<symbol id="i-dash" viewBox="0 0 24 24"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></symbol>
<symbol id="i-logout" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></symbol>
<symbol id="i-login" viewBox="0 0 24 24"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/></symbol>
<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></symbol>
<symbol id="i-upload" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M12 18v-6M9 15l3-3 3 3"/></symbol>
<symbol id="i-settings" viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></symbol>
<symbol id="i-ext" viewBox="0 0 24 24"><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></symbol>
</svg>`;

/* ---------- content builders ---------- */
let uid = 0;
export const nextId = (p = "u") => `${p}${++uid}`;

export function vcard(key, p) {
  const j = JOBS[key];
  const cond = [
    `<li>${ic("globe")}${j.mode}</li>`,
    j.loc ? `<li>${ic("pin")}${j.loc}</li>` : "",
    `<li>${ic("clock")}${j.sched}</li>`,
    `<li>${ic("users")}${j.applicants}</li>`,
  ].join("");
  return `<li><article class="vc" aria-labelledby="${p}-${key}">
  <div class="vc-h"><span class="vc-logo" aria-hidden="true">${j.ini}</span>
    <h3 class="vc-t" id="${p}-${key}"><a href="#">${esc(j.title)}</a></h3>
    <p class="vc-co">${esc(j.company)}</p>
    ${j.nueva ? `<span class="vc-act"><span class="badge">Nueva</span></span>` : ""}</div>
  <div class="vc-b">
    <ul class="vc-cond" aria-label="Condiciones principales">${cond}</ul>
    <p class="vc-ex">${esc(j.excerpt)}</p>
    <p class="vc-sec">${esc(j.secondary)}</p>
    <div class="vc-sk" aria-label="Habilidades"><span>Habilidades</span>${j.skills.map(s => `<span class="badge">${esc(s)}</span>`).join("")}${j.skillsMore ? `<span class="badge">+${j.skillsMore}</span>` : ""}</div>
    <p class="vc-ben" aria-label="Beneficios">${ic("gift")}<span>${j.benefits.join(" · ")}${j.benefitsMore ? ` <a href="#">y ${j.benefitsMore} beneficios más</a>` : ""}</span></p>
  </div>
  <div class="vc-f">
    <div class="vc-sal"><p><span class="amt">${j.salary}</span> <span class="cur">${j.cur}</span></p><p class="cad">${j.cadence}</p></div>
    <div class="vc-cta"><div class="bar"><button type="button" class="btn btn-ghost btn-ic" aria-label="Guardar ${esc(j.title)}" aria-pressed="false">${ic("bookmark")}</button><a class="btn btn-primary" href="#">Ver vacante${ic("arrow")}</a></div>
      <p class="vc-scr">${ic(j.scr)}${j.screening}</p></div>
  </div>
</article></li>`;
}

const modes = ["Todas", "Presencial", "Híbrido", "Remoto"];
export const seg = () => `<div class="seg" role="radiogroup" aria-label="Modalidad">${modes.map((m, i) => `<button type="button" role="radio" aria-checked="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${ic("check")}${m}</button>`).join("")}</div>`;

export function pager() {
  const a = (icn, label, dis) => `<a class="pg" href="#" aria-label="${label}"${dis ? ' aria-disabled="true"' : ""}>${ic(icn)}</a>`;
  const nums = [1, 2, 3, "…", 13].map(n => n === "…" ? `<li class="pg ghost" aria-hidden="true">…</li>` : `<li><a class="pg ghost" href="#" aria-label="Página ${n}"${n === 1 ? ' aria-current="page"' : ""}>${n}</a></li>`).join("");
  return `<nav class="pager" aria-label="Paginación de vacantes">
    <div class="l"><span class="num">Mostrando 1–10 de 128</span><button type="button" class="perpage" aria-label="Vacantes por página: 10">10 por página${ic("down")}</button></div>
    <div class="r">${a("first", "Primera página", true)}${a("left", "Página anterior", true)}<ul aria-label="Páginas" style="display:flex;gap:4px">${nums}</ul>${a("right", "Página siguiente")}${a("last", "Última página")}</div></nav>`;
}

export const emptyState = (p) => `<div class="state" role="region" aria-labelledby="${p}-empty">
  <span class="tile" aria-hidden="true">${ic("case")}</span>
  <h3 id="${p}-empty">Todavía no hay vacantes publicadas</h3>
  <p>Las oportunidades aparecerán aquí cuando las empresas las publiquen. No hay ninguna disponible por ahora; puedes volver al inicio de PeopleFlow.</p>
  <a class="btn btn-primary" href="#" title="peopleflow.tech">Ir al inicio</a>
</div>`;

/** Desktop board below any header: hero, filter row, results (list or empty). */
export function boardDesktop(p, { empty = false } = {}) {
  const count = empty ? "0" : "128";
  return `<div class="content" id="${p}-contenido">
  <section class="hero" aria-labelledby="${p}-h1">
    <div><p class="eyebrow-b">Bolsa de trabajo</p><h1 class="h1" id="${p}-h1">Encuentra tu próximo trabajo</h1><p class="sub">Busca por puesto y lugar; afina con los filtros de abajo.</p></div>
    <p class="count"><b class="num">${count}</b><span>vacantes con tu búsqueda</span></p>
    <form class="searchbar" role="search" onsubmit="return false"><label class="sr-only" for="${p}-q">Buscar vacantes</label>
      <span class="sfield">${ic("search")}<input id="${p}-q" placeholder="Puesto o palabra clave" style="all:unset;flex:1;color:var(--foreground)"></span>
      <span class="vsep" aria-hidden="true"></span>
      <button type="button" class="sfield loc" style="border:0;background:none;text-align:left" aria-haspopup="listbox">${ic("pin")}Estado o municipio${ic("down")}</button>
      <button type="submit" class="btn btn-primary">${ic("search")}Buscar</button>
    </form>
  </section>
  <div class="toolbar" role="toolbar" aria-label="Filtros">${seg()}<span class="vsep" aria-hidden="true" style="margin:0 4px"></span>
    <button type="button" class="grpbtn">${ic("pin")}Ubicación${ic("down")}</button>
    <button type="button" class="grpbtn">${ic("brief")}Condiciones${ic("down")}</button>
    <button type="button" class="grpbtn">${ic("cash")}Salario${ic("down")}</button>
    <button type="button" class="grpbtn">${ic("user")}Tu perfil${ic("down")}</button>
  </div>
  <div class="res-h"><h2>Vacantes disponibles</h2>${empty ? "" : `<button type="button" class="sortsel" aria-haspopup="listbox" aria-label="Ordenar: Recientes">${ic("sort")}<span class="k">Ordenar:</span><b>Recientes</b>${ic("down")}</button>`}</div>
  ${empty ? emptyState(p) : `<p class="pos num">Página 1 de 13 · 1–10 de 128</p><ul class="vlist" aria-label="Listado de vacantes">${LIST.map(k => vcard(k, p)).join("")}</ul>${pager()}`}
</div>`;
}

/** Phone board below any header (JobsNavigationIsland below lg). */
export function boardPhone(p, { empty = false } = {}) {
  const count = empty ? "0" : "128";
  return `<div class="content" id="${p}-contenido">
  <section class="hero" aria-labelledby="${p}-h1"><p class="eyebrow-b">Bolsa de trabajo</p><h1 class="h1" id="${p}-h1">Encuentra tu próximo trabajo</h1><p class="cnt"><b class="num">${count}</b> vacantes con tu búsqueda</p></section>
  <div class="sbar"><label class="sr-only" for="${p}-q">Buscar vacantes</label><span class="sfield">${ic("search")}<input id="${p}-q" placeholder="Puesto o palabra clave" style="all:unset;flex:1;min-width:0;color:var(--foreground)"></span><button type="button" class="btn btn-outline">${ic("sliders")}Filtros</button></div>
  ${seg()}
  ${empty ? emptyState(p) : `<p class="res-c"><b class="num">128</b> vacantes</p><ul class="vlist" aria-label="Listado de vacantes">${LIST.slice(0, 2).map(k => vcard(k, p)).join("")}</ul>`}
</div>`;
}

/** Top of /vacantes/[jobId] below any header. */
export function detailTop(p, { crumb = true } = {}) {
  return `<div class="content" style="padding-bottom:32px" id="${p}-contenido">
  ${crumb ? `<nav class="crumb" aria-label="Ruta de navegación"><a href="#">${ic("back")}Vacantes</a><span aria-hidden="true">/</span><span aria-current="page">Analista de Nómina</span></nav>` : ""}
  <div class="dgrid">
    <article class="dhero" aria-labelledby="${p}-dt">
      <div class="top"><span class="vc-logo" aria-hidden="true" style="grid-row:1 / span 2">GA</span><h1 id="${p}-dt">Analista de Nómina</h1><p class="co">Grupo Altavista · Cuauhtémoc, Ciudad de México</p></div>
      <dl class="facts"><div><dt>Modalidad</dt><dd>Híbrido</dd></div><div><dt>Jornada</dt><dd>Tiempo completo</dd></div><div><dt>Contrato</dt><dd>Indefinido</dd></div><div><dt>Seniority</dt><dd>Junior</dd></div><div><dt>Área</dt><dd>Recursos humanos</dd></div><div><dt>Publicada</dt><dd>Hace 2 días</dd></div></dl>
    </article>
    <aside class="dside" aria-label="Postulación"><div><p class="amt num">$22,000 – $26,000</p><small>MXN · Mensual · Bruto</small></div><a class="btn btn-primary" href="#">Postularme</a><button type="button" class="btn btn-outline">${ic("bookmark")}Guardar</button></aside>
  </div>
</div>`;
}

/* ---------- frames ---------- */
export const frame = ({ tag, label, note = "", dark = false, body, height = "" }) => {
  const id = nextId("f");
  return `<section class="frame" aria-labelledby="${id}">
  <h2 class="frame-label" id="${id}"><code>${tag}</code>${label}</h2>${note ? `<p class="frame-note">${note}</p>` : ""}
  <div class="frame-body ${dark ? "dark" : "lt"}"${height ? ` style="height:${height}px"` : ""}>${body}</div>
</section>`;
};
export const phone = ({ label, dark = false, body }) => {
  const id = nextId("f");
  return `<div class="phone-wrap"><h3 class="frame-label" id="${id}">${label}</h3><div class="phone ph ${dark ? "dark" : "lt"}" role="group" aria-labelledby="${id}">${body}</div></div>`;
};

export const disclosureJs = `<script>
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-disclosure]');
  if(!b)return;
  var t=document.getElementById(b.getAttribute('aria-controls'));
  if(!t)return;
  var open=b.getAttribute('aria-expanded')==='true';
  b.setAttribute('aria-expanded',String(!open));
  t.hidden=open;
  var ph=b.closest('.phone');if(ph)ph.querySelectorAll('.scrim').forEach(function(x){x.hidden=open});
});
document.addEventListener('click',function(e){
  var c=e.target.closest('[data-close]');if(!c)return;
  var s=c.closest('.phone,.frame-body');var t=s&&s.querySelector('[data-disclosure][aria-expanded="true"]');
  if(t){t.setAttribute('aria-expanded','false');var p=document.getElementById(t.getAttribute('aria-controls'));if(p)p.hidden=true;s.querySelectorAll('.scrim').forEach(function(x){x.hidden=true});t.focus();}
});
document.addEventListener('keydown',function(e){
  if(e.key!=='Escape')return;
  var b=document.activeElement&&document.activeElement.closest('.phone,.frame-body');
  if(!b)return;
  var t=b.querySelector('[data-disclosure][aria-expanded="true"]');
  if(t){t.setAttribute('aria-expanded','false');var p=document.getElementById(t.getAttribute('aria-controls'));if(p)p.hidden=true;t.focus();}
});
document.addEventListener('click',function(e){
  var r=e.target.closest('[role="radiogroup"]');var b=e.target.closest('[role="radio"]');
  if(!r||!b)return;
  r.querySelectorAll('[role="radio"]').forEach(function(x){x.setAttribute('aria-checked',String(x===b));x.tabIndex=x===b?0:-1;});
});
</script>`;

export function page({ title, intro, body, css }) {
  return `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Encabezado de la bolsa pública · PeopleFlow</title>
<!-- Generated by design/public-board-header/_src/build.mjs. Edit the generator, not this file. -->
<style>${baseCss}${css}</style>
</head>
<body>
${sprite}
<main class="board">
${intro}
${body}
</main>
${disclosureJs}
</body>
</html>
`;
}

export const intro = ({ n, title, why, tradeoff, specs }) => `<header class="intro">
  <div><p class="eyebrow">Dirección ${n} · /vacantes y /vacantes/[id] sin barra lateral para empresa y visitante</p><h1>${title}</h1><p class="why">${why}</p></div>
  <dl><dt>Lo que gana y lo que cuesta</dt><dd>${tradeoff}</dd>${specs.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
</header>`;
