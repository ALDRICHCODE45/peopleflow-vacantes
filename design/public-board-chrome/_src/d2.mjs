/* 02 · Búsqueda en la barra: the 01 bar, plus the search moving into the sticky bar once the hero search scrolls away. */
import { ic, nextId, compose, frame, phone, boardDesktop, boardPhone } from "./shared.mjs";
import { css as chromeCss, logo, themeBtn, links, account, loadingEnd, mpanel, phoneTrigger } from "./chrome.mjs";

export const file = "02-busqueda-en-la-barra.html";
export const title = "02 · Búsqueda en la barra";

const css = `${chromeCss}
.ph .bbar{z-index:58}
.bsearch{flex:1;min-width:0;max-width:520px;margin:0 16px;display:flex;align-items:center;height:44px;padding:0 4px 0 14px;border-radius:22px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.bsearch .i{color:var(--brand-accent)}
.bsearch input{all:unset;flex:1;min-width:0;padding:0 10px;font-size:15px;color:var(--foreground)}
.bsearch input::placeholder{color:var(--muted-foreground)}
.bsearch .loc{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 10px;border:0;border-left:1px solid var(--border);background:none;font-size:14px;color:var(--foreground);white-space:nowrap}
.bsearch .loc .i{width:14px;height:14px;color:var(--muted-foreground)}
.bsearch .go{display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:18px;background:var(--muted);color:var(--foreground)}
.ph .bsearch{margin:0;height:44px;padding:0 12px}
.ph .filt{border:1px solid var(--border);border-radius:14px;background:var(--card);color:var(--foreground)}
.ph .bsearch input{font-size:16px;padding:0 8px}
`;

const bsearch = (p, { phone = false } = {}) => `<form class="bsearch" role="search" aria-label="Buscar vacantes" onsubmit="return false">${ic("search")}<label class="sr-only" for="${p}-bq">Puesto o palabra clave</label><input id="${p}-bq" value="Analista de nómina" placeholder="Puesto o palabra clave">${phone ? "" : `<button type="button" class="loc" aria-haspopup="listbox" aria-label="Ubicación: Ciudad de México">${ic("pin")}Ciudad de México${ic("down")}</button>`}${phone ? "" : `<button type="submit" class="go" aria-label="Buscar">${ic("search")}</button>`}</form>${phone ? `<button type="button" class="icon-btn filt" aria-label="Filtros">${ic("sliders")}</button>` : ""}`;

export function header({ viewer = "visitor", open = null, dark = false, detail = false, scrolled = false } = {}) {
  let end;
  if (viewer === "loading") end = loadingEnd([40, 84, 124]);
  else if (viewer === "visitor") end = `${themeBtn(dark)}<a class="nl" href="#">Ingresar</a><a class="btn btn-outline" href="#">Crear cuenta</a>`;
  else end = `${themeBtn(dark)}${account(viewer, { open: open === "account", id: nextId("acct"), dark })}`;
  const p = nextId("bs");
  return `<header class="bbar"><div class="in">${logo(viewer)}${links(viewer, { detail })}${scrolled ? bsearch(p) : ""}<div class="bend">${end}</div></div></header>`;
}

export function phoneHeader({ viewer = "visitor", p, open = false, dark = false, scrolled = false }) {
  const id = `${p}-menu`;
  const label = viewer === "visitor" ? "Menú" : "Menú y cuenta";
  if (scrolled) {
    const trig = viewer === "visitor"
      ? `<button type="button" class="icon-btn" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Menú">${ic("menu", "ic-open")}${ic("x", "ic-close")}</button>`
      : phoneTrigger(viewer, { id, open });
    return `<header class="bbar"><div class="in" style="padding-left:12px;gap:6px">${bsearch(p, { phone: true })}${trig}</div></header>${mpanel(viewer, { id, open, dark, label })}`;
  }
  return `<header class="bbar"><div class="in">${logo(viewer)}${phoneTrigger(viewer, { id, open })}</div></header>${mpanel(viewer, { id, open, dark, label })}`;
}

