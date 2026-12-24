/* 02 · Barra de app compacta: one full-width 64 px bar, the app's own header language, no marketing nav. */
import { EMPLOYER as E, ic, nextId, boardDesktop, boardPhone, detailTop, frame, phone, intro, page } from "./shared.mjs";

export const file = "02-barra-de-app-compacta.html";
export const title = "02 · Barra de app compacta";

const css = `
.appbar{position:sticky;top:0;z-index:40;height:64px;border-bottom:1px solid var(--border);background:color-mix(in srgb,var(--background) 94%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.appbar .in{position:relative;max-width:1280px;height:100%;margin:0 auto;padding:0 24px;display:flex;align-items:center;gap:8px}
.appbar .brand{display:inline-flex;align-items:center;min-height:40px}
.appbar .bsep{width:1px;height:16px;margin:0 8px;background:var(--border)}
.appbar .here{font-size:15px;font-weight:500;color:var(--foreground);white-space:nowrap}
.appbar .crumbs{display:flex;align-items:center;gap:8px;font-size:15px;color:var(--muted-foreground);min-width:0}
.appbar .crumbs a{min-height:40px;display:inline-flex;align-items:center}
.appbar .crumbs a:hover{color:var(--foreground)}
.appbar .crumbs [aria-current]{color:var(--foreground);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.appbar .end{margin-left:auto;display:flex;align-items:center;gap:8px}
.appbar .tlink{display:inline-flex;align-items:center;min-height:40px;padding:0 8px;border-radius:10px;font-size:14px;color:var(--muted-foreground);text-decoration:underline;text-underline-offset:4px;text-decoration-color:color-mix(in srgb,var(--muted-foreground) 45%,transparent)}
.appbar .tlink:hover{color:var(--foreground)}
.appbar .theme{border:1px solid var(--border);border-radius:18px;background:var(--background)}
.acct{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 6px 0 4px;border:0;border-radius:18px;background:none}
.acct:hover{background:var(--muted)}
.acct .chev{width:14px;height:14px;color:var(--muted-foreground)}
.dd{position:relative}
.viewas-pop{top:calc(100% + 10px);left:0}
.acct-panel{top:calc(100% + 10px);right:0;width:272px}
.state-cap{max-width:1280px;margin:0 auto;padding:0 24px 8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground)}
.ph .appbar{position:relative;height:56px}
.ph .appbar .in{padding:0 8px 0 16px;gap:4px}
.ph .appbar .bsep{margin:0 6px}
.ph .appbar .btn{min-height:44px}
.ph .icon-btn{width:44px;height:44px}
.sheet{position:absolute;left:8px;right:8px;bottom:8px;z-index:60;display:grid;gap:8px;padding:8px 16px 16px;border-radius:18px;background:var(--popover);border:1px solid color-mix(in srgb,var(--border) 60%,transparent);box-shadow:var(--shadow-lg)}
.sheet[hidden],.scrim[hidden]{display:none}
.sheet .grab{justify-self:center;width:36px;height:4px;border-radius:999px;background:var(--border)}
.sheet .sh{display:flex;align-items:center;justify-content:space-between;min-height:44px}
.sheet .sh h2{font-size:16px;font-weight:500}
.sheet .btn{min-height:48px;width:100%}
.sheet .row{display:flex;align-items:center;gap:12px;min-height:48px;padding:0 4px;border:0;border-radius:14px;background:none;width:100%;font-size:15px;text-align:left}
.sheet .row .i{color:var(--muted-foreground)}
.sheet .row:hover{background:var(--muted)}
.sheet .who{display:flex;align-items:center;gap:12px;padding:4px 4px 8px;border-bottom:1px solid var(--border)}
.sheet .who b{display:block;font-size:15px;font-weight:600}
.sheet .who small{display:block;font-size:13px;color:var(--muted-foreground)}
.sheet .note{font-size:13px;line-height:19px;color:var(--muted-foreground);padding:0 4px}
`;

const logo = `<a class="brand" href="#" aria-label="PeopleFlow, ir al sitio"><span class="wordmark" aria-hidden="true">people<em>flow</em></span></a>`;
const themeBtn = dark => `<button type="button" class="icon-btn theme" aria-label="Cambiar tema">${ic(dark ? "sun" : "moon")}</button>`;

function viewAs(open) {
  const id = nextId("va");
  return `<div class="dd" data-pop-root><button type="button" class="viewas" data-disclosure aria-expanded="${open}" aria-controls="${id}">${ic("eye")}Vista de candidato</button>
  <div class="pop viewas-pop" id="${id}" role="note"${open ? "" : " hidden"}><b>Así ven la bolsa quienes buscan empleo</b>Tus vacantes publicadas aparecen aquí con el mismo formato. Para editarlas, vuelve a tu panel.</div></div>`;
}

