/* 01 · Cápsula del sitio de marketing: the marketing Header.astro capsule carried into the board. */
import { EMPLOYER as E, ic, nextId, boardDesktop, boardPhone, detailTop, frame, phone, intro, page } from "./shared.mjs";

export const file = "01-capsula-del-sitio.html";
export const title = "01 · Cápsula del sitio";

const css = `
.cap-wrap{position:sticky;top:0;z-index:40;padding:16px 24px 0}
.capsule{position:relative;max-width:1232px;margin:0 auto;display:flex;align-items:center;gap:6px;min-height:60px;padding:8px 8px 8px 20px;border:1px solid color-mix(in srgb,var(--border) 85%,transparent);border-radius:18px;background:color-mix(in srgb,var(--card) 94%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);box-shadow:inset 0 1px 0 rgb(var(--overlay) / .04),0 10px 30px -24px rgb(0 0 0 / .7)}
.capsule .brand{display:inline-flex;align-items:center;min-height:40px;margin-right:20px}
.capsule .nav{display:flex;align-items:center;gap:2px;margin-right:auto}
.dd{position:relative}
.nav-item{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border:0;border-radius:12px;background:none;font:500 15px/1 var(--font-sans);color:var(--muted-foreground);white-space:nowrap}
.nav-item:hover{color:var(--foreground);background:rgb(var(--overlay) / .05)}
.nav-item[aria-current="page"],.nav-item[data-current]{color:var(--foreground);background:rgb(var(--overlay) / .06);font-weight:600}
.nav-item .chev{width:14px;height:14px}
.here{font:600 10px/1 var(--font-mono);letter-spacing:.08em;text-transform:uppercase;color:var(--muted-foreground)}
.cbtn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 16px;border-radius:12px;border:1px solid transparent;font:600 14px/1.2 var(--font-sans);white-space:nowrap}
.cbtn.primary{background:var(--brand-solid);color:var(--brand-solid-fg)}
.cbtn.primary:hover{background:color-mix(in srgb,var(--primary) 85%,var(--background))}
.acct{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 6px 0 4px;border:0;border-radius:12px;background:none}
.acct:hover{background:rgb(var(--overlay) / .05)}
.acct .chev{width:14px;height:14px;color:var(--muted-foreground)}
.capsule .va-root{margin-right:auto}
.jobs-panel{top:calc(100% + 12px);left:-8px;width:340px}
.signin-panel{top:calc(100% + 12px);right:0;width:200px}
.acct-panel{top:calc(100% + 12px);right:0;width:272px}
.viewas-pop{top:calc(100% + 12px);left:0}
.state-cap{max-width:1232px;margin:0 auto 8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground)}
.ph .cap-wrap{padding:12px 12px 0;position:relative}
.ph .capsule{padding:8px 8px 8px 16px;gap:4px}
.ph .capsule .brand{margin-right:auto}
.ph .capsule .viewas{margin-right:0}
.ph .icon-btn{width:44px;height:44px}
.m-menu{position:absolute;top:84px;left:12px;right:12px;z-index:60;max-height:740px;overflow-y:auto;padding:12px;display:grid;gap:10px;border-radius:18px;border:1px solid var(--border);background:color-mix(in srgb,var(--background) 97%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:0 24px 48px -28px rgb(0 0 0 / .55)}
.m-menu[hidden]{display:none}
.m-opt{display:flex;align-items:center;gap:12px;min-height:64px;padding:14px;border-radius:16px;border:1px solid var(--border);background:color-mix(in srgb,var(--card) 70%,transparent)}
.m-opt[aria-current="page"]{border-color:color-mix(in oklab,var(--muted-foreground) 55%,var(--card));background:var(--muted)}
.m-opt b{display:block;font-size:17px;font-weight:650;letter-spacing:-.015em}
.m-opt small{display:block;font-size:14px;line-height:1.4;color:var(--muted-foreground)}
.m-opt .chev2{margin-left:auto;color:var(--muted-foreground)}
.m-opt.row{min-height:52px;padding:0 14px}
.m-opt.row b{font-size:15px;font-weight:600}
.m-group{margin:10px 4px 2px;font:600 11px/1 var(--font-mono);letter-spacing:.2em;text-transform:uppercase;color:var(--muted-foreground)}
.m-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.m-two .cbtn{min-height:48px;border-color:var(--border);background:var(--card)}
.m-cta{min-height:52px !important;font-size:16px !important;margin-top:6px}
.m-who{display:flex;align-items:center;gap:12px;padding:6px 4px 4px}
.m-who b{display:block;font-size:16px;font-weight:600}
.m-who small{display:block;font-size:13px;color:var(--muted-foreground)}
.m-note{display:flex;gap:8px;padding:0 4px;font-size:13px;line-height:19px;color:var(--muted-foreground)}
.m-note .i{margin-top:2px}
`;

