/* 03 · Franja de vista previa: one public header for everyone (what a candidate sees) + a thin preview strip for the employer. */
import { EMPLOYER as E, ic, nextId, boardDesktop, boardPhone, detailTop, frame, phone, intro, page } from "./shared.mjs";

export const file = "03-franja-de-vista-previa.html";
export const title = "03 · Franja de vista previa";

const css = `
.pv{border-bottom:1px solid var(--border);background:var(--muted)}
.pv .in{max-width:1280px;margin:0 auto;padding:0 24px;min-height:40px;display:flex;align-items:center;gap:8px;font-size:13px}
.pv .i{width:15px;height:15px;color:var(--muted-foreground)}
.pv b{font-weight:600}
.pv .txt{color:var(--muted-foreground)}
.pv .back{margin-left:auto;display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 10px;border-radius:10px;font-weight:600;color:var(--foreground)}
.pv .back:hover{background:color-mix(in srgb,var(--foreground) 6%,transparent)}
.pv .back .i{color:var(--foreground)}
.pub .in{position:relative;max-width:1280px;margin:0 auto;padding:0 24px;height:72px;display:flex;align-items:center;gap:8px}
.pub .brand{display:inline-flex;align-items:center;min-height:40px;margin-right:24px}
.pub nav ul{display:flex;align-items:center;gap:4px}
.pub .nl{display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border-radius:12px;font-size:15px;font-weight:500;color:var(--muted-foreground)}
.pub .nl:hover{color:var(--foreground);background:var(--muted)}
.pub .nl[aria-current="page"]{color:var(--foreground);font-weight:600;background:var(--muted)}
.pub .end{margin-left:auto;display:flex;align-items:center;gap:8px}
.pub .ghostdd{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 12px;border:0;border-radius:18px;background:none;font-size:14px;font-weight:500}
.pub .ghostdd:hover{background:var(--muted)}
.pub .ghostdd .chev{width:14px;height:14px;color:var(--muted-foreground)}
.acct{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 6px 0 4px;border:0;border-radius:18px;background:none}
.acct:hover{background:var(--muted)}
.acct .chev{width:14px;height:14px;color:var(--muted-foreground)}
.dd{position:relative}
.signin-panel{top:calc(100% + 8px);right:0;width:220px}
.acct-panel{top:calc(100% + 8px);right:0;width:272px}
.state-cap{max-width:1280px;margin:0 auto;padding:0 24px 8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground)}
.ph .pv .in{padding:0 4px 0 16px;min-height:44px}
.ph .pv .back{min-height:44px}
.ph .pub .in{height:60px;padding:0 8px 0 16px;gap:4px}
.ph .pub .brand{margin-right:auto}
.ph .pub .btn{min-height:44px}
.ph .icon-btn{width:44px;height:44px}
.dropm{position:absolute;left:0;right:0;z-index:60;display:grid;gap:4px;padding:8px 16px 16px;border-bottom:1px solid var(--border);background:var(--background);box-shadow:0 24px 48px -28px rgb(0 0 0 / .55)}
.dropm[hidden],.scrim[hidden]{display:none}
.dropm .row{display:flex;align-items:center;gap:12px;min-height:48px;padding:0 8px;border:0;border-radius:14px;background:none;width:100%;font-size:16px;text-align:left}
.dropm .row .i{color:var(--muted-foreground)}
.dropm .row[aria-current="page"]{background:var(--muted);font-weight:600}
.dropm .row:hover{background:var(--muted)}
.dropm .grp{margin:8px 8px 2px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground)}
.dropm .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dropm .btn{min-height:48px;width:100%}
.dropm .cap{padding:0 8px;font-size:13px;color:var(--muted-foreground)}
.dropm .who{display:flex;align-items:center;gap:12px;padding:8px}
.dropm .who b{display:block;font-size:15px;font-weight:600}
.dropm .who small{display:block;font-size:13px;color:var(--muted-foreground)}
.dropm hr{border:0;border-top:1px solid var(--border);margin:4px 0}
`;

const logo = `<a class="brand" href="#" aria-label="PeopleFlow, ir al sitio"><span class="wordmark" aria-hidden="true">people<em>flow</em></span></a>`;
const themeBtn = dark => `<button type="button" class="icon-btn" aria-label="Cambiar tema">${ic(dark ? "sun" : "moon")}</button>`;
const nav = `<nav aria-label="Principal"><ul><li><a class="nl" href="#" aria-current="page">Vacantes</a></li><li><a class="nl" href="#">Para empresas</a></li></ul></nav>`;

export const strip = (phone = false) => `<aside class="pv" aria-label="Modo vista de candidato"><div class="in">${ic("eye")}<b>Vista de candidato</b>${phone ? "" : `<span class="txt">· Así ven la bolsa de trabajo quienes buscan empleo; tus vacantes publicadas aparecen aquí.</span>`}<a class="back" href="#">${ic("back")}Volver a mi panel</a></div></aside>`;