function end({ role, open, dark }) {
  if (role === "loading") return `<span class="skel" style="width:40px;height:40px" aria-hidden="true"></span><span class="skel" style="width:120px;height:40px" aria-hidden="true"></span><span class="skel" style="width:116px;height:40px" aria-hidden="true"></span><span class="sr-only" role="status">Cargando cuenta</span>`;
  if (role === "employer") {
    const id = nextId("acct");
    return `${themeBtn(dark)}<a class="btn btn-outline" href="#">${ic("dash")}Volver a mi panel</a>
    <div class="dd" data-pop-root><button type="button" class="acct" data-disclosure aria-expanded="${open === "account"}" aria-controls="${id}" aria-label="Cuenta de ${E.name}"><span class="avatar" aria-hidden="true">${E.ini}</span>${ic("down", "chev")}</button>
      <div class="menu acct-panel" id="${id}"${open === "account" ? "" : " hidden"}>
        <div class="who"><span class="avatar lg" aria-hidden="true">${E.ini}</span><span><b>${E.name}</b><small>Empresa · ${E.company}</small></span></div>
        <div class="sep" role="separator"></div>
        <a class="mi" href="#">${ic("case")}Vacantes de mi empresa</a><a class="mi" href="#">${ic("settings")}Configuración</a>
        <div class="sep" role="separator"></div>
        <button type="button" class="mi" style="border:0;background:none;width:100%;text-align:left">${ic("logout")}Cerrar sesión</button>
      </div></div>`;
  }
  if (role === "pending") return `${themeBtn(dark)}<a class="btn btn-primary" href="#">Completa tu cuenta</a>`;
  return `<a class="tlink" href="#">¿Eres empresa?</a>${themeBtn(dark)}<a class="btn btn-outline" href="#">Iniciar sesión</a><a class="btn btn-primary" href="#">Crear cuenta</a>`;
}

export function header({ role = "visitor", open = null, dark = false, detail = false } = {}) {
  const where = detail
    ? `<nav class="crumbs" aria-label="Ruta de navegación"><a href="#">Vacantes</a><span aria-hidden="true">/</span><span aria-current="page">Analista de Nómina</span></nav>`
    : `<span class="here" aria-current="page">Bolsa de trabajo</span>`;
  const mode = role === "employer" ? `<span class="bsep" aria-hidden="true"></span>${viewAs(open === "viewas")}` : "";
  return `<header class="appbar"><div class="in">${logo}<span class="bsep" aria-hidden="true"></span>${where}${mode}<div class="end">${end({ role, open, dark })}</div></div></header>`;
}

function phoneHeader({ role, open, dark, p }) {
  const id = `${p}-sh`;
  if (role === "employer") {
    return `<header class="appbar" data-pop-root><div class="in">${logo}<span class="bsep" aria-hidden="true"></span><span class="viewas">${ic("eye")}Vista de candidato</span>
      <div class="end"><button type="button" class="acct" style="min-height:44px" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Cuenta de ${E.name}"><span class="avatar" aria-hidden="true">${E.ini}</span>${ic("down", "chev")}</button></div></div></header>
      <div class="scrim"${open ? "" : " hidden"}></div>
      <div class="sheet" id="${id}" role="dialog" aria-modal="true" aria-labelledby="${p}-sht"${open ? "" : " hidden"}><span class="grab" aria-hidden="true"></span>
        <div class="sh"><h2 id="${p}-sht">Tu cuenta</h2><button type="button" class="icon-btn" data-close aria-label="Cerrar">${ic("x")}</button></div>
        <div class="who"><span class="avatar lg" aria-hidden="true">${E.ini}</span><span><b>${E.name}</b><small>Empresa · ${E.company}</small></span></div>
        <p class="note" id="${p}-vn">Ves la bolsa como la ven quienes buscan empleo. Tus vacantes publicadas aparecen aquí.</p>
        <a class="btn btn-outline" href="#">${ic("dash")}Volver a mi panel</a>
        <a class="row" href="#">${ic("case")}Vacantes de mi empresa</a>
        <button type="button" class="row">${ic(dark ? "sun" : "moon")}Cambiar tema</button>
        <button type="button" class="row">${ic("logout")}Cerrar sesión</button>
      </div>`;
  }
  return `<header class="appbar" data-pop-root><div class="in">${logo}<div class="end"><a class="btn btn-outline" href="#">Ingresar</a><button type="button" class="icon-btn" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Menú">${ic("menu")}</button></div></div></header>
    <div class="scrim"${open ? "" : " hidden"}></div>
    <div class="sheet" id="${id}" role="dialog" aria-modal="true" aria-labelledby="${p}-sht"${open ? "" : " hidden"}><span class="grab" aria-hidden="true"></span>
      <div class="sh"><h2 id="${p}-sht">Menú</h2><button type="button" class="icon-btn" data-close aria-label="Cerrar">${ic("x")}</button></div>
      <a class="btn btn-primary" href="#">Crear cuenta</a>
      <a class="btn btn-outline" href="#">Iniciar sesión</a>
      <a class="row" href="#">${ic("case")}¿Eres empresa? Ingresa como empresa</a>
      <a class="row" href="#">${ic("upload")}Deja tu CV sin registro</a>
      <button type="button" class="row">${ic(dark ? "sun" : "moon")}Cambiar tema</button>
    </div>`;
}

