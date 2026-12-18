/* 04 · Barra conectada (L12): direction 01's board bar with the marketing site's nav (same labels and order as
   marketing/src/lib/nav.ts + Header.astro), a Get on Board-style «Busco empleo | Quiero contratar» switch, and the
   marketing site's footer (Footer.astro) under the board. Board content (hero, filters, cards, empty state) is shared.mjs. */
import { ic, esc, nextId, boardDesktop, boardPhone, vcard, page, intro, who, personOf } from "./shared.mjs";
import { css as chromeCss, themeBtn, loadingEnd } from "./chrome.mjs";

export const file = "04-barra-conectada.html";
export const title = "04 · Barra conectada";

const css = `${chromeCss}
/* bar: direction 01 (64 px, full width, aligned to the 1280 content) with the marketing nav-item look */
.bbar .in{gap:4px}
.nl{padding:0 14px}
.nl[aria-current]{color:var(--foreground);background:rgb(var(--overlay) / .06);font-weight:600}
.nl[aria-current]::after{content:none}
.nl .chev{width:14px;height:14px;color:var(--muted-foreground)}
.dd{position:relative}
.dd-panel{top:calc(100% + 12px);padding:6px}
.jobs-panel{left:-8px;width:340px}
.signin-panel{right:0;width:220px}
.bend .vsep{height:24px;margin:0 8px}
/* session cluster keeps one width for every state, so the switch never moves while the session resolves */
.sess{display:flex;align-items:center;justify-content:flex-end;gap:6px;width:372px}
/* audience switch: navigation, not a filter → tinted neutral, never violet (Presupuesto de color 2, 5) */
.aud{display:inline-flex;align-items:center;gap:2px;height:40px;padding:3px;border-radius:14px;background:var(--muted);box-shadow:inset 0 0 0 1px var(--border)}
.aud a{display:inline-flex;align-items:center;height:100%;padding:0 12px;border-radius:10px;font-size:14px;font-weight:500;color:var(--muted-foreground);white-space:nowrap}
.aud a:hover{color:var(--foreground)}
.aud a[aria-current]{background:var(--card);color:var(--foreground);font-weight:600;box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.dark .aud{background:var(--card)}
.dark .aud a[aria-current]{background:rgb(var(--overlay) / .1);box-shadow:0 0 0 1px var(--card-ring)}
/* footer: Footer.astro */
.sfoot{margin-top:24px;border-top:1px solid var(--border);padding:56px 0 28px}
.sfoot .in{max-width:1280px;margin:0 auto;padding:0 24px}
.fgrid{display:grid;grid-template-columns:1.5fr 1fr 1fr 1fr;gap:40px}
.fgrid h2{margin-bottom:14px;font:600 11px/1.3 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:var(--foreground)}
.fgrid nav a{display:block;padding:6px 0;font-size:15px;color:var(--muted-foreground)}
.fgrid nav a:hover{color:var(--foreground);text-decoration:underline}
.fgrid nav a[aria-current]{color:var(--foreground);font-weight:500}
.fgrid small{display:block;font-size:12px}
.ftag{margin-top:16px;max-width:36ch;font-size:15px;color:var(--muted-foreground)}
.fbottom{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;margin-top:48px;padding-top:24px;border-top:1px solid var(--border);font-size:14px;color:var(--muted-foreground)}
.fbottom ul{display:flex;gap:20px}
.fbottom a{display:inline-block;padding:8px 0;text-decoration:underline;text-underline-offset:3px}
/* phone */
.ph .bbar{z-index:58}
.ph .bbar .in{gap:2px}
.ph .menu .mi{min-height:44px}
.ph-signin{top:60px;right:8px;width:220px}
.mseg{display:grid;grid-template-columns:1fr 1fr;gap:2px;height:50px;margin:4px 4px 8px;padding:3px;border-radius:14px;background:var(--muted);box-shadow:inset 0 0 0 1px var(--border)}
.mseg a{display:flex;align-items:center;justify-content:center;border-radius:10px;font-size:15px;font-weight:500;color:var(--muted-foreground)}
.mseg a[aria-current]{background:var(--card);color:var(--foreground);font-weight:600;box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.dark .mseg{background:var(--card)}
.dark .mseg a[aria-current]{background:rgb(var(--overlay) / .1);box-shadow:0 0 0 1px var(--card-ring)}
.mgrp{padding:10px 12px 4px;font:600 11px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:var(--muted-foreground)}
.mpanel .stack{display:grid;gap:8px;padding:2px 4px 4px}
.mpanel .stack .btn{min-height:44px;width:100%}
.ph .sfoot{margin-top:8px;padding:36px 0 20px}
.ph .sfoot .in{padding:0 16px}
.ph .fgrid{grid-template-columns:1fr;gap:28px}
.ph .fgrid nav a{display:flex;flex-direction:column;justify-content:center;min-height:44px;padding:2px 0}
.ph .fbottom{margin-top:32px}
.ph .fbottom a{display:inline-flex;align-items:center;min-height:44px}
.ph .ppager{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:12px;border-top:1px solid var(--border);font-size:14px;color:var(--muted-foreground)}
.ph .ppager .btn{min-height:44px}
.phone.tall{height:auto}
`;