function end({ role, open, dark }) {
  if (role === "loading") return `${themeBtn(dark)}<span class="skel" style="width:132px;height:40px" aria-hidden="true"></span><span class="skel" style="width:128px;height:40px" aria-hidden="true"></span><span class="sr-only" role="status">Cargando cuenta</span>`;
  if (role === "employer") {
    const id = nextId("acct");
    return `${themeBtn(dark)}<div class="dd" data-pop-root><button type="button" class="acct" data-disclosure aria-expanded="${open === "account"}" aria-controls="${id}" aria-label="Cuenta de ${E.name}"><span class="avatar" aria-hidden="true">${E.ini}</span>${ic("down", "chev")}</button>
      <div class="menu acct-panel" id="${id}"${open === "account" ? "" : " hidden"}>
        <div class="who"><span class="avatar lg" aria-hidden="true">${E.ini}</span><span><b>${E.name}</b><small>Empresa · ${E.company}</small></span></div>
        <div class="sep" role="separator"></div>
        <a class="mi" href="#">${ic("dash")}Mi panel</a><a class="mi" href="#">${ic("case")}Vacantes de mi empresa</a><a class="mi" href="#">${ic("settings")}Configuración</a>
        <div class="sep" role="separator"></div>
        <button type="button" class="mi" style="border:0;background:none;width:100%;text-align:left">${ic("logout")}Cerrar sesión</button>
      </div></div>`;
  }
  if (role === "pending") return `${themeBtn(dark)}<a class="btn btn-outline" href="#">Completa tu cuenta</a>`;
  const id = nextId("in");
  return `${themeBtn(dark)}<div class="dd" data-pop-root><button type="button" class="ghostdd" data-disclosure aria-expanded="${open === "signin"}" aria-controls="${id}">Iniciar sesión${ic("down", "chev")}</button>
    <div class="menu signin-panel" id="${id}"${open === "signin" ? "" : " hidden"}><p class="grp">Ingresar como</p><a class="mi" href="#">${ic("user")}Candidato</a><a class="mi" href="#">${ic("case")}Empresa</a></div></div>
    <a class="btn btn-outline" href="#">${ic("upload")}Sube tu CV</a>`;
}

export function header({ role = "visitor", open = null, dark = false } = {}) {
  return `${role === "employer" ? strip() : ""}<header class="pub"><div class="in">${logo}${nav}<div class="end">${end({ role, open, dark })}</div></div></header>`;
}

function phoneHeader({ role, open, dark, p }) {
  const id = `${p}-dm`;
  const menuBtn = `<button type="button" class="icon-btn" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Menú">${ic(open ? "x" : "menu")}</button>`;
  if (role === "employer") {
    return `${strip(true)}<header class="pub" data-pop-root style="position:relative"><div class="in">${logo}<span class="avatar" aria-hidden="true">${E.ini}</span>${menuBtn}</div>
      <div class="dropm" id="${id}" style="top:60px"${open ? "" : " hidden"}>
        <div class="who"><span class="avatar lg" aria-hidden="true">${E.ini}</span><span><b>${E.name}</b><small>Empresa · ${E.company}</small></span></div><hr>
        <a class="row" href="#" aria-current="page">${ic("search")}Vacantes</a>
        <a class="row" href="#">${ic("case")}Vacantes de mi empresa</a>
        <button type="button" class="row">${ic(dark ? "sun" : "moon")}Cambiar tema</button>
        <button type="button" class="row">${ic("logout")}Cerrar sesión</button>
      </div></header><div class="scrim" style="top:104px"${open ? "" : " hidden"}></div>`;
  }
  return `<header class="pub" data-pop-root style="position:relative"><div class="in">${logo}<a class="btn btn-outline" href="#">${ic("upload")}Sube tu CV</a>${menuBtn}</div>
    <div class="dropm" id="${id}" style="top:60px"${open ? "" : " hidden"}>
      <a class="row" href="#" aria-current="page">${ic("search")}Vacantes</a>
      <a class="row" href="#">${ic("case")}Para empresas</a><hr>
      <p class="grp" id="${p}-g">Iniciar sesión</p>
      <div class="two" role="group" aria-labelledby="${p}-g"><a class="btn btn-outline" href="#">Candidato</a><a class="btn btn-outline" href="#">Empresa</a></div>
      <p class="cap" style="margin-top:8px">«Sube tu CV» es Talento PeopleFlow: sin registro, te contactan cuando haya una vacante para tu perfil.</p><hr>
      <button type="button" class="row">${ic(dark ? "sun" : "moon")}Cambiar tema</button>
    </div></header><div class="scrim" style="top:60px"${open ? "" : " hidden"}></div>`;
}

const phonePage = (p, { role, open = false, dark = false, empty = false }) => `${phoneHeader({ role, open, dark, p })}${boardPhone(p, { empty })}`;

