// Shared parts of the vacantes-redesign artboards: tokens (design/system.md, incl. the proposed «Brand purple» ladder),
// the anonymous visitor shell, the public vacancy card (faithful to PublicVacancyCard.tsx), filter controls, pager and
// the artboard frame runtime. Every artboard is self-contained: CSS, SVG and JS inline, no external URLs or fonts.

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const ic = (id, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#${id}"/></svg>`;

/* ---------- realistic data (Mexican vacancies; labels from draft-labels.ts / candidate/model.ts) ---------- */
export const JOBS = {
  nomina: { title: "Analista de Nómina", company: "Grupo Altavista", ini: "GA", mode: "Híbrido", loc: "Cuauhtémoc, Ciudad de México", sched: "Tiempo completo", applicants: "Menos de 10 postulantes", nueva: true,
    excerpt: "Nuestra Dirección de Capital Humano busca un(a) Analista de Nómina para el corporativo en la colonia Juárez. Calcularás nóminas quincenales y semanales de más de 300 colaboradores, determinarás cuotas IMSS e INFONAVIT y prepararás la dispersión bancaria cada periodo.",
    secondary: "Indefinido · Junior · Recursos humanos", skills: ["Nómina", "IMSS", "CONTPAQi", "Excel avanzado"], skillsMore: 0,
    benefits: ["Seguro de gastos médicos", "Horario flexible", "Bono anual"], benefitsMore: 2, salary: "$22,000 – $26,000", cur: "MXN", cadence: "Mensual · Bruto", screening: "3 preguntas de filtro", scr: "i-listc" },
  ventas: { title: "Ejecutivo(a) de Ventas Institucionales", company: "Distribuidora Médica del Valle", ini: "DM", mode: "Híbrido", loc: "Miguel Hidalgo, Ciudad de México", sched: "Tiempo completo", applicants: "Más de 10 postulantes",
    excerpt: "Atenderás cuentas de hospitales públicos y privados en el Valle de México: seguimiento a licitaciones, cotizaciones y visitas con el equipo médico. Buscamos experiencia en venta consultiva de insumos médicos y manejo de CRM.",
    secondary: "Indefinido · Semi-senior · Ventas y desarrollo de negocio", skills: ["Venta consultiva", "Licitaciones", "Salesforce"], skillsMore: 0,
    benefits: ["Seguro de gastos médicos", "Equipo de cómputo", "Días libres adicionales"], benefitsMore: 1, salary: "$25,000 – $32,000", cur: "MXN", cadence: "Mensual · Bruto", screening: "Postulación rápida", scr: "i-zap" },
  frontend: { title: "Desarrollador(a) Frontend React", company: "Trust People Company", ini: "TP", mode: "Híbrido", loc: "Benito Juárez, Ciudad de México", sched: "Tiempo completo", applicants: "Más de 25 postulantes",
    excerpt: "Te sumarás al equipo de producto para construir el portal de candidatos con React y Next.js. Trabajarás con diseño en componentes accesibles, pruebas automatizadas y despliegues continuos; dos días a la semana en la oficina de la colonia Del Valle.",
    secondary: "Indefinido · Senior · Tecnología y sistemas", skills: ["React", "TypeScript", "Next.js", "Testing Library", "Accesibilidad", "Git"], skillsMore: 2,
    benefits: ["Seguro de gastos médicos", "Equipo de cómputo", "Horario flexible"], benefitsMore: 3, salary: "$48,000 – $58,000", cur: "MXN", cadence: "Mensual · Bruto", screening: "2 preguntas de filtro", scr: "i-listc" },
  quimico: { title: "Químico(a) Farmacéutico(a) Responsable Sanitario", company: "Grupo Altavista", ini: "GA", mode: "Presencial", loc: "León, Guanajuato", sched: "Tiempo completo", applicants: "Menos de 10 postulantes",
    excerpt: "Farmacias del Bajío, cadena con más de 120 sucursales en Guanajuato y Jalisco, busca un(a) Responsable Sanitario para su centro de distribución en León. Atenderás visitas de verificación y mantendrás la documentación regulatoria al día.",
    secondary: "Indefinido · Semi-senior · Salud", skills: ["COFEPRIS", "Buenas prácticas de almacenamiento", "Farmacovigilancia"], skillsMore: 0,
    benefits: ["Seguro de gastos médicos", "Días libres adicionales", "Bienestar"], benefitsMore: 1, salary: "$26,000 – $30,000", cur: "MXN", cadence: "Mensual · Bruto", screening: "2 preguntas de filtro", scr: "i-listc" },
};
export const LIST_A = ["nomina", "ventas", "frontend"]; // Híbrido · Ciudad de México
export const LIST_C = ["ventas", "frontend", "nomina"]; // + Salario desde $20,000 + Inglés → 3

export const OPT = {
  modes: ["Todas", "Presencial", "Híbrido", "Remoto"],
  sched: ["Tiempo completo", "Medio tiempo"],
  contract: ["Por proyecto", "Indefinido", "Servicios profesionales", "Temporal", "Becas"],
  area: ["Tecnología y sistemas", "Ingeniería", "Producto", "Diseño y creatividad", "Ventas y desarrollo de negocio", "Marketing y comunicación", "Administración y finanzas", "Recursos humanos", "Operaciones y producción", "Logística y transporte", "Atención a clientes", "Salud", "Educación y formación", "Legal", "Construcción y mantenimiento", "Turismo y gastronomía"],
  seniority: ["Practicante", "Junior", "Semi-senior", "Senior", "Líder", "Gerente", "Director"],
  education: ["Todos los niveles", "Secundaria", "Bachillerato o Preparatoria", "Carrera técnica", "Técnico Superior Universitario (TSU)", "Licenciatura o Ingeniería", "Especialidad", "Maestría", "Doctorado"],
  currency: ["MXN", "USD"], period: ["Por hora", "Semanal", "Quincenal", "Mensual", "Anual"], basis: ["Bruto", "Neto"],
  sort: ["Recientes", "Mayor salario", "Menor salario"],
  languages: ["Inglés", "Francés", "Portugués", "Alemán"],
};

/* ---------- tokens + recipes ---------- */
export const css = `
:root{
  --background:#F7F5FB;--foreground:#1A1626;--card:#FFFFFF;--card-foreground:#1A1626;--popover:#FFFFFF;
  --primary:oklch(0.491 0.27 292.581);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#F1EEF7;--muted:#F1EEF7;--accent:#F1EEF7;--muted-foreground:#6B6480;
  --border:#E4DFF0;--input:#E4DFF0;--destructive:oklch(0.577 0.245 27.325);--ring:oklch(0.708 0 0);
  --brand-decorative-strong:oklch(0.54 0.15 292.581);
  --sidebar:oklch(0.985 0 0);--sidebar-foreground:oklch(0.145 0 0);--sidebar-accent:oklch(0.97 0 0);--sidebar-border:oklch(0.922 0 0);
  --radius:0.625rem;--primary-text:var(--primary);
  /* Brand purple ladder (design/system.md «Brand purple», proposed T3) */
  --brand-wash:color-mix(in oklab,var(--primary) 6%,var(--card));
  --brand-selected-bg:color-mix(in oklab,var(--primary) 10%,var(--card));
  --brand-selected-fg:var(--primary-text);
  --brand-selected-edge:color-mix(in oklab,var(--primary) 40%,var(--card));
  --brand-ring:var(--primary-text);
  --brand-ring-halo:color-mix(in oklab,var(--primary) 22%,transparent);
  --brand-accent:var(--primary-text);
  --brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-glow-a:12%;--brand-glow-b:5%;
  --brand-hero:linear-gradient(180deg,color-mix(in oklab,var(--primary) 9%,var(--background)) 0%,var(--background) 100%);
  --font-sans:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --shadow-lg:0 10px 15px -3px rgb(0 0 0 / .1),0 4px 6px -4px rgb(0 0 0 / .1);
  --card-ring:color-mix(in srgb,var(--foreground) 5%,transparent);
  color-scheme:light;
}
.dark{
  --background:#0C0912;--foreground:#F6F2FF;--card:#15121F;--card-foreground:#F6F2FF;--popover:#1A1626;
  --primary:oklch(0.432 0.232 292.759);--secondary:#171226;--muted:#171226;--accent:#171226;
  --muted-foreground:#A79FBF;--border:#262233;--input:#262233;--destructive:oklch(0.704 0.191 22.216);--ring:oklch(0.556 0 0);
  --brand-decorative-strong:oklch(0.70 0.14 292.759);
  --sidebar:oklch(0.205 0 0);--sidebar-foreground:oklch(0.985 0 0);--sidebar-accent:oklch(0.269 0 0);--sidebar-border:oklch(1 0 0 / 10%);
  --primary-text:var(--brand-decorative-strong);
  --brand-wash:color-mix(in oklab,var(--primary) 11%,var(--card));
  --brand-selected-fg:var(--primary-text);--brand-ring:var(--primary-text);--brand-accent:var(--primary-text);
  --brand-solid:var(--primary);--brand-solid-fg:var(--primary-foreground);
  --brand-selected-bg:color-mix(in oklab,var(--primary) 24%,var(--card));
  --brand-selected-edge:color-mix(in oklab,var(--brand-decorative-strong) 55%,var(--card));
  --brand-ring-halo:color-mix(in oklab,var(--brand-decorative-strong) 30%,transparent);
  --brand-glow-a:22%;--brand-glow-b:9%;
  --brand-hero:linear-gradient(180deg,color-mix(in oklab,var(--primary) 18%,var(--background)) 0%,var(--background) 100%);
  --card-ring:color-mix(in srgb,var(--foreground) 10%,transparent);
  color-scheme:dark;
}
*{box-sizing:border-box}
html,body{margin:0}
body{font-family:var(--font-sans);font-size:14px;line-height:20px;color:var(--foreground);background:var(--background);-webkit-font-smoothing:antialiased}
h1,h2,h3,h4,p,ol,ul,dl,dd,figure,fieldset{margin:0}
fieldset{padding:0;border:0;min-width:0}
legend{padding:0}
ol,ul{padding:0;list-style:none}
a{color:inherit;text-decoration:none}
button,input,select,textarea{font:inherit;color:inherit}
button{cursor:pointer}
[hidden]{display:none!important}
.num{font-variant-numeric:tabular-nums}
svg.i{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
/* purple focus ring (system.md «Brand purple» → focus) */
:focus-visible,.is-focus{outline:2px solid var(--brand-ring);outline-offset:2px;box-shadow:0 0 0 6px var(--brand-ring-halo)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.muted{color:var(--muted-foreground)}

/* ---------- artboard chrome (outside the product) ---------- */
.design-bar{position:relative;z-index:60;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 24px;border-bottom:1px dashed color-mix(in srgb,var(--brand-decorative-strong) 50%,transparent);background:var(--background)}
.design-bar h1{font-size:14px;line-height:20px;font-weight:600}
.design-bar p{font-size:12px;line-height:16px;color:var(--muted-foreground);flex:1;min-width:280px}
.design-ctl{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border:1.5px dashed var(--brand-decorative-strong);border-radius:var(--radius);background:var(--card);color:var(--primary-text);font-size:12px;font-weight:600}
.design-ctl[aria-pressed="true"]{border-style:solid;background:color-mix(in srgb,var(--primary) 12%,var(--card))}
.stage{display:flex;flex-direction:column;align-items:center;gap:40px;padding:24px 16px 64px}
.fblock{display:flex;flex-direction:column;gap:8px;width:1440px}
.frame-label{font-size:12px;line-height:16px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground)}
.frame-note{font-size:13px;line-height:20px;color:var(--muted-foreground);max-width:1100px}
.frame-note b{color:var(--foreground);font-weight:600}
.frame-d{position:relative;width:1440px;flex:none;border-radius:16px;overflow:clip;background:var(--sidebar);color:var(--foreground);box-shadow:0 0 0 1px var(--border),0 8px 24px color-mix(in srgb,var(--foreground) 10%,transparent)}
.frame-d.vp{height:900px}
.frame-d.vp .app{height:900px;min-height:0;grid-template-rows:100%}
.frame-d.vp .inset{min-height:0}
.frame-d.vp .d-main{flex:1;min-height:0;overflow:auto}
.end-mark{display:flex;align-items:center;gap:10px;font-size:12px;line-height:16px;font-weight:600;color:var(--primary-text)}
.end-mark::before,.end-mark::after{content:"";flex:1;border-top:1.5px dashed color-mix(in srgb,var(--brand-decorative-strong) 60%,transparent)}
.phones{width:1440px;display:flex;justify-content:center;gap:40px;flex-wrap:wrap}
.phone-wrap{display:flex;flex-direction:column;gap:8px;width:390px}
.phone-wrap .frame-note{font-size:12px;line-height:18px;min-height:54px}
.ph{position:relative;width:390px;height:844px;flex:none;overflow:auto;overscroll-behavior:contain;border-radius:28px;background:var(--background);color:var(--foreground);box-shadow:0 0 0 1px var(--border),0 0 0 10px var(--card),0 0 0 11px var(--border),0 12px 32px color-mix(in srgb,var(--foreground) 14%,transparent)}
.ph.lock{overflow:hidden}

/* ---------- anonymous visitor shell (desktop) ---------- */
.app{position:relative;display:grid;grid-template-columns:288px minmax(0,1fr);min-height:900px;height:100%}
.side{display:flex;flex-direction:column;gap:8px;padding:8px;color:var(--sidebar-foreground);background:var(--sidebar)}
.wordmark{display:flex;align-items:center;height:56px;padding:0 16px;font-size:19px;font-weight:800;letter-spacing:-.03em}
.wordmark em{font-style:italic;font-weight:500;color:var(--primary-text);letter-spacing:-.01em;margin-left:1px}
.side a.nav{display:flex;align-items:center;gap:10px;min-height:40px;margin:0 8px;padding:0 12px;border-radius:999px;font-size:14px;background:var(--sidebar-accent);font-weight:500}
.side-cta{margin:auto 8px 8px;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:22px;background:var(--card);box-shadow:0 0 0 1px var(--border)}
.side-cta b{font-size:14px;line-height:20px;font-weight:600}
.side-cta a.u{font-size:12px;color:var(--muted-foreground);text-decoration:underline;text-underline-offset:3px;min-height:24px;display:inline-flex;align-items:center}
.inset{position:relative;min-width:0;margin:12px 12px 12px 0;background:var(--background);border-radius:22px;box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 15%,transparent),0 4px 6px -1px color-mix(in srgb,var(--foreground) 8%,transparent);display:flex;flex-direction:column;overflow:clip}
.top{display:flex;align-items:center;gap:8px;height:48px;padding:0 16px 0 24px;border-bottom:1px solid var(--border);flex:none}
.top .sep{width:1px;height:16px;background:var(--border);margin:0 8px}
.top b{font-weight:500}
.top .end{margin-left:auto}
.ghost-ic{width:40px;height:40px;border:0;border-radius:var(--radius);background:transparent;display:grid;place-items:center;color:var(--foreground)}
.ghost-ic.ring{border-radius:999px;box-shadow:inset 0 0 0 1px var(--border)}
.ghost-ic:hover{background:var(--muted)}
.d-main{min-width:0;display:flex;flex-direction:column}
.d-main>*{flex-shrink:0}

/* ---------- buttons, fields ---------- */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 16px;border-radius:18px;font-size:14px;font-weight:500;border:1px solid transparent;background:transparent;white-space:nowrap;text-align:center}
.ph .btn{min-height:44px}
.btn-primary{background:var(--brand-solid);color:var(--brand-solid-fg)}
.btn-primary:hover{background:color-mix(in srgb,var(--primary) 80%,var(--background))}
.btn-outline{background:var(--background);border-color:var(--border)}
.btn-outline:hover{background:var(--muted)}
.btn-ghost{color:var(--muted-foreground);padding:0 12px}
.btn-ghost:hover{background:var(--muted);color:var(--foreground)}
.btn-link{color:var(--brand-accent);font-weight:600;padding:0 8px}
.btn-link:hover{text-decoration:underline;text-underline-offset:3px}
.btn-lg{min-height:44px;padding:0 20px}
.btn-ic{width:40px;padding:0}
.btn[aria-disabled="true"]{opacity:.5;cursor:not-allowed}
.badge{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:8px;font-size:12px;line-height:16px;font-weight:500;white-space:nowrap;background:var(--secondary);color:var(--foreground)}
.count{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;font-size:12px;line-height:16px;font-weight:600;background:var(--brand-solid);color:var(--brand-solid-fg);font-variant-numeric:tabular-nums}
.count.soft{background:var(--brand-selected-bg);color:var(--brand-selected-fg)}
.fld{display:flex;flex-direction:column;gap:8px;min-width:0}
.fld>label,.fld>.lb{font-size:14px;line-height:20px;font-weight:500}
.fld .hint{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.ctl{display:flex;align-items:center;gap:8px;width:100%;min-height:40px;padding:0 12px;border:0;border-radius:18px;background:color-mix(in srgb,var(--input) 50%,transparent);text-align:left;font-size:14px;min-width:0}
.ph .ctl{min-height:44px;font-size:16px}
.ctl .v{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ctl .ph-t{flex:1;color:var(--muted-foreground)}
.ctl>.i:last-child{color:var(--muted-foreground)}
.ctl.on{box-shadow:inset 0 0 0 1.5px var(--brand-selected-edge);background:var(--brand-wash)}
.ctl .cbtn{display:grid;place-items:center;width:32px;height:32px;margin-right:-6px;border:0;border-radius:12px;background:transparent;color:var(--muted-foreground);flex:none}
.ph .ctl .cbtn{width:44px;height:44px;margin-right:-12px}
.ctl .tag{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 4px 0 10px;border-radius:10px;background:var(--brand-selected-bg);color:var(--brand-selected-fg);font-size:13px;font-weight:600;white-space:nowrap}
.ctl .tag .x{display:grid;place-items:center;width:24px;height:24px;border-radius:8px;border:0;background:transparent;color:inherit;padding:0}
.ctl .tag .x:hover{background:color-mix(in oklab,var(--primary) 18%,var(--card))}
.ph .ctl .cbtn{display:grid;place-items:center;width:32px;height:32px;margin-right:-6px;border:0;border-radius:12px;background:transparent;color:var(--muted-foreground);flex:none}
.ph .ctl .cbtn{width:44px;height:44px;margin-right:-12px}
.ctl .tag{height:32px}
.ph .ctl .tag .x{width:28px;height:28px}
.ctl .tag .x .i{width:12px;height:12px}
.money-in{display:flex;align-items:center;gap:6px;width:100%;min-height:40px;padding:0 12px;border-radius:18px;background:color-mix(in srgb,var(--input) 50%,transparent)}
.ph .money-in{min-height:44px}
.money-in span{color:var(--muted-foreground)}
.money-in input{flex:1;min-width:0;border:0;background:transparent;outline:none;font-variant-numeric:tabular-nums}
.money-in.on{box-shadow:inset 0 0 0 1.5px var(--brand-selected-edge);background:var(--brand-wash)}
.money-in.is-focus{outline:2px solid var(--brand-ring);outline-offset:2px}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.row3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.row3 .fld>label{font-size:12px;line-height:16px;color:var(--muted-foreground);font-weight:500}

/* ---------- brand segmented (modality, jornada): selected = solid purple + check ---------- */
.segb{display:inline-flex;gap:2px;padding:4px;border-radius:14px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border);min-height:44px;max-width:100%}
.segb button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:0 14px;border:0;border-radius:10px;background:transparent;font-size:14px;font-weight:500;color:color-mix(in srgb,var(--foreground) 78%,transparent);white-space:nowrap}
.segb button:hover{background:var(--muted);color:var(--foreground)}
.segb button .i{display:none;width:14px;height:14px;stroke-width:3}
.segb button[aria-checked="true"]{background:var(--brand-solid);color:var(--brand-solid-fg);font-weight:600;box-shadow:0 1px 2px color-mix(in srgb,var(--primary) 35%,transparent)}
.dark .segb button[aria-checked="true"]{box-shadow:inset 0 0 0 1px var(--brand-selected-edge)}
.segb button[aria-checked="true"] .i{display:block}
.segb.grid2{display:grid;grid-template-columns:1fr 1fr;width:100%}
.segb.full{display:flex;width:100%}
.segb.full button{flex:1;padding:0 8px}
.ph .segb button{min-height:44px}
.ph .segb{padding:3px}
.ph .more,.ph .btn-link,.ph .sortsel{min-height:44px}
.ph .achip{min-height:44px}
.ph .achip{padding-right:0}
.ph .achip button{width:44px;height:44px}

/* ---------- option chips (single = radio, multi = aria-pressed) ---------- */
.opts{display:flex;flex-wrap:wrap;gap:8px}
.opt{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;font-weight:500;white-space:nowrap}
.opt:hover{background:var(--muted)}
.opt .i{display:none;width:14px;height:14px;stroke-width:3}
.opt[aria-checked="true"],.opt[aria-pressed="true"],.opt[aria-selected="true"]{background:var(--brand-selected-bg);border-color:var(--brand-selected-edge);color:var(--brand-selected-fg);font-weight:600}
.opt[aria-checked="true"] .i,.opt[aria-pressed="true"] .i,.opt[aria-selected="true"] .i{display:block}
.ph .opt{min-height:44px}
/* radio list (Área profesional): row target, check on the right */
.rlist{display:flex;flex-direction:column;gap:2px}
.rrow{display:flex;align-items:center;gap:10px;min-height:40px;padding:0 10px;border-radius:12px;border:0;background:transparent;text-align:left;font-size:14px;width:100%}
.rrow:hover{background:var(--muted)}
.rrow .dot{width:18px;height:18px;border-radius:999px;box-shadow:inset 0 0 0 1.5px color-mix(in oklab,var(--foreground) 50%,var(--card));flex:none;display:grid;place-items:center}
.rrow[aria-checked="true"]{background:var(--brand-selected-bg);color:var(--brand-selected-fg);font-weight:600}
.rrow[aria-checked="true"] .dot{background:var(--brand-solid);box-shadow:none}
.rrow[aria-checked="true"] .dot::after{content:"";width:6px;height:6px;border-radius:99px;background:var(--brand-solid-fg)}
.dark .rrow[aria-checked="true"] .dot{background:var(--brand-selected-fg)}
.dark .rrow[aria-checked="true"] .dot::after{background:var(--card)}
.ph .rrow{min-height:44px}
.more{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 10px;border:0;background:transparent;color:var(--brand-accent);font-weight:600;font-size:14px;border-radius:12px}
.more:hover{text-decoration:underline;text-underline-offset:3px}

/* ---------- popover chip (toolbar) ---------- */
.pchip{display:inline-flex;align-items:stretch;min-height:40px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;font-weight:500;white-space:nowrap}
.pchip>button{display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;padding:0 10px;border-radius:13px;min-height:38px}
.pchip>button:hover{background:var(--muted)}
.pchip .lead{color:var(--brand-accent)}
.pchip .chev{color:var(--muted-foreground);width:14px;height:14px}
.pchip .k{color:var(--muted-foreground);font-weight:500}
.pchip.on{background:var(--brand-selected-bg);border-color:var(--brand-selected-edge);color:var(--brand-selected-fg);font-weight:600}
.pchip.on>button:hover{background:color-mix(in oklab,var(--primary) 16%,var(--card))}
.pchip.on .k{color:inherit;font-weight:500;opacity:.85}
.pchip.on .chev{color:inherit}
.pchip .x{width:40px;padding:0;justify-content:center;border-left:1px solid var(--brand-selected-edge);border-radius:0 13px 13px 0}
.pchip .x .i{width:14px;height:14px}
.pchip.open{box-shadow:0 0 0 4px var(--brand-ring-halo)}
.pchip.open .chev{transform:rotate(180deg)}
.allf{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:0 9px 0 12px;border-radius:14px;border:1.5px solid var(--brand-selected-edge);background:var(--brand-wash);color:var(--brand-selected-fg);font-size:14px;font-weight:600;white-space:nowrap}
.allf:hover{background:var(--brand-selected-bg)}
.vsep{width:1px;align-self:stretch;margin:6px 4px;background:var(--border)}

/* ---------- popover / panel / drawer / sheet surfaces ---------- */
.pop{position:absolute;z-index:30;top:calc(100% + 8px);left:0;width:min(360px,calc(100vw - 2rem));display:flex;flex-direction:column;gap:16px;padding:16px;border-radius:22px;background:var(--popover);box-shadow:var(--shadow-lg),0 0 0 1px var(--card-ring);white-space:normal;font-weight:400;color:var(--foreground);text-align:left}
.pop-h{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.pop-h b{font-size:16px;line-height:24px;font-weight:500}
.pop-h p{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.pop-f{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:12px;border-top:1px solid var(--border)}
.live{display:inline-flex;align-items:center;gap:8px;font-size:12px;line-height:16px;color:var(--muted-foreground)}
.live::before{content:"";width:6px;height:6px;border-radius:99px;background:var(--brand-accent);flex:none}
.anchor{position:relative;display:inline-flex}
.pop.end{left:auto;right:0}
.scrim{position:absolute;inset:0;z-index:40;background:rgb(0 0 0 / .3);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.drawer{position:absolute;z-index:41;top:16px;right:16px;bottom:16px;width:440px;display:flex;flex-direction:column;border-radius:18px;background:var(--popover);box-shadow:var(--shadow-lg),0 0 0 1px color-mix(in srgb,var(--border) 60%,transparent)}
.dr-h{display:flex;align-items:flex-start;gap:12px;padding:20px 20px 16px 24px;border-bottom:1px solid var(--border)}
.dr-h .t{flex:1;display:grid;gap:4px}
.dr-h b{font-size:16px;line-height:24px;font-weight:500}
.dr-h p{font-size:14px;line-height:20px;color:var(--muted-foreground)}
.dr-b{flex:1;min-height:0;overflow:auto;padding:8px 16px}
.dr-f{display:flex;gap:8px;align-items:center;padding:12px 16px;border-top:1px solid var(--border)}
.dr-f .btn-primary{flex:1}
.close{display:grid;place-items:center;width:40px;height:40px;border:0;border-radius:14px;background:var(--secondary);color:var(--foreground);flex:none}

/* collapsible filter section */
details.fs{border-bottom:1px solid var(--border)}
details.fs:last-child{border-bottom:0}
details.fs>summary{list-style:none;display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 8px;border-radius:14px;cursor:pointer}
details.fs>summary::-webkit-details-marker{display:none}
details.fs>summary:hover{background:var(--muted)}
details.fs>summary .tile{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:var(--brand-selected-bg);color:var(--brand-accent);flex:none}
details.fs>summary .st{flex:1;display:grid;min-width:0}
details.fs>summary .st b{font-size:15px;line-height:22px;font-weight:600}
details.fs>summary .st small{font-size:12px;line-height:16px;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
details.fs>summary .st small.v{color:var(--brand-selected-fg);font-weight:500}
details.fs>summary>.i:last-child{color:var(--muted-foreground);transition:transform .15s}
details.fs[open]>summary>.i:last-child{transform:rotate(180deg)}
details.fs .fs-b{display:flex;flex-direction:column;gap:16px;padding:4px 8px 20px}
@media (prefers-reduced-motion:reduce){details.fs>summary>.i:last-child{transition:none}}

/* ---------- results header, applied chips, sort, pager ---------- */
.res-h{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 16px}
.res-c{font-size:14px;color:var(--muted-foreground)}
.res-c b{color:var(--foreground);font-weight:600;font-variant-numeric:tabular-nums}
.sortsel{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 12px;border-radius:14px;border:1px solid var(--border);background:var(--card);font-size:14px;white-space:nowrap}
.sortsel .k{color:var(--muted-foreground)}
.sortsel b{font-weight:600}
.sortsel .lead{color:var(--brand-accent)}
.applied{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.achip{display:inline-flex;align-items:center;gap:2px;min-height:40px;padding:0 0 0 12px;border-radius:14px;background:var(--brand-selected-bg);color:var(--brand-selected-fg);font-size:14px;font-weight:600;max-width:100%}
.achip .k{font-weight:500;opacity:.85;margin-right:4px}
.achip button{display:grid;place-items:center;width:40px;height:40px;border:0;border-radius:14px;background:transparent;color:inherit}
.achip button:hover{background:color-mix(in oklab,var(--primary) 16%,var(--card))}
.achip button .i{width:14px;height:14px}
.ph .achip{white-space:nowrap}
.pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-top:16px;border-top:1px solid var(--border)}
.pager .l{display:flex;align-items:center;gap:16px}
.pager .r{display:flex;align-items:center;gap:4px}
.pg{display:grid;place-items:center;min-width:36px;height:36px;padding:0 8px;border-radius:18px;border:1px solid var(--border);background:var(--background);font-size:14px;font-weight:500;font-variant-numeric:tabular-nums}
.pg.ghost{border-color:transparent;background:transparent}
.pg[aria-current="page"]{background:var(--brand-solid);color:var(--brand-solid-fg);border-color:transparent}
.pg[aria-disabled="true"]{opacity:.5}
.perpage{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:0 12px;border-radius:18px;background:color-mix(in srgb,var(--input) 50%,transparent);font-size:14px;border:0}
.ph .pager{flex-direction:column;align-items:stretch}
.ph .pager .l{justify-content:space-between}
.ph .pager .r{justify-content:space-between}
.ph .pg{min-width:44px;height:44px}
.ph .perpage{min-height:44px}

/* ---------- public vacancy card (PublicVacancyCard.tsx, unchanged) ---------- */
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
.vc-cond li.ap{gap:6px}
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
.vc-scr{display:flex;align-items:center;justify-content:center;gap:6px;font-size:14px;color:var(--muted-foreground)}
.ph .vc{padding-top:24px}
.ph .vc-f{flex-direction:column;align-items:stretch;gap:20px}
.ph .vc-cta{align-items:stretch}
.ph .vc-cta .bar .btn-primary{flex:1}
.ph .vc-cond{gap:10px 16px}
`;

/* ---------- icon sprite (lucide paths) ---------- */
export const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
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
<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></symbol>
<symbol id="i-panel" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></symbol>
<symbol id="i-cash" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></symbol>
<symbol id="i-brief" viewBox="0 0 24 24"><path d="M12 12h.01M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M22 13a18.15 18.15 0 0 1-20 0"/><rect x="2" y="6" width="20" height="14" rx="2"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></symbol>
<symbol id="i-file" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8"/></symbol>
<symbol id="i-layers" viewBox="0 0 24 24"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83ZM22 17.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65M22 12.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></symbol>
<symbol id="i-listc" viewBox="0 0 24 24"><path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/></symbol>
<symbol id="i-zap" viewBox="0 0 24 24"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></symbol>
<symbol id="i-sort" viewBox="0 0 24 24"><path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/></symbol>
<symbol id="i-lang" viewBox="0 0 24 24"><path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/></symbol>
<symbol id="i-grad" viewBox="0 0 24 24"><path d="M21.42 10.92a1 1 0 0 0-.02-1.84L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.83l8.57 3.91a2 2 0 0 0 1.66 0zM22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5"/></symbol>
<symbol id="i-trend" viewBox="0 0 24 24"><path d="M22 7 13.5 15.5 8.5 10.5 2 17M16 7h6v6"/></symbol>
<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></symbol>
<symbol id="i-grip" viewBox="0 0 24 24"><path d="M8 12h8"/></symbol>
</svg>`;

/* ---------- vacancy card (faithful to PublicVacancyCard + PublicVacancyHeader + PublicSalary) ---------- */
export function vcard(key, { p = "d", headingLevel = 3 } = {}) {
  const j = JOBS[key];
  const h = `h${headingLevel}`;
  const cond = [
    `<li>${ic("i-globe")}${j.mode}</li>`,
    j.scope ? `<li>${ic("i-globe")}${j.scope}</li>` : "",
    j.loc ? `<li>${ic("i-pin")}${j.loc}</li>` : "",
    `<li>${ic("i-clock")}${j.sched}</li>`,
    `<li class="ap">${ic("i-users")}${j.applicants}</li>`,
  ].join("");
  return `<li class="vc-li"><article class="vc" aria-labelledby="${p}-${key}-t">
  <div class="vc-h"><span class="vc-logo" aria-hidden="true">${j.ini}</span>
    <${h} class="vc-t" id="${p}-${key}-t"><a href="#">${esc(j.title)}</a></${h}>
    <p class="vc-co">${esc(j.company)}</p>
    ${j.nueva ? `<span class="vc-act"><span class="badge">Nueva</span></span>` : ""}</div>
  <div class="vc-b">
    <ul class="vc-cond" aria-label="Condiciones principales">${cond}</ul>
    <p class="vc-ex">${esc(j.excerpt)}</p>
    <p class="vc-sec">${esc(j.secondary)}</p>
    <div class="vc-sk" aria-label="Habilidades"><span>Habilidades</span>${j.skills.map(s => `<span class="badge">${esc(s)}</span>`).join("")}${j.skillsMore ? `<span class="badge">+${j.skillsMore}</span>` : ""}</div>
    <p class="vc-ben" aria-label="Beneficios">${ic("i-gift")}<span>${j.benefits.join(" · ")}${j.benefitsMore ? ` <a href="#">y ${j.benefitsMore} beneficios más</a>` : ""}</span></p>
  </div>
  <div class="vc-f">
    <div class="vc-sal"><p><span class="amt">${j.salary}</span> <span class="cur">${j.cur}</span></p><p class="cad">${j.cadence}</p></div>
    <div class="vc-cta"><div class="bar"><a class="btn btn-primary" href="#">Ver vacante${ic("i-arrow")}</a><button type="button" class="btn btn-ghost btn-ic" aria-label="Guardar ${esc(j.title)}" aria-pressed="false">${ic("i-bookmark")}</button></div>
      <p class="vc-scr">${ic(j.scr)}${j.screening}</p></div>
  </div>
</article></li>`;
}
export const vlist = (keys, opts = {}) => `<ul class="vlist" aria-label="Listado de vacantes">${keys.map(k => vcard(k, opts)).join("")}</ul>`;

/* ---------- small components ---------- */
export const segModes = (p, sel = "Híbrido", cls = "") => `<div class="segb ${cls}" role="radiogroup" aria-label="Modalidad" data-seg>${OPT.modes.map(m => `<button type="button" role="radio" aria-checked="${m === sel}" tabindex="${m === sel ? 0 : -1}">${ic("i-check")}${m}</button>`).join("")}</div>`;
export const seg = (label, items, sel, cls = "") => `<div class="segb ${cls}" role="radiogroup" aria-label="${esc(label)}" data-seg>${items.map(m => `<button type="button" role="radio" aria-checked="${m === sel}" tabindex="${m === sel ? 0 : -1}">${ic("i-check")}${m}</button>`).join("")}</div>`;
export const radioChips = (label, items, sel) => `<div class="opts" role="radiogroup" aria-label="${esc(label)}" data-seg>${items.map(o => `<button type="button" class="opt" role="radio" aria-checked="${o === sel}" tabindex="${o === sel ? 0 : -1}">${ic("i-check")}${o}</button>`).join("")}</div>`;
export const toggleChips = (label, items, on = []) => `<div class="opts" role="group" aria-label="${esc(label)}" data-tog>${items.map(o => `<button type="button" class="opt" aria-pressed="${on.includes(o)}">${ic("i-check")}${o}</button>`).join("")}</div>`;
export const radioList = (label, items, sel, show = items.length) => `<div class="rlist" role="radiogroup" aria-label="${esc(label)}" data-seg>${items.slice(0, show).map(o => `<button type="button" class="rrow" role="radio" aria-checked="${o === sel}" tabindex="${o === sel ? 0 : -1}"><span class="dot" aria-hidden="true"></span>${o}</button>`).join("")}</div>${show < items.length ? `<button type="button" class="more" aria-expanded="false">Ver ${items.length - show} áreas más${ic("i-down")}</button>` : ""}`;

export const selectField = (p, id, label, value, { on = false, hint = "", placeholder = false } = {}) => `<div class="fld"><span class="lb" id="${p}-${id}-l">${esc(label)}</span>
  <button type="button" class="ctl${on ? " on" : ""}" aria-haspopup="listbox" aria-labelledby="${p}-${id}-l ${p}-${id}-v"><span class="v${placeholder ? " ph-t" : ""}" id="${p}-${id}-v">${esc(value)}</span>${ic("i-down")}</button>
  ${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
export const comboTags = (p, id, label, tags = [], placeholder = "Todas las opciones", { hint = "", disabled = false } = {}) => `<div class="fld"><span class="lb" id="${p}-${id}-l">${esc(label)}</span>
  <div class="ctl${tags.length ? " on" : ""}" role="group" aria-labelledby="${p}-${id}-l"${disabled ? ' aria-disabled="true" style="opacity:.5"' : ""}>${tags.length ? tags.map(t => `<span class="tag">${esc(t)}<button type="button" class="x" aria-label="Quitar ${esc(t)}">${ic("i-x")}</button></span>`).join("") + `<span class="v"></span>` : `<span class="v ph-t">${placeholder}</span>`}<button type="button" class="cbtn" aria-label="Abrir opciones de ${esc(label)}" aria-haspopup="listbox"${disabled ? " disabled" : ""}>${ic("i-down")}</button></div>
  ${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
export const moneyField = (p, id, label, value = "", { focus = false } = {}) => `<div class="fld"><label for="${p}-${id}">${esc(label)}</label>
  <div class="money-in${value ? " on" : ""}${focus ? " is-focus" : ""}"><span aria-hidden="true">$</span><input id="${p}-${id}" inputmode="numeric" value="${value}" placeholder="Sin límite" autocomplete="off"></div></div>`;
export const numField = (p, id, label, value = "", hint = "") => `<div class="fld"><label for="${p}-${id}">${esc(label)}</label>
  <div class="money-in${value ? " on" : ""}"><input id="${p}-${id}" inputmode="decimal" value="${value}" placeholder="Ej. 3" autocomplete="off"><span aria-hidden="true">años</span></div>${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;

/** Salary group: amounts + the three unit selects (JobsSalaryFilter labels). */
export const salaryFields = (p, { from = "", to = "", focus = false, compact = false } = {}) => `<div class="row2">${moneyField(p, "smin", "Salario desde", from, { focus })}${moneyField(p, "smax", "Salario hasta", to)}</div>
  <div class="${compact ? "row3" : "row3"}">${selectField(p, "cur", "Moneda", "MXN")}${selectField(p, "per", "Periodo de pago", "Mensual")}${selectField(p, "bas", "Base salarial", "Bruto")}</div>`;

export const sortSel = (p, value = "Recientes") => `<button type="button" class="sortsel" aria-haspopup="listbox" aria-label="Ordenar: ${value}">${ic("i-sort", "lead")}<span class="k">Ordenar:</span><b>${value}</b>${ic("i-down")}</button>`;
export const achip = (k, v) => `<span class="achip"><span class="k">${esc(k)}:</span>${esc(v)}<button type="button" aria-label="Quitar filtro ${esc(k)}: ${esc(v)}" title="Quitar">${ic("i-x")}</button></span>`;
export const achipV = v => `<span class="achip">${esc(v)}<button type="button" aria-label="Quitar filtro ${esc(v)}" title="Quitar">${ic("i-x")}</button></span>`;

export function pager({ from = 1, to = 3, total = 3, page = 1, pages = 1, m = false } = {}) {
  const arrow = (icn, label, disabled) => `<a class="pg" href="#" aria-label="${label}"${disabled ? ' aria-disabled="true"' : ""}>${ic(icn)}</a>`;
  const nums = [];
  for (let i = 1; i <= Math.min(pages, 5); i++) nums.push(`<li><a class="pg ghost" href="#" aria-label="Página ${i}"${i === page ? ' aria-current="page"' : ""}>${i}</a></li>`);
  return `<nav class="pager" aria-label="Paginación de vacantes">
    <div class="l"><span class="res-c num">Mostrando ${from}–${to} de ${total} vacantes</span><button type="button" class="perpage" aria-label="Vacantes por página: 10">10 por página${ic("i-down")}</button></div>
    <div class="r"><span style="display:flex;gap:4px">${arrow("i-first", "Primera página", page === 1)}${arrow("i-left", "Página anterior", page === 1)}</span>
      ${m ? `<span class="num" style="font-weight:500">Página ${page} de ${pages}</span>` : `<ul aria-label="Páginas" style="display:flex;gap:4px">${nums.join("")}</ul>`}
      <span style="display:flex;gap:4px">${arrow("i-right", "Página siguiente", page === pages)}${arrow("i-last", "Última página", page === pages)}</span></div></nav>`;
}

/* ---------- shells ---------- */
export function desktopShell(main, { overlay = "" } = {}) {
  return `<div class="app">
  <aside class="side" aria-label="Barra lateral">
    <a class="wordmark" href="#" aria-label="PeopleFlow, inicio"><span aria-hidden="true">people</span><em aria-hidden="true">flow</em></a>
    <nav aria-label="Principal"><a class="nav" href="#" aria-current="page">${ic("i-search")}Vacantes</a></nav>
    <div class="side-cta"><b>Guarda tu búsqueda y sigue tus postulaciones</b><a class="btn btn-primary" href="#">Crear cuenta</a><a class="btn btn-outline" href="#">Iniciar sesión</a><a class="u" href="#">¿Eres empresa? Publica vacantes</a></div>
  </aside>
  <div class="inset">
    <header class="top"><button class="ghost-ic" type="button" aria-label="Contraer barra lateral">${ic("i-panel")}</button><span class="sep" aria-hidden="true"></span><b>Vacantes</b>
      <div class="end"><button class="ghost-ic ring" type="button" aria-label="Cambiar tema">${ic("i-moon")}</button></div></header>
    <main class="d-main">${main}</main>
  </div>${overlay}</div>`;
}
export const phoneTop = () => `<header class="ph-top" style="display:flex;align-items:center;gap:4px;height:56px;padding:0 8px 0 4px;border-bottom:1px solid var(--border);background:var(--background)">
  <button class="ghost-ic" style="width:44px;height:44px" type="button" aria-label="Abrir menú">${ic("i-panel")}</button><span style="width:1px;height:16px;background:var(--border);margin:0 6px" aria-hidden="true"></span><b style="flex:1;font-weight:500;font-size:16px">Vacantes</b>
  <a class="btn btn-outline" href="#" style="min-height:44px">Ingresar</a><button class="ghost-ic ring" style="width:44px;height:44px" type="button" aria-label="Cambiar tema">${ic("i-moon")}</button></header>`;

/* ---------- artboard frames + runtime ---------- */
export const frameD = ({ label, note, dark = false, vp = true, body, end = "" }) => `<section class="fblock" aria-label="${esc(label)}">
  <h2 class="frame-label">${esc(label)}</h2><p class="frame-note">${note}</p>
  <div class="frame-d${vp ? " vp" : ""}${dark ? " dark" : ""}" data-frame>${body}</div>${end ? `<p class="end-mark">${end}</p>` : ""}</section>`;
export const frameM = ({ label, note, dark = false, lock = false, body, scrollTo = "" }) => `<div class="phone-wrap"><h2 class="frame-label">${esc(label)}</h2><p class="frame-note">${note}</p>
  <section class="ph${lock ? " lock" : ""}${dark ? " dark" : ""}" aria-label="${esc(label)}" tabindex="0" data-frame${scrollTo ? ` data-scroll="${scrollTo}"` : ""}>${body}</section></div>`;

const runtime = `
(function(){
  var t=document.querySelector('[data-theme-btn]');
  t.addEventListener('click',function(){var on=document.documentElement.classList.toggle('dark');t.setAttribute('aria-pressed',on)});
  document.querySelectorAll('[data-seg]').forEach(function(g){g.addEventListener('click',function(e){var b=e.target.closest('[role=radio]');if(!b)return;g.querySelectorAll('[role=radio]').forEach(function(x){x.setAttribute('aria-checked',x===b);x.tabIndex=x===b?0:-1})})});
  document.querySelectorAll('[data-tog]').forEach(function(g){g.addEventListener('click',function(e){var b=e.target.closest('[aria-pressed]');if(b)b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true')})});
  document.querySelectorAll('[data-scroll]').forEach(function(el){var v=el.getAttribute('data-scroll');el.scrollTop=v==='end'?el.scrollHeight:Number(v)});
  document.querySelectorAll('[data-inner-scroll]').forEach(function(el){el.scrollTop=Number(el.getAttribute('data-inner-scroll'))});
  document.querySelectorAll('a[href="#"]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault()})});
})();`;

export function page({ title, file, intro, body, extraCss = "" }) {
  return `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Catálogo de vacantes · PeopleFlow</title>
<!-- Generated by design/vacantes-redesign/_src/build.mjs (${file}). Edit the generator, not this file. -->
<style>${css}${extraCss}</style>
</head>
<body>
${sprite}
<header class="design-bar" aria-label="Controles del artboard"><h1>${esc(title)}</h1><p>${intro}</p>
  <button type="button" class="design-ctl" data-theme-btn aria-pressed="false">Oscuro (todos los marcos)</button></header>
<main class="stage">
${body}
</main>
<script>${runtime}</script>
</body>
</html>`;
}

/* ---------- filter groups (real fields and labels; JobsGeoFilters / FilterFields / JobsSalaryFilter / JobsProfileFilters) ---------- */
export const S_A = { mode: "Híbrido", states: ["Ciudad de México"], from: "", lang: [], count: 37 };
export const S_C = { mode: "Híbrido", states: ["Ciudad de México"], from: "20,000", lang: ["Inglés"], count: 3 };

const sum = (icon, title, small, isValue, count = 0) => `<summary>${`<span class="tile" aria-hidden="true">${ic(icon)}</span>`}<span class="st"><b>${title}</b><small class="${isValue ? "v" : ""}">${small}</small></span>${count ? `<span class="count soft" aria-label="${count} activo${count > 1 ? "s" : ""}">${count}</span>` : ""}${ic("i-down")}</summary>`;

export const secModalidad = (p, S, { open = true } = {}) => `<details class="fs"${open ? " open" : ""}>${sum("i-globe", "Modalidad", S.mode === "Todas" ? "Presencial, híbrido o remoto" : S.mode, S.mode !== "Todas")}<div class="fs-b">${segModes(p, S.mode, "grid2")}</div></details>`;
export const secUbicacion = (p, S, { open = false } = {}) => `<details class="fs"${open ? " open" : ""}>${sum("i-pin", "Ubicación", S.states.length ? S.states.join(", ") : "Estado, municipio y país desde el que postulas", S.states.length > 0, S.states.length)}<div class="fs-b">
  ${comboTags(p, "state", "Estado", S.states)}
  ${comboTags(p, "mun", "Municipio", [], "Todas las opciones", { hint: S.states.length ? "Puedes elegir municipios de los estados seleccionados." : "Elige uno o más estados primero.", disabled: !S.states.length })}
  ${selectField(p, "country", "Postulo desde", "Cualquier país", { placeholder: true, hint: "Muestra vacantes presenciales, híbridas y remotas que aceptan postulantes de este país." })}</div></details>`;
export const secCondiciones = (p, S, { open = false, show = 6 } = {}) => `<details class="fs"${open ? " open" : ""}>${sum("i-brief", "Condiciones", "Jornada, tipo de contrato y área profesional", false)}<div class="fs-b">
  <div class="fld"><span class="lb">Jornada</span>${radioChips("Jornada", ["Todas", ...OPT.sched], "Todas")}</div>
  <div class="fld"><span class="lb">Tipo de contrato</span>${radioChips("Tipo de contrato", ["Todos", ...OPT.contract], "Todos")}</div>
  <div class="fld"><span class="lb">Área profesional</span>${radioList("Área profesional", ["Todas las áreas", ...OPT.area], "Todas las áreas", show)}</div></div></details>`;
export const secSalario = (p, S, { open = false, focus = false } = {}) => `<details class="fs"${open ? " open" : ""}>${sum("i-cash", "Salario", S.from ? `Desde $${S.from} MXN · mensual · bruto` : "Desde, hasta, moneda, periodo y base", !!S.from, S.from ? 1 : 0)}<div class="fs-b">
  <p class="hint" style="font-size:12px;line-height:16px;color:var(--muted-foreground)">Puedes indicar uno o ambos montos. Los límites están incluidos.</p>
  ${salaryFields(p, { from: S.from, focus })}
  ${focus ? `<p class="live">Se aplica con Enter o al salir del campo</p>` : ""}</div></details>`;
export const secPerfil = (p, S, { open = false } = {}) => `<details class="fs"${open ? " open" : ""}>${sum("i-user", "Tu perfil", S.lang.length ? S.lang.join(", ") : "Idiomas, seniority, experiencia y estudios", S.lang.length > 0, S.lang.length)}<div class="fs-b">
  <div class="fld"><span class="lb">Idiomas</span>${toggleChips("Idiomas", OPT.languages, S.lang)}<button type="button" class="more" style="align-self:flex-start">Ver todos los idiomas${ic("i-down")}</button><p class="hint">Vacantes que piden alguno de estos idiomas.</p></div>
  <div class="fld"><span class="lb">Seniority</span>${toggleChips("Seniority", OPT.seniority, [])}</div>
  ${numField(p, "yrs", "Tus años de experiencia", "", "Vacantes cuyo mínimo de experiencia cumples o que no piden un mínimo.")}
  ${selectField(p, "edu", "Tu nivel de estudios", "Todos los niveles", { hint: "Vacantes cuyo mínimo de estudios cumples o que no piden un mínimo." })}</div></details>`;

/* ---------- phone page (shared by the three directions; hero style and sheet differ) ---------- */
export const mcss = `
.m-hero{padding:16px 16px 12px;background:radial-gradient(70% 120% at 100% 0%,color-mix(in oklab,var(--primary-text) var(--brand-glow-a),transparent),transparent 70%),var(--brand-hero)}
.m-hero .eyebrow{margin-bottom:4px}
.m-hero h1{font-size:22px;line-height:28px;font-weight:600;letter-spacing:-.02em}
.eyebrow{display:flex;align-items:center;gap:8px;font-size:12px;line-height:16px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--brand-accent)}
.eyebrow::before{content:"";width:6px;height:6px;border-radius:99px;background:var(--brand-accent)}
.m-bar{position:sticky;top:0;z-index:10;display:flex;gap:8px;align-items:center;padding:10px 16px;background:color-mix(in srgb,var(--background) 92%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-bottom:1px solid var(--border)}
.m-search{flex:1;min-width:0;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 14px;border:0;border-radius:18px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);text-align:left}
.m-search .i{color:var(--brand-accent)}
.m-search span{display:grid;min-width:0}
.m-search b{font-size:14px;line-height:18px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-search small{font-size:12px;line-height:16px;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-filt{display:inline-flex;align-items:center;gap:6px;min-height:48px;padding:0 12px;border-radius:18px;border:1.5px solid var(--brand-selected-edge);background:var(--brand-wash);color:var(--brand-selected-fg);font-weight:600;white-space:nowrap}
.m-sec{padding:12px 16px 0;display:flex;flex-direction:column;gap:12px}
.m-chips{display:flex;gap:8px;overflow-x:auto;padding:0 16px 2px;margin:0 -16px;scrollbar-width:none}
.m-chips>*{flex:none}
.m-list{padding:12px 16px 24px;display:flex;flex-direction:column;gap:16px}
.msheet{position:absolute;z-index:41;left:0;right:0;bottom:0;top:56px;display:flex;flex-direction:column;border-radius:24px 24px 0 0;background:var(--popover);box-shadow:var(--shadow-lg),0 0 0 1px color-mix(in srgb,var(--border) 60%,transparent)}
.msheet .grab{width:40px;height:4px;border-radius:99px;background:var(--border);margin:8px auto 0;flex:none}
.ms-h{display:flex;align-items:center;gap:12px;padding:8px 12px 12px 20px;border-bottom:1px solid var(--border)}
.ms-h .t{flex:1;display:grid}
.ms-h b{font-size:17px;line-height:24px;font-weight:600}
.ms-h small{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.ms-h .close{width:44px;height:44px}
.ms-b{flex:1;min-height:0;overflow:auto;padding:4px 12px}
.ms-f{display:flex;gap:8px;padding:12px 16px 16px;border-top:1px solid var(--border);background:var(--popover)}
.ms-f .btn-primary{flex:1}
.ph details.fs>summary{min-height:56px}
`;

export function phonePage({ p, S, hero = "", sheet = "", list = LIST_A, pages = 4 }) {
  const chips = [...S.states.map(s => achipV(s)), S.from ? achip("Salario", `desde $${S.from}`) : "", ...S.lang.map(l => achipV(l))].filter(Boolean).join("");
  const n = S.states.length + (S.from ? 1 : 0) + S.lang.length + (S.mode !== "Todas" ? 1 : 0);
  return `${phoneTop()}
  ${hero || `<section class="m-hero" aria-labelledby="${p}-h1"><p class="eyebrow">Bolsa de trabajo</p><h1 id="${p}-h1">Encuentra tu próximo trabajo</h1></section>`}
  <div class="m-bar"><button type="button" class="m-search" aria-label="Buscar: puesto o palabra clave en ${S.states[0] || "todo México"}">${ic("i-search")}<span><b>Puesto o palabra clave</b><small>${S.states[0] || "Todo México"}</small></span></button>
    <button type="button" class="m-filt" aria-haspopup="dialog" aria-label="Filtros (${n})">${ic("i-sliders")}Filtros<span class="count">${n}</span></button></div>
  <div class="m-sec">${segModes(p, S.mode, "full")}
    ${chips ? `<div class="m-chips" role="group" aria-label="Filtros activos">${chips}<button type="button" class="btn btn-link">Limpiar todo</button></div>` : ""}
    <div class="res-h"><p class="res-c" role="status"><b>${S.count}</b> vacantes</p>${sortSel(p)}</div></div>
  <div class="m-list">${vlist(list.slice(0, S.count === 3 ? 3 : list.length), { p, headingLevel: 2 })}${pager({ from: 1, to: S.count < 10 ? S.count : 10, total: S.count, page: 1, pages: S.count === 3 ? 1 : pages, m: true })}</div>
  ${sheet}`;
}
export const phoneSheet = ({ p, title = "Filtros", sub = "", body, cta }) => `<div class="scrim" aria-hidden="true"></div><div class="msheet" role="dialog" aria-modal="true" aria-labelledby="${p}-sh-t">
  <div class="grab" aria-hidden="true"></div>
  <div class="ms-h"><div class="t"><b id="${p}-sh-t">${title}</b>${sub ? `<small>${sub}</small>` : ""}</div><button type="button" class="close" aria-label="Cerrar filtros">${ic("i-x")}</button></div>
  <div class="ms-b">${body}</div>
  <div class="ms-f"><button type="button" class="btn btn-ghost">Limpiar</button><button type="button" class="btn btn-primary">${cta}</button></div></div>`;