/* ---------- copy shared with the marketing site (marketing/src/lib/nav.ts) ---------- */
const JOB_OPTIONS = [
  ["Buscar empleo", "Con registro: regístrate y postúlate a las vacantes que elijas.", "peopleflow.tech/candidatos"],
  ["Deja tu CV", "Talento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil.", "peopleflow.tech/talento"],
];
const SIGN_IN = [["Candidato", "/candidato/login"], ["Empresa", "/empresa/login"]];
const FOOTER = [
  ["Para empresas", [["Bolsa de trabajo"], ["Pipeline"], ["Registrar empresa"], ["Ingresar como empresa"], ["Acceso a la base de talento", "Para reclutadores"]]],
  ["Buscar empleo", [["Cómo funciona", "Con registro"], ["Vacantes", null, true], ["Ingresar a mi perfil"]]],
  ["Talento PeopleFlow", [["Cómo funciona", "Sin registro"], ["Subir mi CV"]]],
];

const logo = `<a class="brand" href="#" data-to="peopleflow.tech" aria-label="PeopleFlow, ir a peopleflow.tech"><span class="wordmark" aria-hidden="true">people<em>flow</em></span></a>`;

/** «Busco empleo | Quiero contratar». Same look for everyone; only the recruiter's «Quiero contratar» target changes (their panel). */
const aud = (viewer, cls = "aud") => `<nav class="${cls}" aria-label="Busco empleo o quiero contratar"><a href="#" data-to="/vacantes" aria-current="true">Busco empleo</a><a href="#" data-to="${viewer === "recruiter" ? "/empresa (su panel)" : "peopleflow.tech"}">Quiero contratar</a></nav>`;

function siteNav({ open, detail }) {
  const id = nextId("jobs");
  return `<nav class="bnav" aria-label="Principal">
    <a class="nl" href="#" data-to="peopleflow.tech">Para empresas</a>
    <div class="dd"><button type="button" class="nl" data-disclosure aria-expanded="${open}" aria-controls="${id}">Busca empleo${ic("down", "chev")}</button>
      <div class="menu dd-panel jobs-panel" id="${id}"${open ? "" : " hidden"}>${JOB_OPTIONS.map(([t, d, to]) => `<a class="opt" href="#" data-to="${to}"><b>${t}</b><small>${d}</small></a>`).join("")}</div></div>
    <a class="nl" href="#" data-to="/vacantes" aria-current="${detail ? "true" : "page"}">Vacantes</a>
  </nav>`;
}

const signIn = ({ open, id, panelCls = "dd-panel signin-panel", phone = false }) =>
  `<button type="button" class="nl" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-haspopup="menu">Ingresar${ic("down", "chev")}</button>
  <div class="menu ${panelCls}" id="${id}" role="menu" aria-label="Ingresar como"${open ? "" : " hidden"}>${SIGN_IN.map(([t, to]) => phone ? `<a class="mi" href="#" role="menuitem" data-to="${to}">${ic(t === "Empresa" ? "building" : "user")}${t}</a>` : `<a class="opt" href="#" role="menuitem" data-to="${to}"><b>${t}</b></a>`).join("")}</div>`;