export function build() {
  const states = ["loading", "visitor", "pending", "employer"].map(r => `<p class="state-cap">${{ loading: "Cargando sesión · el espacio se reserva, sin saltos", visitor: "Visitante", pending: "Sesión sin cuenta de candidato completa", employer: "Empresa o reclutador con sesión (franja + avatar)" }[r]}</p>${header({ role: r })}`).join(`<div style="height:24px"></div>`);
  const body = [
    frame({ tag: "1440 · claro", label: "Empresa con sesión · resultados · menú de cuenta abierto", note: "Todos ven el mismo encabezado público (logo, «Vacantes» y «Para empresas»); la empresa ve además una franja neutra de 40 px arriba: «Vista de candidato · …» y «← Volver a mi panel». Así ve exactamente lo que verá su candidato, con la salida siempre a la vista. Ni la franja ni el encabezado quedan fijos: al bajar, solo se pega la barra de filtros, como hoy.", body: `${header({ role: "employer", open: "account" })}${boardDesktop("d3a")}` }),
    frame({ tag: "1440 · claro", label: "Visitante · todavía sin vacantes · «Iniciar sesión ▾» abierto", note: "A la derecha: tema, «Iniciar sesión ▾» (Candidato / Empresa) y «Sube tu CV» (Talento PeopleFlow, sin registro) en contorno. El encabezado no usa violeta: el sólido de la página sigue siendo «Buscar». El logo y «Ir al inicio» llevan a peopleflow.tech.", body: `${header({ role: "visitor", open: "signin" })}${boardDesktop("d3b", { empty: true })}` }),
    frame({ tag: "1440 · oscuro", label: "Empresa con sesión · resultados", dark: true, height: 1180, body: `${header({ role: "employer", dark: true })}${boardDesktop("d3c")}` }),
    frame({ tag: "1440 · oscuro", label: "Visitante · todavía sin vacantes", dark: true, body: `${header({ role: "visitor", dark: true })}${boardDesktop("d3d", { empty: true })}` }),
    frame({ tag: "1440 · claro", label: "Detalle /vacantes/[id] · empresa con sesión", note: "La franja acompaña a la empresa también en el detalle; la ruta «← Vacantes / Analista de Nómina» baja al contenido.", height: 640, body: `${header({ role: "employer" })}${detailTop("d3e")}` }),
    frame({ tag: "1440 · claro", label: "Encabezado por estado de sesión", note: "Un candidato con sesión conserva su barra lateral de hoy (fuera de este diseño).", body: `<div style="padding:16px 0 24px">${states}</div>` }),
    `<h2 class="row-title">Teléfono 390 · visitante</h2>`,
    `<div class="phones">${phone({ label: "Cerrado · claro", body: phonePage("m3a", { role: "visitor" }) })}${phone({ label: "Menú abierto · claro (panel bajo el encabezado)", body: phonePage("m3b", { role: "visitor", open: true }) })}${phone({ label: "Sin vacantes · oscuro", dark: true, body: phonePage("m3c", { role: "visitor", dark: true, empty: true }) })}</div>`,
    `<h2 class="row-title">Teléfono 390 · empresa con sesión</h2>`,
    `<div class="phones">${phone({ label: "Cerrado · claro (franja corta arriba)", body: phonePage("m3d", { role: "employer" }) })}${phone({ label: "Menú abierto · claro", body: phonePage("m3e", { role: "employer", open: true }) })}${phone({ label: "Cerrado · oscuro", dark: true, body: phonePage("m3f", { role: "employer", dark: true }) })}</div>`,
  ].join("\n");
  return page({
    title, css, body,
    intro: intro({
      n: "03", title: "Franja de vista previa",
      why: "Separa los dos trabajos: el encabezado es el de un sitio público, idéntico para todos, y el modo de la empresa vive en una franja propia, como la vista previa de una tienda o un CMS. La empresa ve lo mismo que su candidato y siempre sabe cómo volver.",
      tradeoff: "La vista de candidato más fiel y la salida más clara («← Volver a mi panel» siempre visible). A cambio, la empresa tiene dos bandas arriba (40 + 72 px) y ninguna queda fija, así que al bajar la salida está a un scroll de distancia; y «Sube tu CV» abre un segundo camino (Talento, sin registro) junto al registro de la app.",
      specs: [["Visitante", "Vacantes · Para empresas · tema · «Iniciar sesión ▾» · «Sube tu CV»"], ["Empresa", "Franja «Vista de candidato · … · ← Volver a mi panel» + el mismo encabezado con su avatar"], ["Teléfono", "Logo, «Sube tu CV» y menú (panel bajo el encabezado); la empresa conserva la franja corta"], ["Scroll", "Nada fijo arriba; se pega la barra de filtros (escritorio) o de búsqueda (teléfono) como hoy"]],
    }),
  });
}