const phonePage = (p, { role, open = false, dark = false, empty = false }) => `${phoneHeader({ role, open, dark, p })}${boardPhone(p, { empty })}`;

export function build() {
  const states = ["loading", "visitor", "pending", "employer"].map(r => `<p class="state-cap">${{ loading: "Cargando sesión · el espacio se reserva, sin saltos", visitor: "Visitante", pending: "Sesión sin cuenta de candidato completa", employer: "Empresa o reclutador con sesión" }[r]}</p>${header({ role: r })}`).join(`<div style="height:20px"></div>`);
  const body = [
    frame({ tag: "1440 · claro", label: "Empresa con sesión · resultados · «Vista de candidato» abierta", note: "Una sola barra de 64 px a todo el ancho, como la cabecera de la app, alineada con el contenido (1280). Después del logo, el lugar («Bolsa de trabajo») y, para la empresa, la insignia «Vista de candidato» que explica el modo al tocarla. A la derecha: tema, «Volver a mi panel» (contorno) y el menú de cuenta. Ningún violeta nuevo: el único sólido sigue siendo «Buscar».", body: `${header({ role: "employer", open: "viewas" })}${boardDesktop("d2a")}` }),
    frame({ tag: "1440 · claro", label: "Visitante · todavía sin vacantes", note: "«¿Eres empresa?» (→ /empresa/login), tema, «Iniciar sesión» y «Crear cuenta». El logo y «Ir al inicio» del estado vacío llevan a peopleflow.tech.", body: `${header({ role: "visitor" })}${boardDesktop("d2b", { empty: true })}` }),
    frame({ tag: "1440 · oscuro", label: "Empresa con sesión · resultados · menú de cuenta abierto", dark: true, height: 1160, body: `${header({ role: "employer", open: "account", dark: true })}${boardDesktop("d2c")}` }),
    frame({ tag: "1440 · oscuro", label: "Visitante · todavía sin vacantes", dark: true, body: `${header({ role: "visitor", dark: true })}${boardDesktop("d2d", { empty: true })}` }),
    frame({ tag: "1440 · claro", label: "Detalle /vacantes/[id] · visitante", note: "La ruta vive en la barra, en el lugar de «Bolsa de trabajo»: «Vacantes / Analista de Nómina». El contenido arranca con la tarjeta.", height: 520, body: `${header({ role: "visitor", detail: true })}${detailTop("d2e", { crumb: false })}` }),
    frame({ tag: "1440 · claro", label: "Lado derecho de la barra por estado de sesión", note: "Un candidato con sesión conserva su barra lateral de hoy (fuera de este diseño).", body: `<div style="padding:16px 0 24px">${states}</div>` }),
    `<h2 class="row-title">Teléfono 390 · visitante</h2>`,
    `<div class="phones">${phone({ label: "Cerrado · claro", body: phonePage("m2a", { role: "visitor" }) })}${phone({ label: "Menú abierto · claro (hoja inferior)", body: phonePage("m2b", { role: "visitor", open: true }) })}${phone({ label: "Sin vacantes · oscuro", dark: true, body: phonePage("m2c", { role: "visitor", dark: true, empty: true }) })}</div>`,
    `<h2 class="row-title">Teléfono 390 · empresa con sesión</h2>`,
    `<div class="phones">${phone({ label: "Cerrado · claro", body: phonePage("m2d", { role: "employer" }) })}${phone({ label: "Cuenta abierta · claro (hoja inferior)", body: phonePage("m2e", { role: "employer", open: true }) })}${phone({ label: "Cuenta abierta · oscuro", dark: true, body: phonePage("m2f", { role: "employer", open: true, dark: true }) })}</div>`,
  ].join("\n");
  return page({
    title, css, body,
    intro: intro({
      n: "02", title: "Barra de app compacta",
      why: "La bolsa se siente parte de la app: una barra delgada a todo el ancho con logo, el lugar y las acciones de tu sesión, en el lenguaje de la cabecera que ya existe. Lo más barato de construir y lo que menos compite con el buscador.",
      tradeoff: "Limpia, densa y sin violeta nuevo (la empresa sale con un botón de contorno; el visitante tiene un solo sólido, «Crear cuenta»). A cambio, la continuidad con peopleflow.tech es solo de logo, colores y tipografía: no repite el menú del sitio, así que quien llega desde «Ver vacantes» no ve «Para empresas / Busca empleo».",
      specs: [["Visitante", "Bolsa de trabajo · ¿Eres empresa? · tema · «Iniciar sesión» · «Crear cuenta»"], ["Empresa", "Bolsa de trabajo · «Vista de candidato» · tema · «Volver a mi panel» · cuenta"], ["Teléfono", "Logo + «Ingresar» + menú en hoja inferior; la empresa toca su avatar y ve su hoja de cuenta"], ["Scroll", "Barra fija de 64 px en escritorio; la barra de filtros se pega debajo. En teléfono se va con el scroll"]],
    }),
  });
}