/** Desktop account menu, in the order of the brief (L12): own destinations, Configuración, Tema, Cerrar sesión. */
function acctMenu(v, dark) {
  const it = (i, t) => `<a class="mi" href="#" role="menuitem">${ic(i)}${t}</a>`;
  const rows = v === "candidate"
    ? [it("dash", "Mi panel"), it("user", "Mi perfil"), it("file", "Mis CV")]
    : [it("dash", "Mi panel"), it("case", "Vacantes de mi empresa"), it("plus", "Publicar vacante")];
  return `${who(v)}<div class="sep" role="separator"></div>${rows.join("")}<div class="sep" role="separator"></div>${it("settings", "Configuración")}<button type="button" class="mi btnlike" role="menuitem">${ic(dark ? "sun" : "moon")}${dark ? "Tema claro" : "Tema oscuro"}</button><button type="button" class="mi btnlike" role="menuitem">${ic("logout")}Cerrar sesión</button>`;
}

function account(v, { open, dark }) {
  const id = nextId("acct"), per = personOf(v);
  return `<button type="button" class="acct" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-haspopup="menu" aria-label="Cuenta de ${esc(per.name)}"><span class="avatar" aria-hidden="true">${per.ini}</span>${ic("down", "chev")}</button>
  <div class="menu acct-panel" id="${id}" role="menu" aria-label="Tu cuenta"${open ? "" : " hidden"}>${acctMenu(v, dark)}</div>`;
}

export function header({ viewer = "visitor", open = null, dark = false, detail = false } = {}) {
  let end;
  if (viewer === "loading") end = loadingEnd([300]);
  else if (viewer === "visitor") end = `<div class="dd">${signIn({ open: open === "signin", id: nextId("in") })}</div>${themeBtn(dark)}<a class="btn btn-outline" href="#" data-to="/candidato/registro">Crear cuenta</a>`;
  else if (viewer === "candidate") end = `<a class="nl" href="#">Mis postulaciones</a><a class="nl" href="#">Guardadas</a>${account(viewer, { open: open === "account", dark })}`;
  else end = `<a class="nl" href="#">Mi panel</a>${account(viewer, { open: open === "account", dark })}`;
  return `<header class="bbar"><div class="in">${logo}${siteNav({ open: open === "jobs", detail })}<div class="bend">${aud(viewer)}<span class="vsep" aria-hidden="true"></span><div class="sess">${end}</div></div></div></header>`;
}