const themeBtn = dark => `<button type="button" class="icon-btn" aria-label="Cambiar tema">${ic(dark ? "sun" : "moon")}</button>`;
const logo = `<a class="brand" href="#" aria-label="PeopleFlow, ir al sitio"><span class="wordmark" aria-hidden="true">people<em>flow</em></span></a>`;

function viewAs(open) {
  const id = nextId("va");
  return `<div class="dd va-root" data-pop-root><button type="button" class="viewas" data-disclosure aria-expanded="${open}" aria-controls="${id}">${ic("eye")}Vista de candidato</button>
  <div class="pop viewas-pop" id="${id}" role="note"${open ? "" : " hidden"}><b>Así ven la bolsa quienes buscan empleo</b>Tus vacantes publicadas aparecen aquí con el mismo formato. Para editarlas, vuelve a tu panel.</div></div>`;
}

function rightSide({ role, open, dark }) {
  if (role === "loading") return `<span class="skel" style="width:88px;height:32px;border-radius:12px" aria-hidden="true"></span>${themeBtn(dark)}<span class="skel" style="width:132px;height:40px;border-radius:12px" aria-hidden="true"></span><span class="sr-only" role="status">Cargando cuenta</span>`;
  if (role === "employer") {
    const id = nextId("acct");
    return `${themeBtn(dark)}<a class="cbtn primary" href="#">${ic("dash")}Volver a mi panel</a>
    <div class="dd" data-pop-root><button type="button" class="acct" data-disclosure aria-expanded="${open === "account"}" aria-controls="${id}" aria-label="Cuenta de ${E.name}"><span class="avatar" aria-hidden="true">${E.ini}</span>${ic("down", "chev")}</button>
      <div class="menu acct-panel" id="${id}"${open === "account" ? "" : " hidden"}>
        <div class="who"><span class="avatar lg" aria-hidden="true">${E.ini}</span><span><b>${E.name}</b><small>Empresa · ${E.company}</small></span></div>
        <div class="sep" role="separator"></div>
        <a class="mi" href="#">${ic("dash")}Mi panel</a><a class="mi" href="#">${ic("case")}Vacantes de mi empresa</a><a class="mi" href="#">${ic("settings")}Configuración</a>
        <div class="sep" role="separator"></div>
        <button type="button" class="mi" style="border:0;background:none;width:100%;text-align:left">${ic("logout")}Cerrar sesión</button>
      </div></div>`;
  }
  if (role === "pending") return `${themeBtn(dark)}<a class="cbtn primary" href="#">Completa tu cuenta</a>`;
  const id = nextId("in");
  return `<div class="dd" data-pop-root><button type="button" class="nav-item" data-disclosure aria-expanded="${open === "signin"}" aria-controls="${id}">Ingresar${ic("down", "chev")}</button>
    <div class="menu signin-panel" id="${id}"${open === "signin" ? "" : " hidden"}><a class="opt" href="#"><b>Candidato</b></a><a class="opt" href="#"><b>Empresa</b></a></div></div>
    ${themeBtn(dark)}<a class="cbtn primary" href="#">Crear cuenta</a>`;
}

function siteNav(open) {
  const id = nextId("jobs");
  return `<nav class="nav" aria-label="Principal"><a class="nav-item" href="#">Para empresas</a>
  <div class="dd" data-pop-root><button type="button" class="nav-item" data-current data-disclosure aria-expanded="${open === "jobs"}" aria-controls="${id}">Busca empleo<span class="here">· Vacantes</span>${ic("down", "chev")}</button>
    <div class="menu jobs-panel" id="${id}"${open === "jobs" ? "" : " hidden"}>
      <a class="opt" href="#" aria-current="page"><b>Buscar empleo</b><small>Con registro: regístrate y postúlate a las vacantes que elijas.</small></a>
      <a class="opt" href="#"><b>Deja tu CV</b><small>Talento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil.</small></a>
    </div></div></nav>`;
}

