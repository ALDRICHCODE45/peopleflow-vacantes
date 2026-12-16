/* Board header primitives shared by the three directions: logo, content links, account trigger, desktop menu, phone panel. */
import { ic, esc, acctItems, personOf, who } from "./shared.mjs";

export const css = `
.bbar{position:sticky;top:0;z-index:40;height:64px;border-bottom:1px solid var(--border);background:color-mix(in srgb,var(--background) 96%,transparent)}
.bbar .in{position:relative;max-width:1280px;height:100%;margin:0 auto;padding:0 24px;display:flex;align-items:center;gap:4px}
.brand{display:inline-flex;align-items:center;min-height:40px;margin-right:16px;border-radius:10px}
.bnav{display:flex;align-items:center;gap:2px}
.nl{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 12px;border-radius:12px;border:0;background:none;font-size:15px;font-weight:500;color:var(--muted-foreground);white-space:nowrap}
.nl:hover{color:var(--foreground);background:var(--muted)}
.nl[aria-current]{color:var(--foreground)}
.nl[aria-current]::after{content:"";position:absolute;left:12px;right:12px;bottom:-12px;height:2px;border-radius:2px;background:var(--foreground)}
.bend{margin-left:auto;display:flex;align-items:center;gap:6px}
.theme{border:1px solid var(--border);border-radius:14px;background:var(--background)}
.acct{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 8px 0 4px;border:0;border-radius:18px;background:none;font-size:14px;font-weight:500;color:var(--foreground)}
.acct:hover{background:var(--muted)}
.acct .chev{width:14px;height:14px;color:var(--muted-foreground)}
.acct-panel{top:58px;right:24px;width:288px}
.bsk{display:inline-block;height:40px;border-radius:18px;background:var(--muted)}
/* phone */
.ph .bbar{height:56px}
.ph .bbar .in{padding:0 8px 0 16px;gap:4px}
.ph .brand{margin-right:auto;min-height:44px}
.ph .crumb a{min-height:44px}
.ph .vc-cta .bar .btn{min-height:44px}
.ph .vc-cta .bar .btn-ic{width:44px}
.ph .nl{min-height:44px}
.ph .icon-btn{width:44px;height:44px}
.mtrig{display:inline-flex;align-items:center;gap:4px;min-height:44px;padding:0 6px 0 4px;border:0;border-radius:22px;background:none;color:var(--foreground)}
.mtrig:hover{background:var(--muted)}
.mtrig .i{width:20px;height:20px;color:var(--muted-foreground)}
.mpanel{position:absolute;top:64px;left:12px;right:12px;z-index:60;max-height:calc(100% - 80px);overflow-y:auto;display:grid;gap:2px;padding:8px;border-radius:18px;border:1px solid var(--border);background:var(--popover);box-shadow:var(--shadow-lg)}
.mpanel[hidden]{display:none}
[data-disclosure][aria-expanded="true"] .ic-open,[data-disclosure][aria-expanded="false"] .ic-close{display:none}
.mpanel .who{display:flex;align-items:center;gap:12px;padding:8px 8px 12px}
.mpanel .who b{display:block;font-size:15px;font-weight:600}
.mpanel .who small{display:block;font-size:13px;color:var(--muted-foreground)}
.mrow{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 12px;border:0;border-radius:12px;background:none;width:100%;font-size:15px;text-align:left;color:var(--foreground)}
.mrow .i{color:var(--muted-foreground)}
.mrow:hover{background:var(--muted)}
.mrow[aria-current]{background:var(--muted);font-weight:600}
.mrow.two{min-height:56px;padding:6px 12px}
.mrow.two span{display:grid;gap:1px}
.mrow.two small{font-size:13px;font-weight:400;color:var(--muted-foreground)}
.mpanel .sep{height:1px;margin:6px -8px;background:var(--border)}
.mpanel .pair{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:6px 4px 4px}
.mpanel .pair .btn{min-height:44px}
`;

export const logo = (viewer) => viewer === "visitor"
  ? `<a class="brand" href="#" title="peopleflow.tech" aria-label="PeopleFlow, ir a peopleflow.tech"><span class="wordmark" aria-hidden="true">people<em>flow</em></span></a>`
  : `<a class="brand" href="#" title="/vacantes" aria-label="PeopleFlow, inicio de la bolsa de vacantes"><span class="wordmark" aria-hidden="true">people<em>flow</em></span></a>`;

export const themeBtn = dark => `<button type="button" class="icon-btn theme" aria-label="${dark ? "Usar tema claro" : "Usar tema oscuro"}">${ic(dark ? "sun" : "moon")}</button>`;