/* ---------- phone ---------- */
function mpanel(viewer, { id, open, dark }) {
  const r = (icn, t, c = "") => `<a class="mrow" href="#"${c}>${ic(icn)}${t}</a>`;
  const two = (icn, t, d) => `<a class="mrow two" href="#">${ic(icn)}<span>${t}<small>${d}</small></span></a>`;
  const sep = `<div class="sep" role="separator"></div>`;
  const themeRow = `<button type="button" class="mrow">${ic(dark ? "sun" : "moon")}${dark ? "Tema claro" : "Tema oscuro"}</button>`;
  const visitor = viewer === "visitor";
  // Site navigation in the desktop order; the visitor gets the marketing menu's descriptions, signed-in people one line each.
  const site = visitor
    ? `${two("building", "Para empresas", "Publica vacantes y gestiona tu pipeline")}<p class="mgrp" id="${id}-g">Busca empleo</p><div role="group" aria-labelledby="${id}-g">${two("search", JOB_OPTIONS[0][0], JOB_OPTIONS[0][1])}${two("upload", JOB_OPTIONS[1][0], JOB_OPTIONS[1][1])}</div>${r("brief", "Vacantes", ' aria-current="page"')}`
    : `${r("building", "Para empresas")}<p class="mgrp" id="${id}-g">Busca empleo</p><div role="group" aria-labelledby="${id}-g">${r("search", "Buscar empleo")}${r("upload", "Deja tu CV")}</div>${r("brief", "Vacantes", ' aria-current="page"')}`;
  let rows;
  if (visitor) {
    rows = `${aud(viewer, "mseg")}${site}${sep}${themeRow}<p class="mgrp" id="${id}-in">Ingresar</p><div class="pair" role="group" aria-labelledby="${id}-in">${SIGN_IN.map(([t]) => `<a class="btn btn-outline" href="#">${t}</a>`).join("")}</div><div class="stack"><a class="btn btn-outline" href="#">Crear cuenta</a></div>`;
  } else if (viewer === "candidate") {
    rows = `${who(viewer)}${aud(viewer, "mseg")}${r("brief", "Mis postulaciones")}${r("bookmark", "Guardadas")}${r("dash", "Mi panel")}${r("user", "Mi perfil")}${r("file", "Mis CV")}${sep}${site}${sep}${r("settings", "Configuración")}${themeRow}<button type="button" class="mrow">${ic("logout")}Cerrar sesión</button>`;
  } else {
    rows = `${who(viewer)}${aud(viewer, "mseg")}${r("dash", "Mi panel")}${r("case", "Vacantes de mi empresa")}${r("plus", "Publicar vacante")}${sep}${site}${sep}${r("settings", "Configuración")}${themeRow}<button type="button" class="mrow">${ic("logout")}Cerrar sesión</button>`;
  }
  return `<div class="scrim"${open ? "" : " hidden"} data-close></div><nav class="mpanel" id="${id}" aria-label="${visitor ? "Menú" : "Menú y cuenta"}"${open ? "" : " hidden"}>${rows}</nav>`;
}

export function phoneHeader({ viewer = "visitor", p, open = false, dark = false, signinOpen = false }) {
  const id = `${p}-menu`;
  let trig;
  if (viewer === "visitor") trig = `${signIn({ open: signinOpen, id: `${p}-in`, panelCls: "ph-signin", phone: true })}<button type="button" class="icon-btn" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Menú">${ic("menu", "ic-open")}${ic("x", "ic-close")}</button>`;
  else {
    const per = personOf(viewer);
    trig = `<button type="button" class="mtrig" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Menú y cuenta de ${esc(per.name)}"><span class="avatar" aria-hidden="true">${per.ini}</span>${ic("menu", "ic-open")}${ic("x", "ic-close")}</button>`;
  }
  return `<header class="bbar"><div class="in">${logo}${trig}</div></header>${mpanel(viewer, { id, open, dark })}`;
}

/* ---------- footer (Footer.astro, same columns and links) ---------- */
function footer(p) {
  return `<footer class="sfoot" aria-labelledby="${p}-ft"><div class="in">
  <h2 class="sr-only" id="${p}-ft">Pie de página de PeopleFlow</h2>
  <div class="fgrid">
    <div>${logo}<p class="ftag">De la vacante publicada en la bolsa al candidato contratado en tu pipeline — un solo ecosistema.</p></div>
    ${FOOTER.map(([t, links], i) => `<nav aria-labelledby="${p}-fc${i}"><h2 id="${p}-fc${i}">${t}</h2><ul>${links.map(([l, note, cur]) => `<li><a href="#"${cur ? ' aria-current="page"' : ""}>${l}${note ? `<small>${note}</small>` : ""}</a></li>`).join("")}</ul></nav>`).join("")}
  </div>
  <div class="fbottom"><span>© 2026 PeopleFlow — Todos los derechos reservados.</span><nav aria-label="Legal"><ul><li><a href="#">Aviso de privacidad</a></li><li><a href="#">Términos</a></li></ul></nav></div>
</div></footer>`;
}