export const build = () => compose({
  title, css, header, phoneHeader,
  scrolledB: true, scrolledDark: true, phoneScrolledB: true, phoneScrolledC: true, phoneListC: true,
  labelB: "Al bajar: la búsqueda en la barra · menú de cuenta abierto",
  labelDark: "Al bajar · menú de cuenta abierto",
  phoneLabelB: "Al bajar · búsqueda + menú",
  phoneLabelC: "Al bajar · su vacante con «Editar»",
  intro: {
    n: "02", title: "Búsqueda en la barra",
    lead: "La barra de 01, y una sola diferencia que trabaja: cuando el buscador del hero sale de la pantalla, la búsqueda sube a la barra fija con tus términos. En teléfono la barra y la búsqueda pegada de hoy se funden en una sola franja de 56 px.",
    viewers: [
      ["Visitante", "Arriba: logo (→ peopleflow.tech) · Vacantes · Para empresas · tema · «Ingresar» · «Crear cuenta». Al bajar se suma la búsqueda."],
      ["Candidato con sesión", "Logo · Vacantes · Mis postulaciones · Guardadas · [búsqueda al bajar] · tema · avatar («Mi panel» primero). Su espacio está en la barra."],
      ["Reclutadora con sesión", "Logo · Vacantes · Mi panel · [búsqueda al bajar] · tema · avatar. Sus verbos: «Editar» en la tarjeta; «Editar vacante» + «Más acciones» y «Ver postulantes» en el detalle."],
      ["Teléfono 390", "Arriba: logo · «Ingresar»/avatar · menú. Al bajar: búsqueda (con «Filtros») · menú, en la misma franja; el logo vuelve al subir."],
    ],
    why: [
      ["Buscar es el trabajo principal de una bolsa: LinkedIn Jobs lleva el campo de búsqueda en la barra, en cada página y a 390 px.", "Q1 · LinkedIn Jobs (invitado)"],
      ["Una barra fija se justifica si es corta y útil: aquí carga la búsqueda en lugar de solo la marca.", "Q3 · nngroup.com/articles/sticky-headers"],
      ["79 % de quienes buscan empleo en México lo hacen desde el teléfono; a 390 px hoy hay dos franjas pegadas (barra + búsqueda) y aquí queda una.", "Q5 · OCC 2025 · INEGI ENDUTIH 2024"],
      ["Mismo «Ingresar», mismo «Para empresas» y mismos verbos del dueño junto al objeto que 01; ningún modo ni insignia.", "Q1 · Q2"],
    ],
    cost: "Dos lugares para la misma búsqueda que deben ir sincronizados, y un cambio de barra ligado al scroll (más estado y más pruebas). En teléfono, al bajar el logo cede su lugar a la búsqueda.",
  },
  notes: {
    a: "Arriba de la página la barra es la de 01: el hero tiene el buscador y la barra no lo repite. «Para empresas» lleva a peopleflow.tech; «Crear cuenta» va con contorno porque el sólido de la vista es «Buscar».",
    b: "Página bajada: el buscador del hero salió de la pantalla y la barra lo muestra con lo que escribiste («Analista de nómina» · Ciudad de México). El botón de buscar es neutro: aquí ya no es la acción principal. Su menú abre con «Mi panel»; Mis postulaciones y Guardadas siguen visibles en la barra.",
    c: "Arriba de la página. «Analista de Nómina» es de su empresa: el guardado se vuelve «Editar», con contorno, junto a «Ver vacante». Sin etiqueta, sin color nuevo, mismo orden.",
    dark: "Página bajada en oscuro: barra con búsqueda, menú de cuenta abierto, y la tarjeta propia con «Editar».",
    e1: "En el detalle no hay buscador en el hero, así que la barra es la de arriba. Fila del título: «Editar vacante» + «Más acciones» (Pausar publicación, Duplicar vacante, Abrir en mi panel); «Ver postulantes» en el lugar de «Postularme» y «Copiar enlace» en el de «Guardar». Solo enlaces, ningún dato privado.",
    e2: "Vacante de otra empresa: idéntica a lo que ve un visitante, «Postularme» incluido.",
    states: "Mientras se resuelve la sesión solo aparece «Vacantes» y el lado derecho reserva su ancho. La búsqueda de la barra no depende de la sesión.",
  },
  extraDesktop: [
    frame({ tag: "1440 · claro", who: "(a) Visitante", label: "Al bajar: la búsqueda sube a la barra", note: "Se muestra cuando el buscador del hero deja de verse (IntersectionObserver) y conserva tus términos; al subir, el hero vuelve a ser el lugar de la búsqueda y la barra la suelta.", height: 760, body: `${header({ viewer: "visitor", scrolled: true })}${boardDesktop("x1", { scrolled: true })}` }),
  ],
  extraPhones: [
    `<h2 class="row-title">Teléfono 390 · visitante al bajar y al subir</h2>`,
    `<div class="phones">${phone({ who: "(a) Visitante", label: "Al bajar: búsqueda + menú", body: `${phoneHeader({ viewer: "visitor", p: "y1", scrolled: true })}${boardPhone("y1", { scrolled: true })}` })}${phone({ who: "(a) Visitante", label: "Al subir: vuelven logo e «Ingresar»", body: `${phoneHeader({ viewer: "visitor", p: "y2" })}${boardPhone("y2", { scrolled: true })}` })}</div>`,
  ],
});