export function header({ role = "visitor", open = null, dark = false } = {}) {
  const left = role === "employer" ? viewAs(open === "viewas") : role === "loading" ? `<span style="margin-right:auto"></span>` : siteNav(open);
  return `<header class="cap-wrap"><div class="capsule">${logo}${left}${rightSide({ role, open, dark })}</div></header>`;
}

function phoneHeader({ role, open, dark, p }) {
  const id = `${p}-mm`;
  const menuBtn = `<button type="button" class="icon-btn" data-disclosure aria-expanded="${!!open}" aria-controls="${id}" aria-label="Menú">${ic(open ? "x" : "menu")}</button>`;
  const inner = role === "employer"
    ? `${logo}<span class="viewas">${ic("eye")}Vista de candidato</span>${menuBtn}`
    : `${logo}${themeBtn(dark)}${menuBtn}`;
  const menu = role === "employer"
    ? `<nav class="m-menu" id="${id}" aria-label="Cuenta y navegación"${open ? "" : " hidden"}>
      <div class="m-who"><span class="avatar lg" aria-hidden="true">${E.ini}</span><span><b>${E.name}</b><small>Empresa · ${E.company}</small></span></div>
      <p class="m-note" id="${p}-vn">${ic("eye")}<span>Ves la bolsa como la ven quienes buscan empleo. Tus vacantes publicadas aparecen aquí.</span></p>
      <a class="m-opt row" href="#"><b>Vacantes de mi empresa</b><span class="chev2" aria-hidden="true">${ic("right")}</span></a>
      <button type="button" class="m-opt row" style="width:100%;text-align:left">${ic(dark ? "sun" : "moon")}<b>Cambiar tema</b></button>
      <button type="button" class="m-opt row" style="width:100%;text-align:left">${ic("logout")}<b>Cerrar sesión</b></button>
      <a class="cbtn primary m-cta" href="#">${ic("dash")}Volver a mi panel</a></nav>`
    : `<nav class="m-menu" id="${id}" aria-label="Principal (móvil)"${open ? "" : " hidden"}>
      <a class="m-opt" href="#"><span><b>Para empresas</b><small>Publica vacantes y gestiona tu pipeline</small></span><span class="chev2" aria-hidden="true">${ic("right")}</span></a>
      <p class="m-group" id="${p}-g1">Busca empleo</p>
      <ul style="display:grid;gap:10px" aria-labelledby="${p}-g1">
        <li><a class="m-opt" href="#" aria-current="page"><span><b>Buscar empleo</b><small>Estás aquí: vacantes con registro.</small></span><span class="chev2" aria-hidden="true">${ic("right")}</span></a></li>
        <li><a class="m-opt" href="#"><span><b>Deja tu CV</b><small>Talento PeopleFlow, sin registro.</small></span><span class="chev2" aria-hidden="true">${ic("right")}</span></a></li>
      </ul>
      <p class="m-group" id="${p}-g2">Ingresar</p>
      <ul class="m-two" aria-labelledby="${p}-g2"><li><a class="cbtn" style="width:100%" href="#">Candidato</a></li><li><a class="cbtn" style="width:100%" href="#">Empresa</a></li></ul>
      <a class="cbtn primary m-cta" href="#">Crear cuenta</a></nav>`;
  return `<header class="cap-wrap" data-pop-root><div class="capsule">${inner}</div>${menu}</header>`;
}

const deskPage = (p, h, opts) => `${h}${boardDesktop(p, opts)}`;
const phonePage = (p, { role, open = false, dark = false, empty = false }) => `${phoneHeader({ role, open, dark, p })}${boardPhone(p, { empty })}`;