/* ---------- frames ---------- */
const frame = ({ tag, who: w, label, note = "", dark = false, body, height = "" }) => {
  const id = nextId("f");
  return `<section class="frame" aria-labelledby="${id}">
  <h2 class="frame-label" id="${id}"><code>${tag}</code>${w ? `<span class="who-tag">${w}</span>` : ""}${label}</h2>${note ? `<p class="frame-note">${note}</p>` : ""}
  <div class="frame-body ${dark ? "dark" : "lt"}"${height ? ` style="height:${height}px"` : ""}>${body}</div>
</section>`;
};
const phone = ({ label, who: w, dark = false, tall = false, body }) => {
  const id = nextId("f");
  return `<div class="phone-wrap"><h3 class="frame-label" id="${id}">${w ? `<span class="who-tag">${w}</span>` : ""}${label}</h3><div class="phone ph ${tall ? "tall " : ""}${dark ? "dark" : "lt"}" role="group" aria-labelledby="${id}">${body}</div></div>`;
};
const phoneEnd = (p) => `<div class="content" id="${p}-contenido"><h1 class="sr-only" id="${p}-h1">Encuentra tu próximo trabajo</h1><p class="res-c"><b class="num">128</b> vacantes · página 1 de 13</p>
  <ul class="vlist" aria-label="Listado de vacantes">${vcard("frontend", p)}</ul>
  <nav class="ppager" aria-label="Paginación de vacantes"><a class="btn btn-outline" href="#" aria-disabled="true">${ic("left")}Anterior</a><span class="num">1 de 13</span><a class="btn btn-outline" href="#">Siguiente${ic("right")}</a></nav></div>${footer(p)}`;

const N = {
  a: "La barra de peopleflow.tech, con las mismas etiquetas y el mismo orden: «Para empresas» · «Busca empleo ▾» (Buscar empleo / Deja tu CV, con las mismas descripciones), más «Vacantes» marcada como la sección actual con el mismo fondo neutro que el sitio usa para la suya. A la derecha, el selector «Busco empleo | Quiero contratar» que ya conocen de Get on Board y el grupo del sitio en su orden: «Ingresar ▾» · tema · «Crear cuenta». «Crear cuenta» va con contorno: el único violeta sólido de la parte alta sigue siendo «Buscar». Abajo, el pie del sitio con sus tres columnas; «Vacantes» queda marcada ahí también. El hero, la búsqueda, los filtros y las tarjetas no cambian.",
  jobs: "El mismo panel de dos opciones que abre «Busca empleo ▾» en el sitio de marketing, con las mismas descripciones. Ninguna está marcada: en /vacantes la sección actual es «Vacantes».",
  signin: "El mismo «Ingresar ▾» del sitio: Candidato o Empresa. Un solo botón para entrar, nunca dos.",
  b: "Misma navegación y mismo selector que el visitante. Donde el visitante tiene «Ingresar», «tema» y «Crear cuenta», el candidato tiene sus dos destinos frecuentes y su avatar. El menú: Mi panel, Mi perfil, Mis CV, Configuración, Tema, Cerrar sesión. Debajo de la barra, nada cambia.",
  c: "«Quiero contratar» se ve igual que para todos, pero la lleva a su panel; a la derecha, «Mi panel» y su avatar. «Analista de Nómina» es de Grupo Altavista: «Editar» en el lugar del guardado, como está hoy. Las demás tarjetas, idénticas.",
  dark: "Oscuro con el menú abierto: Mi panel, Vacantes de mi empresa, Publicar vacante, Configuración, Tema, Cerrar sesión. El selector usa una superficie neutra, sin violeta: en oscuro el sólido violeta apenas se separa del fondo y ya lo usan «Todas» y «Buscar».",
  empty: "Lo que muestra staging hoy (0 vacantes): mismo hero con «0», mismos filtros y el estado vacío real («Todavía no hay vacantes publicadas» · «Ir al inicio»). Con la barra conectada y el pie, la página deja de ser una tarjeta sola en un lienzo: arriba y abajo hay a dónde ir (Deja tu CV, Para empresas, Cómo funciona), aunque todavía no haya vacantes.",
  states: "La navegación y el selector no dependen de la sesión: se pintan desde el servidor igual para todos. Solo el grupo de la derecha espera a la sesión; tiene el mismo ancho en los tres estados (372 px), así que el selector no se mueve al resolverse ni entre visitante, candidato y reclutadora.",
};