/** Content links per viewer (direction 01/02). «Vacantes» is the section of both /vacantes and /vacantes/[id]. */
export function links(viewer, { detail = false } = {}) {
  const cur = detail ? ' aria-current="true"' : ' aria-current="page"';
  const l = (t, c = "") => `<a class="nl" href="#"${c}>${t}</a>`;
  const items = viewer === "visitor" ? [l("Vacantes", cur), l("Para empresas")]
    : viewer === "candidate" ? [l("Vacantes", cur), l("Mis postulaciones"), l("Guardadas")]
    : viewer === "recruiter" ? [l("Vacantes", cur), l("Mi panel")] : [l("Vacantes", cur)];
  return `<nav class="bnav" aria-label="Principal">${items.join("")}</nav>`;
}

/** Desktop account trigger + menu. name=true shows the first name next to the avatar (direction 03). */
export function account(viewer, { open = false, id, dark = false, full = false, theme = false, name = false } = {}) {
  const per = personOf(viewer);
  return `<button type="button" class="acct" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-haspopup="menu" aria-label="Cuenta de ${esc(per.name)}"><span class="avatar" aria-hidden="true">${per.ini}</span>${name ? `<span aria-hidden="true">${per.name.split(" ")[0]}</span>` : ""}${ic("down", "chev")}</button>
  <div class="menu acct-panel" id="${id}" role="menu" aria-label="Tu cuenta"${open ? "" : " hidden"}>${acctItems(viewer, { full, dark, theme })}</div>`;
}

export const loadingEnd = (widths) => `${widths.map(w => `<span class="bsk" style="width:${w}px" aria-hidden="true"></span>`).join("")}<span class="sr-only" role="status">Cargando tu sesión</span>`;

/** Phone panel (same shape as the marketing MobileMenu: under the bar, inset 12 px). */
export function mpanel(viewer, { id, open, dark, nav = true, label }) {
  const r = (icn, t, c = "") => `<a class="mrow" href="#"${c}>${ic(icn)}${t}</a>`;
  const themeRow = `<button type="button" class="mrow">${ic(dark ? "sun" : "moon")}${dark ? "Tema claro" : "Tema oscuro"}</button>`;
  const cur = ' aria-current="page"';
  let rows;
  if (viewer === "visitor") {
    const pair = `<div class="pair"><a class="btn btn-outline" href="#">Ingresar</a><a class="btn btn-primary" href="#">Crear cuenta</a></div>`;
    const biz = `<a class="mrow two" href="#" title="peopleflow.tech">${ic("building")}<span>Para empresas<small>Publica vacantes y sigue tus procesos</small></span></a>`;
    rows = nav
      ? `${r("search", "Vacantes", cur)}${biz}<div class="sep" role="separator"></div>${themeRow}${pair}`
      : `${pair}<div class="sep" role="separator"></div>${biz}${themeRow}`;
  } else if (viewer === "candidate") {
    rows = `${who("candidate")}${nav ? r("search", "Vacantes", cur) : ""}${r("dash", "Mi panel")}${r("brief", "Mis postulaciones")}${r("bookmark", "Guardadas")}${r("user", "Mi perfil")}${r("file", "Mis CV")}
      <div class="sep" role="separator"></div>${themeRow}${r("settings", "Configuración")}<button type="button" class="mrow">${ic("logout")}Cerrar sesión</button>`;
  } else {
    rows = `${who("recruiter")}${nav ? r("search", "Vacantes", cur) : ""}${r("dash", "Mi panel")}${r("case", "Vacantes de mi empresa")}${r("plus", "Publicar vacante")}
      <div class="sep" role="separator"></div>${themeRow}${r("settings", "Configuración")}<button type="button" class="mrow">${ic("logout")}Cerrar sesión</button>`;
  }
  return `<div class="scrim"${open ? "" : " hidden"} data-close></div><nav class="mpanel" id="${id}" aria-label="${label}"${open ? "" : " hidden"}>${rows}</nav>`;
}

/** Phone trigger. Visitor: «Ingresar» + Menú. Signed in: one button, avatar + menu glyph (account and navigation together). */
export function phoneTrigger(viewer, { id, open }) {
  if (viewer === "visitor") return `<a class="nl" href="#">Ingresar</a><button type="button" class="icon-btn" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Menú">${ic("menu", "ic-open")}${ic("x", "ic-close")}</button>`;
  const per = personOf(viewer);
  return `<button type="button" class="mtrig" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Menú y cuenta de ${esc(per.name)}"><span class="avatar" aria-hidden="true">${per.ini}</span>${ic("menu", "ic-open")}${ic("x", "ic-close")}</button>`;
}