export function build() {
  const states = ["loading", "visitor", "pending", "employer"].map(r => `<p class="state-cap">${{ loading: "Cargando sesión · el espacio se reserva, sin saltos", visitor: "Visitante", pending: "Sesión sin cuenta de candidato completa", employer: "Empresa o reclutador con sesión" }[r]}</p>${header({ role: r })}`).join(`<div style="height:20px"></div>`);
  const body = [
    frame({ tag: "1440 · claro", label: "Empresa con sesión · resultados · menú de cuenta abierto", note: "La cápsula es la del sitio (mismo radio, borde, fondo casi opaco y sombra neutra) y queda fija al hacer scroll; la barra de filtros se pega justo debajo (top 76 px). A la izquierda, el logo lleva al sitio y la insignia «Vista de candidato» explica el modo al tocarla. A la derecha: tema, «Volver a mi panel» (→ /empresa/dashboard) y el menú de cuenta.", body: deskPage("d1a", header({ role: "employer", open: "account" }), {}) }),
    frame({ tag: "1440 · claro", label: "Visitante · todavía sin vacantes · «Busca empleo ▾» abierto", note: "El mismo menú que en peopleflow.tech: «Para empresas» y «Busca empleo · VACANTES» (etiqueta neutra, sin violeta), «Ingresar ▾» (Candidato / Empresa) y un solo CTA violeta, «Crear cuenta». «Ir al inicio» del estado vacío lleva a peopleflow.tech, igual que el logo.", body: deskPage("d1b", header({ role: "visitor", open: "jobs" }), { empty: true }) }),
    frame({ tag: "1440 · oscuro", label: "Empresa con sesión · resultados · insignia «Vista de candidato» abierta", dark: true, height: 1180, body: deskPage("d1c", header({ role: "employer", open: "viewas", dark: true }), {}) }),
    frame({ tag: "1440 · oscuro", label: "Visitante · todavía sin vacantes · «Ingresar ▾» abierto", dark: true, body: deskPage("d1d", header({ role: "visitor", open: "signin", dark: true }), { empty: true }) }),
    frame({ tag: "1440 · claro", label: "Detalle /vacantes/[id] · visitante", note: "La misma cápsula; la ruta «← Vacantes / Analista de Nómina» baja al contenido (hoy vive en la barra superior de la app).", height: 600, body: `${header({ role: "visitor" })}${detailTop("d1e")}` }),
    frame({ tag: "1440 · claro", label: "Lado derecho de la cápsula por estado de sesión", note: "Un candidato con sesión conserva su barra lateral de hoy (fuera de este diseño).", body: `<div style="padding:8px 0 24px">${states}</div>` }),
    `<h2 class="row-title">Teléfono 390 · visitante</h2>`,
    `<div class="phones">${phone({ label: "Cerrado · claro", body: phonePage("m1a", { role: "visitor" }) })}${phone({ label: "Menú abierto · claro (igual que MobileMenu del sitio)", body: phonePage("m1b", { role: "visitor", open: true }) })}${phone({ label: "Sin vacantes · oscuro", dark: true, body: phonePage("m1c", { role: "visitor", dark: true, empty: true }) })}</div>`,
    `<h2 class="row-title">Teléfono 390 · empresa con sesión</h2>`,
    `<div class="phones">${phone({ label: "Cerrado · claro (la insignia queda visible)", body: phonePage("m1d", { role: "employer" }) })}${phone({ label: "Menú abierto · claro", body: phonePage("m1e", { role: "employer", open: true }) })}${phone({ label: "Menú abierto · oscuro", dark: true, body: phonePage("m1f", { role: "employer", open: true, dark: true }) })}</div>`,
  ].join("\n");
  return page({
    title, css, body,
    intro: intro({
      n: "01", title: "Cápsula del sitio",
      why: "Quien llega desde «Ver vacantes» en peopleflow.tech ve la misma cápsula flotante, con el mismo menú y el mismo CTA: no siente que cambió de sitio. La empresa ve en ese mismo lugar su modo y su salida.",
      tradeoff: "Máxima continuidad con el sitio y cero piezas nuevas que aprender. A cambio, la app hereda la cápsula de marketing (menú «Para empresas / Busca empleo» dentro del producto) y la cabecera fija ocupa 76 px más la barra de filtros pegada debajo.",
      specs: [["Visitante", "Para empresas · Busca empleo ▾ · Ingresar ▾ · tema · «Crear cuenta»"], ["Empresa", "«Vista de candidato» · tema · «Volver a mi panel» · menú de cuenta"], ["Teléfono", "Logo, tema y menú; el menú es el panel del sitio. La empresa ve la insignia y el menú con su cuenta"], ["Scroll", "Cápsula fija en escritorio; en teléfono se va y queda fija la barra de búsqueda de hoy"]],
    }),
  });
}