export function build() {
  const H = header, P = phoneHeader;
  const desktop = [
    frame({ tag: "1440 · claro", who: "(a) Visitante", label: "Página completa: barra conectada, bolsa y pie", note: N.a, body: `${H({ viewer: "visitor" })}${boardDesktop("a1")}${footer("a1")}` }),
    frame({ tag: "1440 · claro", who: "(a) Visitante", label: "«Busca empleo ▾» abierto", note: N.jobs, height: 400, body: `${H({ viewer: "visitor", open: "jobs" })}${boardDesktop("a2")}` }),
    frame({ tag: "1440 · claro", who: "(a) Visitante", label: "«Ingresar ▾» abierto", note: N.signin, height: 330, body: `${H({ viewer: "visitor", open: "signin" })}${boardDesktop("a3")}` }),
    frame({ tag: "1440 · claro", who: "(b) Candidato con sesión", label: "Listado · menú de cuenta abierto", note: N.b, height: 900, body: `${H({ viewer: "candidate", open: "account" })}${boardDesktop("b1")}` }),
    frame({ tag: "1440 · claro", who: "(c) Reclutadora con sesión", label: "Listado con una vacante de su empresa", note: N.c, height: 1460, body: `${H({ viewer: "recruiter" })}${boardDesktop("c1", { own: true })}` }),
    frame({ tag: "1440 · oscuro", who: "(c) Reclutadora con sesión", label: "Listado · menú de cuenta abierto", dark: true, note: N.dark, height: 1000, body: `${H({ viewer: "recruiter", open: "account", dark: true })}${boardDesktop("k1", { own: true })}` }),
    frame({ tag: "1440 · claro", who: "(a) Visitante", label: "Sin vacantes, como staging hoy · página completa con pie", note: N.empty, body: `${H({ viewer: "visitor" })}${boardDesktop("z1", { empty: true })}${footer("z1")}` }),
    frame({ tag: "1440 · claro", label: "La barra por estado de sesión", note: N.states, body: `<div style="padding:16px 0 24px;display:grid;gap:20px">${["loading", "visitor", "candidate", "recruiter"].map(v => `<p class="state-cap">${{ loading: "Cargando sesión · navegación y selector ya pintados", visitor: "Visitante", candidate: "Candidato con sesión", recruiter: "Reclutadora con sesión" }[v]}</p>${H({ viewer: v })}`).join("")}</div>` }),
  ];
  const phones = [
    `<h2 class="row-title">Teléfono 390 · menú cerrado</h2>`,
    `<div class="phones">${phone({ who: "(a) Visitante", label: "Logo · Ingresar ▾ · Menú", body: `${P({ viewer: "visitor", p: "m1" })}${boardPhone("m1")}` })}${phone({ who: "(b) Candidato", label: "Logo · avatar + menú", body: `${P({ viewer: "candidate", p: "m2" })}${boardPhone("m2")}` })}${phone({ who: "(c) Reclutadora", label: "Su vacante con «Editar»", body: `${P({ viewer: "recruiter", p: "m3" })}${boardPhone("m3", { own: true })}` })}</div>`,
    `<h2 class="row-title">Teléfono 390 · menú abierto: el selector es la primera fila</h2>`,
    `<div class="phones">${phone({ who: "(a) Visitante", label: "Abierto", body: `${P({ viewer: "visitor", p: "m4", open: true })}${boardPhone("m4")}` })}${phone({ who: "(b) Candidato", label: "Abierto", body: `${P({ viewer: "candidate", p: "m5", open: true })}${boardPhone("m5")}` })}${phone({ who: "(c) Reclutadora", label: "Abierto · oscuro", dark: true, body: `${P({ viewer: "recruiter", p: "m6", open: true, dark: true })}${boardPhone("m6", { own: true })}` })}</div>`,
    `<h2 class="row-title">Teléfono 390 · «Ingresar ▾», sin vacantes y final de la página</h2>`,
    `<div class="phones" style="align-items:start">${phone({ who: "(a) Visitante", label: "«Ingresar ▾» abierto", body: `${P({ viewer: "visitor", p: "m7", signinOpen: true })}${boardPhone("m7")}` })}${phone({ who: "(a) Visitante", label: "Sin vacantes · página completa", tall: true, body: `${P({ viewer: "visitor", p: "m8" })}${boardPhone("m8", { empty: true })}${footer("m8")}` })}${phone({ who: "(b) Candidato", label: "Al final del listado · pie", tall: true, body: `${P({ viewer: "candidate", p: "m9" })}${phoneEnd("m9")}` })}</div>`,
  ];
  return page({
    title, css,
    intro: intro({
      n: "04", title: "Barra conectada",
      lead: "La bolsa deja de ser una isla. Arriba, la barra de peopleflow.tech con las mismas etiquetas y el mismo orden, más el selector «Busco empleo | Quiero contratar» que la gente ya conoce de Get on Board. Abajo, el mismo pie del sitio. En medio, la bolsa que ya te gusta, sin cambios: hero, búsqueda, filtros y tarjetas. La vacante se ve igual para todos; solo cambia el grupo de la derecha.",
      viewers: [
        ["Visitante", "Logo (→ peopleflow.tech) · Para empresas · Busca empleo ▾ · Vacantes · [Busco empleo | Quiero contratar] · Ingresar ▾ · tema · Crear cuenta (contorno)."],
        ["Candidato con sesión", "La misma navegación y el mismo selector · Mis postulaciones · Guardadas · avatar ▾ (Mi panel, Mi perfil, Mis CV, Configuración, Tema, Cerrar sesión)."],
        ["Reclutadora con sesión", "La misma navegación; «Quiero contratar» la lleva a su panel · Mi panel · avatar ▾ (Mi panel, Vacantes de mi empresa, Publicar vacante, Configuración, Tema, Cerrar sesión). «Editar» en sus tarjetas, como hoy."],
        ["Teléfono 390", "Logo · Ingresar ▾ · Menú (visitante) o avatar + menú (con sesión). Al abrir, el selector es la primera fila y después va la navegación del sitio en el mismo orden. Debajo de 1280 px la barra de escritorio se pliega igual que la del sitio."],
      ],
      why: [
        ["L12: «se ve muy vacía la página… en getonbard aparece “quiero contratar”… es como que está “conectado” con todo lo demás… el usuario ya está acostumbrado». Por eso: la navegación y el pie del sitio, y el selector de Get on Board.", "L12 · research.md Q1 (Get on Board: Find a job / Hire talent)"],
        ["Mismas etiquetas, mismo orden y mismo grupo derecho que staging.peopleflow.tech: pasar del sitio a /vacantes se siente como cambiar de página, no de producto.", "research.md Q4 · nngroup consistency-and-standards · WCAG 3.2.3 · GOV.UK service navigation"],
        ["Los destinos a la vista en escritorio; en 390, logo + una acción + menú, con el selector como primera fila del menú.", "research.md Q3 (nngroup hamburger-menus) · Q5 (97.2 % se conecta por teléfono)"],
        ["Para empresas, un enlace, nunca un modo: «Quiero contratar» es un destino como «Hire talent» u «OCC Empresas». La tarjeta y la vacante son idénticas para todos.", "research.md Q1, Q2, principio 1 · L1"],
        ["Un solo violeta sólido arriba: «Buscar». «Crear cuenta» va con contorno porque la cuenta se pide al postularte (S5), no al llegar.", "research.md Q3 (nngroup login-walls, baymard delayed account creation) · system.md «Presupuesto de color» 2"],
      ],
      cost: "Dos enlaces con el mismo destino («Para empresas» y «Quiero contratar» para el visitante; «Quiero contratar» y «Mi panel» para la reclutadora), una barra que necesita 1280 px antes de plegarse, y unos 420 px más de pie al final de cada página.",
    }),
    body: [...desktop, ...phones].join("\n"),
  });
}
