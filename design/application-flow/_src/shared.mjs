// Shared parts of the application-flow artboards: tokens (design/system.md), candidate shell,
// component recipes (ChoiceList, FileField, Badge, Button, Card, StateCard) and the artboard runtime.
// Every artboard is self-contained: CSS, SVG and JS inline, no external URLs or fonts.

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const ic = (id, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#${id}"/></svg>`;

/* ---------- realistic data (S3 brief + real code limits) ---------- */
export const D = {
  person: { name: "Valeria Mendoza", initials: "VM", email: "valeria.mendoza@correo.mx", phone: "+52 55 4821 3367", location: "Ciudad de México, México", country: "México" },
  job: { title: "Software Developer", company: "Trust People Company", initials: "TP", salary: "$50,000 MXN", period: "quincenal neto", mode: "Remoto · México", type: "Tiempo completo", published: "Publicada hace 3 días" },
  cvs: [
    { id: "cv1", name: "CV Software Developer 2026", ext: "PDF", size: "212 KB", date: "20 nov 2026", used: false, rec: true },
    { id: "cv2", name: "CV Desarrollo", ext: "PDF", size: "340 KB", date: "10 mar 2026", used: true },
    { id: "cv3", name: "CV en inglés", ext: "DOCX", size: "96 KB", date: "2 sep 2026", used: false },
  ],
  limits: "PDF o Word (.docx), hasta 5 MB. 3 de 10 CVs en tu biblioteca. Cada postulación conserva su copia.",
  limitsEmpty: "PDF o Word (.docx), hasta 5 MB. 0 de 10 CVs en tu biblioteca. Cada postulación conserva su copia.",
  q: [
    { id: "q1", type: "single_choice", prompt: "¿Cuántos años de experiencia tienes desarrollando software?", options: ["Menos de 1 año", "De 1 a 3 años", "De 3 a 5 años", "Más de 5 años"] },
    { id: "q2", type: "single_choice", prompt: "¿Puedes empezar en las próximas dos semanas?", options: ["Sí, puedo empezar en dos semanas o antes", "No, necesitaría más tiempo"] },
    { id: "q3", type: "open", prompt: "Cuéntanos sobre un proyecto que te enorgullezca y cuál fue tu papel.", max: 2000 },
  ],
  answer3: "Lideré la migración del sistema de nómina de una cadena de farmacias a una arquitectura de servicios en Node.js y TypeScript. Diseñé la API de cálculo, escribí las pruebas de integración y acompañé al equipo de soporte durante el cambio; el tiempo de cierre de nómina bajó de dos días a cuatro horas.",
  limit: 2000,
};
export const len = s => Array.from(s).length;

/* ---------- tokens + recipes ---------- */
export const css = `
:root{
  --background:#F7F5FB;--foreground:#1A1626;--card:#FFFFFF;--card-foreground:#1A1626;--popover:#FFFFFF;
  --primary:oklch(0.491 0.27 292.581);--primary-foreground:oklch(0.969 0.016 293.756);
  --secondary:#F1EEF7;--muted:#F1EEF7;--accent:#F1EEF7;--muted-foreground:#6B6480;
  --border:#E4DFF0;--input:#E4DFF0;--destructive:oklch(0.577 0.245 27.325);--ring:oklch(0.708 0 0);
  --brand-decorative-strong:oklch(0.54 0.15 292.581);
  --status-info:oklch(0.45 0.16 250);--status-review:oklch(0.47 0.12 70);
  --status-success:oklch(0.46 0.13 152);--status-danger:oklch(0.45 0.2 25);
  --sidebar:oklch(0.985 0 0);--sidebar-foreground:oklch(0.145 0 0);--sidebar-accent:oklch(0.97 0 0);
  --sidebar-accent-foreground:oklch(0.205 0 0);--sidebar-border:oklch(0.922 0 0);
  --radius:0.625rem;--primary-text:var(--primary);
  --sel:var(--primary);--on-sel:var(--primary-foreground);--edge:color-mix(in oklab,var(--foreground) 50%,var(--card));
  --font-sans:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  --shadow-sm:0 1px 3px 0 rgb(0 0 0 / .1),0 1px 2px -1px rgb(0 0 0 / .1);
  --card-ring:color-mix(in srgb,var(--foreground) 5%,transparent);
  color-scheme:light;
}
.dark{
  --background:#0C0912;--foreground:#F6F2FF;--card:#15121F;--card-foreground:#F6F2FF;--popover:#1A1626;
  --primary:oklch(0.432 0.232 292.759);--secondary:#171226;--muted:#171226;--accent:#171226;
  --muted-foreground:#A79FBF;--border:#262233;--input:#262233;--destructive:oklch(0.704 0.191 22.216);--ring:oklch(0.556 0 0);
  --brand-decorative-strong:oklch(0.70 0.14 292.759);
  --status-info:oklch(0.78 0.12 245);--status-review:oklch(0.82 0.12 78);
  --status-success:oklch(0.78 0.14 155);--status-danger:oklch(0.75 0.15 22);
  --sidebar:oklch(0.205 0 0);--sidebar-foreground:oklch(0.985 0 0);--sidebar-accent:oklch(0.269 0 0);
  --sidebar-accent-foreground:oklch(0.985 0 0);--sidebar-border:oklch(1 0 0 / 10%);
  --primary-text:var(--brand-decorative-strong);--sel:var(--primary-text);--on-sel:var(--card);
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
:focus-visible{outline:2px solid var(--primary-text);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.muted{color:var(--muted-foreground)}
.skip{position:absolute;left:16px;top:-60px;z-index:80;background:var(--card);padding:10px 14px;border-radius:8px}
.skip:focus{top:12px}

/* ---------- artboard chrome (outside the product) ---------- */
.design-bar{position:relative;z-index:40;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px dashed color-mix(in srgb,var(--brand-decorative-strong) 50%,transparent);background:var(--background)}
.design-bar h1{font-size:13px;line-height:18px;font-weight:600;margin-right:8px}
.design-bar small{font-size:10px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted-foreground);margin:0 2px 0 8px}
.design-ctl{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border:1.5px dashed var(--brand-decorative-strong);border-radius:var(--radius);background:var(--card);color:var(--primary-text);font-size:12px;font-weight:600}
.design-ctl[aria-pressed="true"]{border-style:solid;background:color-mix(in srgb,var(--primary) 12%,var(--card))}
.state-note{max-width:1440px;margin:0 auto;padding:12px 16px 0;font-size:13px;line-height:20px;color:var(--muted-foreground)}
.state-note b{color:var(--foreground);font-weight:600}
.stage{display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px 16px 48px}
.frame-label{width:1440px;max-width:100%;display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground)}
.frame-d{width:1440px;flex:none;border-radius:16px;overflow:clip;background:var(--sidebar);box-shadow:0 0 0 1px var(--border),0 8px 24px color-mix(in srgb,var(--foreground) 10%,transparent)}
.phones{width:1440px;display:flex;justify-content:center;gap:40px;flex-wrap:wrap;padding-top:8px}
.phone-wrap{display:flex;flex-direction:column;gap:8px;align-items:center}
.phone-wrap .frame-label{width:390px}
.ph{position:relative;width:390px;height:844px;flex:none;overflow:auto;overscroll-behavior:contain;border-radius:28px;background:var(--background);box-shadow:0 0 0 1px var(--border),0 0 0 10px var(--card),0 0 0 11px var(--border),0 12px 32px color-mix(in srgb,var(--foreground) 14%,transparent);display:flex;flex-direction:column}
.ph>*{flex-shrink:0}
.ph>.m-main{flex:1 0 auto}

/* ---------- candidate shell (desktop) ---------- */
.app{display:grid;grid-template-columns:288px minmax(0,1fr);min-height:900px}
.side{position:sticky;top:0;align-self:start;height:100vh;min-height:640px;display:flex;flex-direction:column;gap:8px;padding:8px;color:var(--sidebar-foreground);background:var(--sidebar)}
.brand-row{display:flex;align-items:center;gap:10px;height:48px;padding:6px;border-radius:12px}
.brand-mark{width:32px;height:32px;border-radius:999px;background:var(--primary);display:grid;place-items:center;flex:none}
.wordmark{font-size:18px;font-weight:700;letter-spacing:-.02em}
.wordmark span{color:var(--primary-text)}
.side-group{display:flex;flex-direction:column;gap:2px;padding:8px}
.side-label{height:32px;display:flex;align-items:center;padding:0 12px;font-size:12px;font-weight:500;color:color-mix(in srgb,var(--sidebar-foreground) 70%,transparent)}
.side a.nav{display:flex;align-items:center;gap:8px;min-height:36px;padding:0 10px;border-radius:12px;font-size:14px;white-space:nowrap}
.side a.nav:hover{background:var(--sidebar-accent)}
.side a.nav[aria-current="page"]{background:var(--sidebar-accent);font-weight:500}
.side-user{margin-top:auto;display:flex;align-items:center;gap:10px;padding:8px;border-radius:12px;min-height:48px;border:0;background:transparent;text-align:left;width:100%}
.avatar{width:32px;height:32px;border-radius:10px;background:var(--secondary);display:grid;place-items:center;font-size:12px;font-weight:600;color:var(--foreground);flex:none}
.side-user b{display:block;font-weight:500;font-size:14px;line-height:18px}
.side-user span.e{display:block;font-size:12px;line-height:16px;color:var(--muted-foreground)}
.inset{min-width:0;margin:12px 12px 12px 0;background:var(--background);border-radius:22px;box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 15%,transparent),0 4px 6px -1px color-mix(in srgb,var(--foreground) 8%,transparent);display:flex;flex-direction:column;overflow-x:clip}
.top{display:flex;align-items:center;gap:8px;height:48px;padding:0 24px;border-bottom:1px solid var(--border);flex:none}
.top .sep{width:1px;height:16px;background:var(--border);margin:0 8px}
.crumb{display:flex;align-items:center;gap:6px;font-size:14px;min-width:0;white-space:nowrap}
.crumb a{color:var(--muted-foreground)}
.crumb a:hover{color:var(--foreground);text-decoration:underline;text-underline-offset:3px}
.crumb .cur{font-weight:500}
.crumb .i{width:14px;height:14px;color:var(--muted-foreground)}
.ghost-ic{width:40px;height:40px;margin:-4px;border:0;border-radius:var(--radius);background:transparent;display:grid;place-items:center;color:var(--foreground)}
.ghost-ic:hover{background:var(--muted)}
.top .end{margin-left:auto;display:flex;align-items:center;gap:8px}
.d-main{padding:24px;min-width:0}
.d-main:focus{outline:none}

/* ---------- phone shell ---------- */
.ph-top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:4px;height:56px;padding:0 8px 0 4px;background:color-mix(in srgb,var(--background) 92%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-bottom:1px solid var(--border)}
.ph-top .ghost-ic{margin:0;width:44px;height:44px}
.ph-top .t{flex:1;min-width:0;display:grid}
.ph-top .t b{font-size:15px;line-height:20px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-top .t span{font-size:12px;line-height:16px;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-main{padding:16px;display:flex;flex-direction:column;gap:16px;min-width:0}
.mbar{position:sticky;bottom:0;z-index:5;display:flex;gap:8px;align-items:center;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--card) 94%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-top:1px solid var(--border)}
.mbar .btn{min-height:44px;flex:1}
.mbar .btn.shrink{flex:0 0 auto}

/* ---------- shared recipes ---------- */
.card{position:relative;background:var(--card);border-radius:24px;padding:24px;display:flex;flex-direction:column;gap:16px;min-width:0;box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.ph .card{padding:16px}
.cap{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 16px;border-radius:18px;font-size:14px;font-weight:500;border:1px solid transparent;background:transparent;white-space:nowrap;text-align:center}
.ph .btn{min-height:44px}
.btn[aria-disabled="true"]{opacity:.5;cursor:not-allowed}
.btn-primary{background:var(--primary);color:var(--primary-foreground)}
.btn-primary:hover{background:color-mix(in srgb,var(--primary) 80%,var(--background))}
.btn-outline{background:var(--background);border-color:var(--border)}
.btn-outline:hover{background:var(--muted)}
.btn-ghost{color:var(--muted-foreground);padding:0 12px}
.btn-ghost:hover{background:var(--muted);color:var(--foreground)}
.btn-lg{min-height:44px;padding:0 20px}
.btn-block{width:100%}
.btn-ic{width:40px;padding:0}
.link{color:var(--primary-text);font-weight:500;border-radius:4px;display:inline-flex;align-items:center;gap:6px;min-height:40px}
.link:hover{text-decoration:underline;text-underline-offset:3px}
.ph .link{min-height:44px}
.ph p.quiet .link{min-height:24px}
.spin{width:16px;height:16px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;flex:none}
@media (prefers-reduced-motion:no-preference){.spin{animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(1turn)}}}
.badge{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:8px;font-size:12px;line-height:16px;font-weight:500;white-space:nowrap;border:1px solid color-mix(in srgb,var(--c) 40%,transparent);background:color-mix(in srgb,var(--c) 10%,transparent);color:var(--c);flex:none}
.badge.dot::before{content:"";width:6px;height:6px;border-radius:99px;background:currentColor;flex:none}
.badge.info{--c:var(--status-info)}.badge.review{--c:var(--status-review)}.badge.success{--c:var(--status-success)}.badge.danger{--c:var(--status-danger)}
.badge.neutral{--c:var(--muted-foreground);background:var(--muted);border-color:var(--border)}
.badge.accent{border-color:color-mix(in srgb,var(--primary) 40%,transparent);background:color-mix(in srgb,var(--primary) 12%,transparent);color:var(--foreground)}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:12px;line-height:16px;font-weight:500;background:var(--muted);color:var(--muted-foreground)}
.chip .i{width:12px;height:12px}
.chip.lead{background:color-mix(in srgb,var(--primary) 9%,transparent);color:var(--primary-text)}
.logo{display:grid;place-items:center;flex:none;width:48px;height:48px;border-radius:14px;background:var(--background);box-shadow:inset 0 0 0 1px var(--border);font-size:14px;font-weight:700;letter-spacing:.02em;color:var(--foreground)}
.logo.lg{width:64px;height:64px;border-radius:18px;font-size:18px}
.logo.sm{width:40px;height:40px;border-radius:12px;font-size:12px}
.logo svg{width:60%;height:60%}
.vh{display:flex;gap:14px;align-items:flex-start;min-width:0}
.vh .tx{display:grid;gap:2px;min-width:0}
.vh .tx b{font-size:16px;line-height:22px;font-weight:600;overflow-wrap:anywhere}
.vh .tx span{font-size:13px;line-height:18px;color:var(--muted-foreground)}
.money{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.money small{font-size:13px;font-weight:500;color:var(--muted-foreground);letter-spacing:0}
.sec-h{display:flex;align-items:flex-start;gap:12px;justify-content:space-between}
.sec-h h2,.sec-h h3{font-size:18px;line-height:28px;font-weight:600}
.ph .sec-h h2,.ph .sec-h h3{font-size:17px;line-height:24px}
.sec-h p{color:var(--muted-foreground)}
.num-dot{display:grid;place-items:center;flex:none;width:28px;height:28px;border-radius:999px;font-size:13px;font-weight:600;background:var(--muted);color:var(--foreground)}
.num-dot.done{background:var(--sel);color:var(--on-sel)}
.num-dot.err{background:color-mix(in srgb,var(--destructive) 12%,var(--card));color:var(--status-danger);box-shadow:inset 0 0 0 1.5px var(--destructive)}
.num-dot .i{width:14px;height:14px;stroke-width:3}

/* data list (Datos, Resumen) */
.kv{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 24px}
.ph .kv{grid-template-columns:minmax(0,1fr);gap:12px}
.kv dt{display:flex;align-items:center;gap:6px;font-size:12px;line-height:16px;color:var(--muted-foreground)}
.kv dt .i{width:14px;height:14px}
.kv dd{font-size:14px;line-height:20px;font-weight:500;overflow-wrap:anywhere;margin-top:2px}
.note{display:flex;gap:10px;padding:12px 14px;border-radius:14px;font-size:14px;line-height:20px;background:color-mix(in oklab,var(--c,var(--status-info)) 8%,var(--card));box-shadow:inset 0 0 0 1px color-mix(in oklab,var(--c,var(--status-info)) 30%,transparent)}
.note>.i{margin-top:2px;color:var(--c,var(--status-info))}
.note.ok{--c:var(--status-success)}.note.warn{--c:var(--status-review)}.note.bad{--c:var(--status-danger)}
.note b{font-weight:600}
.note .tx{display:grid;gap:2px;min-width:0}
.note .acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.quiet{display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:18px;color:var(--muted-foreground)}
.quiet .i{width:14px;height:14px;margin-top:2px}

/* ChoiceList (components/ui/choice-list.tsx) */
.ch{display:grid;gap:10px;min-width:0}
.ch legend{font-size:14px;line-height:20px;font-weight:500;margin-bottom:10px;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.ch legend .req{font-size:12px;font-weight:400;color:var(--muted-foreground)}
.lst{border-radius:18px;background:var(--card);box-shadow:0 0 0 1px var(--border);overflow:hidden}
.li{position:relative;display:flex;align-items:center;gap:12px;min-height:56px;padding:10px 16px;cursor:pointer}
.li+.li{border-top:1px solid color-mix(in oklab,var(--border) 60%,transparent)}
.li input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:inherit}
.li:hover{background:color-mix(in oklab,var(--muted) 70%,transparent)}
.li:has(:checked){background:color-mix(in oklab,var(--primary) 7%,var(--card))}
.li:has(:checked)::before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:999px;background:var(--sel)}
.li:has(:focus-visible){outline:2px solid var(--primary-text);outline-offset:-2px}
.tr{display:grid;place-items:center;flex:none;width:24px;height:24px;border-radius:50%;background:var(--card);box-shadow:inset 0 0 0 1.5px var(--edge);color:var(--on-sel);margin-left:auto}
.tr .i{width:14px;height:14px;stroke-width:3;opacity:0}
.li:has(:checked) .tr{background:var(--sel);box-shadow:none}
.li:has(:checked) .tr .i{opacity:1}
.tx2{display:grid;gap:2px;min-width:0;flex:1}
.tx2 b{font-size:14px;line-height:20px;font-weight:500;overflow-wrap:anywhere}
.tx2 small{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.tx2 .row{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}
.ch.bad .lst{box-shadow:0 0 0 1.5px var(--destructive)}
.lst.big .li{min-height:64px;padding:12px 18px}
.lst.big .tx2 b{font-size:15px;line-height:22px}
.ft{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:14px;font-size:11px;font-weight:600;color:var(--t);background:color-mix(in oklab,var(--t) 10%,var(--card));box-shadow:inset 0 0 0 1px color-mix(in oklab,var(--t) 35%,transparent)}
.ft.lg{width:48px;height:48px;font-size:12px}
.f-PDF{--t:var(--status-danger)}.f-DOCX{--t:var(--status-info)}
.er{display:flex;gap:6px;align-items:flex-start;color:var(--status-danger);font-size:14px;line-height:20px}
.er .i{margin-top:2px}
.hint{font-size:13px;line-height:18px;color:var(--muted-foreground)}

/* FileField (components/ui/file-field.tsx) + document card */
.ig{position:relative;display:flex;align-items:center;gap:12px;min-height:56px;padding:8px;border-radius:18px;background:color-mix(in oklab,var(--input) 50%,transparent)}
.ig-i{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:14px;background:var(--card);box-shadow:0 0 0 1px var(--border);color:var(--muted-foreground)}
.ig-i .i{width:20px;height:20px}
.ig .btn{flex:none}
.ph .ig{flex-wrap:wrap}.ph .ig .btn{flex:1 0 100%}
.ig:focus-within{outline:2px solid var(--primary-text);outline-offset:2px}
.ig input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.dc{display:flex;gap:14px;padding:16px;border-radius:18px;background:var(--card);box-shadow:0 0 0 1px var(--border);min-width:0}
.dc .acts{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0 -8px -12px}
.fld{display:grid;gap:8px;min-width:0}
.lbl{font-size:14px;line-height:20px;font-weight:500;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.lbl .req{font-size:12px;font-weight:400;color:var(--muted-foreground)}
.ta{width:100%;min-height:128px;resize:vertical;padding:10px 14px;border:0;border-radius:18px;background:color-mix(in oklab,var(--input) 50%,transparent);font-size:14px;line-height:22px;outline:0}
.ph .ta{font-size:16px}
.ta:focus-visible{box-shadow:0 0 0 3px color-mix(in srgb,var(--ring) 30%,transparent);outline:2px solid var(--primary-text);outline-offset:2px}
.ta[aria-invalid="true"]{box-shadow:inset 0 0 0 1.5px var(--destructive),0 0 0 3px color-mix(in srgb,var(--destructive) 20%,transparent)}
.cnt{display:flex;justify-content:space-between;gap:8px;font-size:12px;line-height:16px;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
.cnt.over{color:var(--status-danger);font-weight:500}

/* review list */
.rv{display:grid;gap:0}
.rv-s{display:grid;gap:10px;padding:16px 0;border-top:1px solid color-mix(in oklab,var(--border) 70%,transparent)}
.rv-s:first-child{border-top:0;padding-top:0}
.rv-h{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:40px}
.rv-h h3{font-size:15px;line-height:22px;font-weight:600;display:flex;align-items:center;gap:8px}
.rv-h h3 .i{color:var(--primary-text)}
.qa{display:grid;gap:2px}
.qa dt{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.qa dd{font-size:14px;line-height:20px;overflow-wrap:anywhere;white-space:pre-wrap}

/* result state card (StateCard anatomy) */
.state{display:flex;flex-direction:column;align-items:flex-start;gap:16px}
.tile{display:grid;place-items:center;width:40px;height:40px;border-radius:14px;flex:none;background:color-mix(in srgb,var(--c,var(--primary)) 10%,var(--card));color:var(--c,var(--primary-text))}
.tile .i{width:20px;height:20px}
.tile.ok{--c:var(--status-success)}.tile.bad{--c:var(--destructive)}.tile.info{--c:var(--status-info)}.tile.mut{--c:var(--muted-foreground)}
.state h2{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.01em}
.ph .state h2{font-size:19px;line-height:26px}
.state .lead{font-size:15px;line-height:24px;color:var(--muted-foreground);max-width:56ch}
.state .acts{display:flex;flex-wrap:wrap;gap:8px}
.ph .state .acts{flex-direction:column;align-self:stretch}
.steps-next{display:grid;gap:12px;counter-reset:n;align-self:stretch}
.steps-next li{display:flex;gap:12px;align-items:flex-start;counter-increment:n}
.steps-next li::before{content:counter(n);display:grid;place-items:center;flex:none;width:24px;height:24px;border-radius:999px;background:var(--muted);font-size:12px;font-weight:600}
.steps-next b{display:block;font-weight:500}
.steps-next span{display:block;font-size:13px;line-height:18px;color:var(--muted-foreground)}
.divider{height:1px;background:color-mix(in oklab,var(--border) 70%,transparent);align-self:stretch}

/* drawer (phone) */
.scrim{position:absolute;inset:0;z-index:20;background:rgb(0 0 0 / .30);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.drawer{position:absolute;left:0;right:0;bottom:0;z-index:21;max-height:calc(100% - 40px);display:flex;flex-direction:column;background:var(--popover);border-radius:24px 24px 0 0;box-shadow:0 -10px 30px rgb(0 0 0 / .15)}
.drawer .grab{width:40px;height:4px;border-radius:99px;background:var(--border);margin:8px auto 0}
.drawer .dh{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:12px 16px 8px}
.drawer .dh h2{font-size:17px;line-height:24px;font-weight:600}
.drawer .db{overflow:auto;padding:4px 16px 16px}
.drawer .df{padding:12px 16px 16px;border-top:1px solid var(--border);display:grid;gap:8px}
.close{display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:18px;background:var(--secondary);flex:none}
`;

/* ---------- icon sprite ---------- */
export const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<symbol id="i-dash" viewBox="0 0 24 24"><path d="M5 4h4a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M5 16h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1M15 12h4a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1M15 4h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m21 21-6-6"/></symbol>
<symbol id="i-brief" viewBox="0 0 24 24"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 13a20 20 0 0 0 18 0"/></symbol>
<symbol id="i-bookmark" viewBox="0 0 24 24"><path d="M18 7v14l-6-4-6 4V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4z"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.17 18.85A4 4 0 0 1 10 16h4a4 4 0 0 1 3.83 2.85"/></symbol>
<symbol id="i-cv" viewBox="0 0 24 24"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2"/><path d="M9 13h6M9 17h6M9 9h1"/></symbol>
<symbol id="i-cog" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></symbol>
<symbol id="i-panel" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></symbol>
<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></symbol>
<symbol id="i-left" viewBox="0 0 24 24"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></symbol>
<symbol id="i-chev" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol>
<symbol id="i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></symbol>
<symbol id="i-alert" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></symbol>
<symbol id="i-checkc" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></symbol>
<symbol id="i-mail" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></symbol>
<symbol id="i-phone" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></symbol>
<symbol id="i-file" viewBox="0 0 24 24"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2"/></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></symbol>
<symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/></symbol>
<symbol id="i-pencil" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></symbol>
<symbol id="i-send" viewBox="0 0 24 24"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></symbol>
<symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 4.5 3 7.7 7 9 4-1.3 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/></symbol>
<symbol id="i-list" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3 6 1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/></symbol>
<symbol id="i-cash" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></symbol>
<symbol id="i-home" viewBox="0 0 24 24"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>
<symbol id="i-wifi" viewBox="0 0 24 24"><path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 11 5M12 20h.01"/></symbol>
<symbol id="i-lock" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></symbol>
<symbol id="i-bell" viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></symbol>
<symbol id="i-refresh" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/></symbol>
<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></symbol>
<symbol id="i-msg" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></symbol>
<symbol id="i-sparkle" viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></symbol>
</svg>`;

/* ---------- small components ---------- */
const brandSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--primary-foreground)" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><path d="M10.5 10.5l3 3"/></svg>`;
export const logo = (size = "") => `<span class="logo ${size}" aria-hidden="true">${D.job.initials}</span>`;
export const jobChips = (opts = {}) => `<ul class="chips" aria-label="Condiciones de la vacante">
  ${opts.salary === false ? "" : `<li class="chip lead">${ic("i-cash")}${D.job.salary} · ${D.job.period}</li>`}
  <li class="chip">${ic("i-home")}${D.job.mode}</li>
  <li class="chip">${ic("i-clock")}${D.job.type}</li></ul>`;
export const badge = (kind, text, dot = false) => `<span class="badge ${kind}${dot ? " dot" : ""}">${text}</span>`;
export const btn = (label, { kind = "primary", go, icon, iconEnd, cls = "", attrs = "", href } = {}) => {
  const inner = `${icon ? ic(icon) : ""}${label}${iconEnd ? ic(iconEnd) : ""}`;
  const k = `btn btn-${kind} ${cls}`.trim();
  if (href) return `<a class="${k}" href="${href}"${go ? ` data-go="${go}"` : ""} ${attrs}>${inner}</a>`;
  return `<button type="button" class="${k}"${go ? ` data-go="${go}"` : ""} ${attrs}>${inner}</button>`;
};

/** ChoiceList for one screening question or the CV library. */
export function choice(p, { legend, legendHtml, name, options, checked = null, error, req = true, big = false, hideLegend = false, describedBy = "" }) {
  const errId = `${p}-${name}-err`;
  const desc = [describedBy, error ? errId : ""].filter(Boolean).join(" ");
  return `<fieldset class="ch${error ? " bad" : ""}" data-field="${p}-${name}"${desc ? ` aria-describedby="${desc}"` : ""}>
    <legend class="${hideLegend ? "sr" : ""}">${legendHtml ?? `<span>${esc(legend)}</span>${req ? `<span class="req">Obligatoria</span>` : ""}`}</legend>
    <div class="lst${big ? " big" : ""}">${options.map((o, i) => {
      const o2 = typeof o === "string" ? { title: o } : o;
      const v = o2.value ?? String(i);
      return `<label class="li">${o2.lead ?? ""}<input type="radio" name="${p}-${name}" value="${v}"${checked === v || checked === i ? " checked" : ""}${req && i === 0 ? " required" : ""}${error ? ` aria-invalid="true"` : ""}>
        <span class="tx2"><b>${esc(o2.title)}</b>${o2.meta ? `<span class="row">${o2.meta}</span>` : ""}</span><span class="tr">${ic("i-check")}</span></label>`;
    }).join("")}</div>
    ${error ? `<p class="er" id="${errId}" role="alert">${ic("i-alert")}${error}</p>` : ""}
  </fieldset>`;
}

export function cvOptions() {
  return D.cvs.map(cv => ({
    value: cv.id, title: cv.name,
    lead: `<span class="ft f-${cv.ext}" aria-hidden="true">${cv.ext}</span>`,
    meta: `<small>${cv.ext} · ${cv.size} · Subido el ${cv.date}</small>${cv.rec ? badge("accent", "Sugerido") : ""}${cv.used ? badge("neutral", "Ya lo usaste") : ""}`,
  }));
}

export function fileField(p, { m, empty = false, label = "Subir un CV nuevo", hideLabel = false } = {}) {
  return `<div class="fld">
    <label class="lbl${hideLabel ? " sr" : ""}" for="${p}-file">${label}</label>
    <div class="ig">
      <span class="ig-i">${ic("i-upload")}</span>
      <span class="tx2"><b>${m ? "Elige un archivo" : "Arrastra un archivo o elígelo"}</b><small id="${p}-file-hint">${empty ? D.limitsEmpty : D.limits}</small></span>
      <input id="${p}-file" type="file" accept=".pdf,.docx" aria-describedby="${p}-file-hint">
      <button type="button" class="btn btn-outline" data-file="${p}-file">Elegir archivo</button>
    </div></div>`;
}

export function openQuestion(p, q, { value = "", error, rows } = {}) {
  const n = len(value), over = n > D.limit;
  const ids = `${p}-${q.id}-count${error ? ` ${p}-${q.id}-err` : ""}`;
  return `<div class="fld" data-field="${p}-${q.id}">
    <label class="lbl" for="${p}-${q.id}"><span>${esc(q.prompt)}</span><span class="req">Obligatoria</span></label>
    <textarea class="ta" id="${p}-${q.id}" required aria-describedby="${ids}"${error ? ` aria-invalid="true"` : ""} data-count="${p}-${q.id}-count"${rows ? ` rows="${rows}"` : ""}>${esc(value)}</textarea>
    <p class="cnt${over ? " over" : ""}" id="${p}-${q.id}-count" aria-live="polite"><span>Escribe con tus palabras; puedes usar varios párrafos.</span><span>${n} de ${D.limit} caracteres</span></p>
    ${error ? `<p class="er" id="${p}-${q.id}-err" role="alert">${ic("i-alert")}${error}</p>` : ""}
  </div>`;
}

export function datosList({ m } = {}) {
  const P = D.person;
  return `<dl class="kv">
    <div><dt>${ic("i-user")}Nombre completo</dt><dd>${P.name}</dd></div>
    <div><dt>${ic("i-mail")}Correo electrónico</dt><dd>${P.email}</dd></div>
    <div><dt>${ic("i-phone")}Teléfono</dt><dd class="num">${P.phone}</dd></div>
    <div><dt>${ic("i-pin")}Ubicación</dt><dd>${P.location}</dd></div>
  </dl>`;
}
export const countryOk = () => `<div class="note ok">${ic("i-checkc")}<div class="tx"><span>Esta vacante solo acepta postulantes de: México.</span><span class="muted">Tu perfil indica México, así que puedes postularte.</span></div></div>`;

export function reviewBody(p, { m, edit = true, go = {} } = {}) {
  const P = D.person, cv = D.cvs[0];
  const e = (key, label) => edit ? `<button type="button" class="btn btn-ghost" data-go="${go[key] ?? key}" aria-label="Editar ${label}">${ic("i-pencil")}Editar</button>` : "";
  return `<div class="rv">
    <section class="rv-s" aria-labelledby="${p}-rv1"><div class="rv-h"><h3 id="${p}-rv1">${ic("i-user")}Tus datos</h3>${e("datos", "tus datos")}</div>
      <p><b style="font-weight:500">${P.name}</b> · <span class="muted" style="overflow-wrap:anywhere">${P.email}</span></p><p class="muted">${P.phone} · ${P.location}</p></section>
    <section class="rv-s" aria-labelledby="${p}-rv2"><div class="rv-h"><h3 id="${p}-rv2">${ic("i-cv")}CV</h3>${e("cv", "el CV")}</div>
      <div style="display:flex;gap:12px;align-items:center"><span class="ft f-PDF" aria-hidden="true">PDF</span><span class="tx2"><b>${cv.name}</b><small>PDF · ${cv.size} · Subido el ${cv.date}</small></span></div></section>
    <section class="rv-s" aria-labelledby="${p}-rv3"><div class="rv-h"><h3 id="${p}-rv3">${ic("i-list")}Preguntas</h3>${e("preguntas", "las respuestas")}</div>
      <dl style="display:grid;gap:12px">
        <div class="qa"><dt>${D.q[0].prompt}</dt><dd>${D.q[0].options[2]}</dd></div>
        <div class="qa"><dt>${D.q[1].prompt}</dt><dd>${D.q[1].options[0]}</dd></div>
        <div class="qa"><dt>${D.q[2].prompt}</dt><dd>${D.answer3}</dd></div>
      </dl></section>
  </div>`;
}
export const consent = () => `<p class="quiet">${ic("i-shield")}<span>Al enviar, ${D.job.company} recibirá tus datos, el CV que elegiste y tus respuestas. Tu CV se guarda como copia en esta postulación.</span></p>`;

/* result states, shared copy (real copy from feedback.ts / wizard.tsx where it exists) */
export function successState(p, { m } = {}) {
  return `<div class="state">
    <span class="tile ok">${ic("i-checkc")}</span>
    <div style="display:grid;gap:8px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h2 tabindex="-1" data-focus>Postulación enviada</h2>${badge("info", "Enviada", true)}</div>
    <p class="lead">${D.job.company} recibió tu postulación a ${D.job.title} el 28 de noviembre de 2026. Puedes consultarla en Mis postulaciones.</p></div>
    <div class="divider"></div>
    <h3 style="font-size:15px;line-height:22px;font-weight:600">Qué sigue</h3>
    <ol class="steps-next">
      <li><div><b>La empresa revisa tu postulación</b><span>Verá tus datos, el CV que elegiste y tus respuestas.</span></div></li>
      <li><div><b>Te avisamos cuando cambie el estado</b><span>Lo verás en la campana y en Mis postulaciones.</span></div></li>
      <li><div><b>Si la empresa te escribe</b><span>Su mensaje aparece en el detalle de tu postulación.</span></div></li>
    </ol>
    <div class="acts">${btn("Ver mi postulación", { href: "#", cls: m ? "btn-block" : "", iconEnd: "i-arrow" })}${btn("Explorar más vacantes", { kind: "outline", href: "#", cls: m ? "btn-block" : "" })}</div>
  </div>`;
}
export function closedState(p, { m } = {}) {
  return `<div class="state">
    <span class="tile mut">${ic("i-lock")}</span>
    <div style="display:grid;gap:8px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h2 tabindex="-1" data-focus>Vacante cerrada</h2>${badge("neutral", "Vacante cerrada", true)}</div>
    <p class="lead">Esta vacante dejó de recibir postulaciones. No se envió tu postulación; tu CV sigue en tu biblioteca.</p></div>
    <div class="acts">${btn("Ver otras vacantes", { href: "#", cls: m ? "btn-block" : "" })}${btn(`Ver vacantes de ${D.job.company}`, { kind: "outline", href: "#", cls: m ? "btn-block" : "" })}</div>
  </div>`;
}
export function appliedState(p, { m } = {}) {
  return `<div class="state">
    <span class="tile info">${ic("i-send")}</span>
    <div style="display:grid;gap:8px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h2 tabindex="-1" data-focus>Ya te postulaste a esta vacante</h2>${badge("review", "En proceso", true)}</div>
    <p class="lead">Te postulaste el 12 de noviembre de 2026 con «CV Desarrollo». Consulta tu postulación en Mis postulaciones.</p></div>
    <div class="acts">${btn("Ver mi postulación", { href: "#", cls: m ? "btn-block" : "", iconEnd: "i-arrow" })}${btn("Explorar más vacantes", { kind: "outline", href: "#", cls: m ? "btn-block" : "" })}</div>
  </div>`;
}
export const networkNote = (p, { m } = {}) => `<div class="note bad" role="alert" id="${p}-net">${ic("i-wifi")}<div class="tx"><b>No hubo respuesta del servidor</b><span>Conservamos tus datos. Puedes reintentar de forma segura sin duplicar la postulación.</span></div></div>`;

/* ---------- shells ---------- */
const NAV = [["Mi búsqueda", [["i-dash", "Dashboard"], ["i-brief", "Postulaciones"], ["i-bookmark", "Vacantes guardadas"]]], ["Mi perfil", [["i-user", "Perfil"], ["i-cv", "CVs"], ["i-cog", "Configuración"]]]];
export function desktopShell(inner) {
  return `<div class="app">
  <aside class="side" aria-label="Barra lateral">
    <a class="brand-row" href="#" aria-label="PeopleFlow, inicio"><span class="brand-mark">${brandSvg}</span><span class="wordmark" aria-hidden="true">people<span>flow</span></span></a>
    <nav aria-label="Principal"><div class="side-group"><a class="nav" href="#" aria-current="page">${ic("i-search")}<span>Vacantes</span></a></div>${NAV.map(([l, items]) => `<div class="side-group"><p class="side-label">${l}</p>${items.map(([i, t]) => `<a class="nav" href="#">${ic(i)}<span>${t}</span></a>`).join("")}</div>`).join("")}</nav>
    <button class="side-user" type="button" aria-label="Cuenta de ${D.person.name}"><span class="avatar" aria-hidden="true">${D.person.initials}</span><span><b>${D.person.name}</b><span class="e">${D.person.email}</span></span></button>
  </aside>
  <div class="inset">
    <header class="top"><button class="ghost-ic" type="button" aria-label="Contraer barra lateral">${ic("i-panel")}</button><span class="sep" aria-hidden="true"></span>
      <nav aria-label="Migas de pan" class="crumb"><a href="#">Vacantes</a>${ic("i-chev")}<a href="#">${D.job.title}</a>${ic("i-chev")}<span class="cur" aria-current="page">Postularme</span></nav>
      <div class="end"><button class="ghost-ic" type="button" data-theme aria-label="Cambiar tema">${ic("i-moon")}</button></div></header>
    <main class="d-main" id="d-main" tabindex="-1" data-slot="d">${inner}</main>
  </div></div>`;
}
export function phoneShell(inner, { title = "Postularme", sub = `${D.job.title} · ${D.job.company}`, back = true } = {}) {
  return `<header class="ph-top">${back ? `<a class="ghost-ic" href="#" aria-label="Volver a la vacante">${ic("i-left")}</a>` : `<button class="ghost-ic" type="button" aria-label="Abrir menú">${ic("i-menu")}</button>`}
    <div class="t"><b>${title}</b><span>${sub}</span></div>
    <button class="ghost-ic" type="button" aria-label="Abrir menú">${ic("i-menu")}</button></header>${inner}`;
}

/* ---------- page builder + runtime ---------- */
const runtime = `
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const STATES=JSON.parse(document.getElementById('states').textContent);
let current=null;
function mount(id,focusIn){
  if(!STATES.some(s=>s.id===id))id=STATES[0].id;
  current=id;
  for(const mode of ['d','m']){
    const host=$('[data-host="'+mode+'"]');const t=document.getElementById('t-'+id+'-'+mode);
    host.replaceChildren(t.content.cloneNode(true));
    if(mode==='m')host.scrollTop=0;
  }
  $$('[data-state-btn]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.stateBtn===id)));
  const s=STATES.find(s=>s.id===id);$('#state-note').innerHTML='<b>'+s.label+'.</b> '+s.desc;
  if(location.hash.slice(1)!==id)history.replaceState(null,'','#'+id);
  if(focusIn){const host=$('[data-host="'+focusIn+'"]');const f=host.querySelector('[data-focus]');if(f){f.focus({preventScroll:false});}}
}
document.addEventListener('click',e=>{
  const sb=e.target.closest('[data-state-btn]');if(sb){mount(sb.dataset.stateBtn);return}
  const th=e.target.closest('[data-theme],[data-theme-btn]');if(th){const d=document.documentElement.classList.toggle('dark');$$('[data-theme-btn]').forEach(b=>b.setAttribute('aria-pressed',String(d)));return}
  const fb=e.target.closest('[data-file]');if(fb){e.preventDefault();return}
  const go=e.target.closest('[data-go]');if(go){e.preventDefault();const host=go.closest('[data-host]');mount(go.dataset.go,host?host.dataset.host:null);return}
  const a=e.target.closest('a[href^="#"]');if(a){e.preventDefault();const h=a.getAttribute('href');if(h.length>1){const t=document.getElementById(h.slice(1));if(t){const f=t.matches('input,textarea,button,[tabindex]')?t:t.querySelector('input:checked,input,textarea')||t;t.scrollIntoView({block:'center'});f.focus({preventScroll:true});}}}
});
document.addEventListener('input',e=>{const t=e.target;if(t.dataset&&t.dataset.count){const out=document.getElementById(t.dataset.count);const n=Array.from(t.value).length;const lim=${D.limit};out.lastElementChild.textContent=n+' de '+lim+' caracteres';out.classList.toggle('over',n>lim)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const d=document.querySelector('[data-host] [data-esc]');if(d){mount(d.dataset.esc,'m')}}});
mount(location.hash.slice(1)||STATES[0].id);
`;

export function page({ title, file, states, render, extraCss = "" }) {
  const tpls = states.map(s => `<template id="t-${s.id}-d">${render(s.id, false)}</template><template id="t-${s.id}-m">${render(s.id, true)}</template>`).join("\n");
  const statesJson = JSON.stringify(states.map(({ id, label, desc }) => ({ id, label, desc })));
  return `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Postulación · PeopleFlow</title>
<!-- Generated by design/application-flow/_src/build.mjs (${file}). Edit the generator, not this file. -->
<style>${css}${extraCss}</style>
</head>
<body>
${sprite}
<a class="skip" href="#d-main">Saltar al contenido del escritorio</a>
<header class="design-bar" aria-label="Controles del artboard">
  <h1>${esc(title)}</h1>
  <small>Estado</small>
  ${states.map(s => `<button type="button" class="design-ctl" data-state-btn="${s.id}" aria-pressed="false">${esc(s.label)}</button>`).join("")}
  <small>Tema</small><button type="button" class="design-ctl" data-theme-btn aria-pressed="false">Oscuro</button>
</header>
<p class="state-note" id="state-note" aria-live="polite"></p>
<div class="stage">
  <p class="frame-label">Escritorio · 1440 px</p>
  <section class="frame-d" aria-label="Marco de escritorio, 1440 px">${desktopShell(`<div data-host="d" style="display:contents"></div>`).replace(' data-slot="d"', "")}</section>
  <div class="phones"><div class="phone-wrap"><p class="frame-label">Teléfono · 390 × 844</p>
    <section class="ph" aria-label="Marco de teléfono, 390 px" data-host="m" tabindex="0"></section></div></div>
</div>
${tpls}
<script type="application/json" id="states">${statesJson}</script>
<script>${runtime}</script>
</body>
</html>`;
}
