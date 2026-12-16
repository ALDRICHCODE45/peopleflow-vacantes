/* 03 · Marca mínima: logo (→ apex) left; on the right only «Ingresar ▾» or the account menu. No content links, not sticky. */
import { ic, nextId, compose, personOf, esc, phone, boardPhone } from "./shared.mjs";
import { css as chromeCss, logo, account, loadingEnd, mpanel } from "./chrome.mjs";

export const file = "03-marca-minima.html";
export const title = "03 · Marca mínima";

const css = `${chromeCss}
.bbar.static{position:relative}
.ph .bbar{z-index:58}
.signin{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 12px 0 16px;border-radius:18px;border:1px solid var(--border);background:var(--background);font-size:14px;font-weight:500;color:var(--foreground)}
.signin:hover{background:var(--muted)}
.signin .chev{width:14px;height:14px;color:var(--muted-foreground)}
.ph .signin{min-height:44px}
.menu .mi.two{align-items:flex-start;padding:8px 10px}
.menu .mi.two span{display:grid;gap:1px}
.menu .mi.two small{font-size:12px;color:var(--muted-foreground)}
.menu .mi.two .i{margin-top:2px}
`;

function visitorMenu(id, open, dark) {
  return `<button type="button" class="signin" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-haspopup="menu">Ingresar${ic("down", "chev")}</button>
  <div class="menu acct-panel" id="${id}" role="menu" aria-label="Ingresar"${open ? "" : " hidden"}>
    <a class="mi" href="#" role="menuitem">${ic("login")}Ingresar</a>
    <a class="mi" href="#" role="menuitem">${ic("user")}Crear cuenta</a>
    <div class="sep" role="separator"></div>
    <a class="mi two" href="#" role="menuitem" title="peopleflow.tech">${ic("building")}<span>Para empresas<small>Publica vacantes y sigue tus procesos</small></span></a>
    <button type="button" class="mi btnlike" role="menuitem">${ic(dark ? "sun" : "moon")}${dark ? "Tema claro" : "Tema oscuro"}</button>
  </div>`;
}

export function header({ viewer = "visitor", open = null, dark = false } = {}) {
  const id = nextId("acct");
  let end;
  if (viewer === "loading") end = loadingEnd([112]);
  else if (viewer === "visitor") end = visitorMenu(id, open === "account", dark);
  else end = account(viewer, { open: open === "account", id, dark, full: true, theme: true, name: true });
  return `<header class="bbar static"><div class="in">${logo(viewer)}<div class="bend">${end}</div></div></header>`;
}

export function phoneHeader({ viewer = "visitor", p, open = false, dark = false }) {
  const id = `${p}-menu`;
  const per = viewer === "visitor" ? null : personOf(viewer);
  const trig = viewer === "visitor"
    ? `<button type="button" class="signin" data-disclosure aria-expanded="${open}" aria-controls="${id}">Ingresar${ic("down", "chev")}</button>`
    : `<button type="button" class="acct" style="min-height:44px" data-disclosure aria-expanded="${open}" aria-controls="${id}" aria-label="Cuenta de ${esc(per.name)}"><span class="avatar" aria-hidden="true">${per.ini}</span>${ic("down", "chev")}</button>`;
  return `<header class="bbar static"><div class="in">${logo(viewer)}${trig}</div></header>${mpanel(viewer, { id, open, dark, nav: false, label: viewer === "visitor" ? "Ingresar" : "Tu cuenta" })}`;
}

export const build = () => compose({
  title, css, header, phoneHeader,
  labelB: "Listado · su menú abierto (su espacio vive aquí)",
  phoneLabelC: "Cerrado",
  intro: {
    n: "03", title: "Marca mínima",
    lead: "Como las bolsas que alojan Greenhouse, Ashby o Lever: la marca a la izquierda y, a la derecha, un solo control que depende de la sesión. Nada de enlaces de contenido; la página es la lista. Mismo control «Ingresar ▾» que peopleflow.tech, y el logo es el camino de regreso al sitio.",
    viewers: [
      ["Visitante", "Logo (→ peopleflow.tech) · «Ingresar ▾» (Ingresar, Crear cuenta, Para empresas, tema)."],
      ["Candidato con sesión", "Logo · «DR Diego ▾». Su menú abre con su espacio: Mi panel, Mis postulaciones, Guardadas, Mi perfil, Mis CV. Es la única puerta a su espacio: dos clics."],
      ["Reclutadora con sesión", "Logo · «MO Mariana ▾» (Mi panel, Vacantes de mi empresa, Publicar vacante). Sus verbos van en el objeto: «Editar» en la tarjeta; «Editar vacante» + «Más acciones» y «Ver postulantes» en el detalle."],
      ["Teléfono 390", "Logo · el mismo control. No se pega arriba: la búsqueda pegada de hoy queda como única franja fija."],
    ],
    why: [
      ["Las bolsas de Greenhouse, Ashby, Lever y Workable no tienen navegación global: la marca lleva al sitio de la empresa y después viene la lista.", "Q1 · bolsas alojadas"],
      ["peopleflow.tech ya usa «Ingresar ▾»: repetir el mismo control mantiene la familia sin copiar el menú de marketing.", "Q4 · nngroup.com/articles/consistency-and-standards"],
      ["El menú de cuenta como ancla de navegación: primero tu espacio, después lo secundario.", "Q3 · baymard.com/research-articles/account-drop-down-structure"],
      ["La confianza vive en la vacante (empresa, «Publicada hace…», salario), no en la barra; la barra no compite con el hero.", "Q5 · gob.mx GN-CERT · OCC"],
      ["Los verbos del dueño van junto al objeto, igual que en 01 y 02; ningún modo ni insignia.", "Q2 · YouTube, Medium, GitHub"],
    ],
    cost: "Esconde destinos: el candidato llega a Mis postulaciones y Guardadas desde su menú, y «Crear cuenta» y «Para empresas» quedan dentro de «Ingresar ▾» (NN/g: lo escondido se descubre menos). Entrar toma dos clics. Al bajar no hay barra.",
  },
  notes: {
    a: "64 px, no fija. Un solo control a la derecha: «Ingresar ▾» abre Ingresar, Crear cuenta, Para empresas (→ peopleflow.tech) y el tema. Sin sólido en la barra: el único es «Buscar».",
    b: "Con sesión, el mismo lugar muestra avatar y nombre. El menú abre con su espacio (Mi panel, Mis postulaciones, Guardadas, Mi perfil, Mis CV) y cierra con tema, Configuración y Cerrar sesión. La bolsa no cambia.",
    c: "«Analista de Nómina» es de su empresa: el guardado se vuelve «Editar», con contorno, junto a «Ver vacante». Sin etiqueta, sin color nuevo, mismo orden.",
    dark: "Menú de cuenta de la reclutadora en oscuro; la tarjeta propia conserva su «Editar».",
    e1: "La barra mínima deja todo el peso en la vacante. Fila del título: «Editar vacante» + «Más acciones» (Pausar publicación, Duplicar vacante, Abrir en mi panel); «Ver postulantes» en el lugar de «Postularme» y «Copiar enlace» en el de «Guardar». Solo enlaces, ningún dato privado.",
    e2: "Vacante de otra empresa: idéntica a lo que ve un visitante, «Postularme» incluido; solo cambia el control de la derecha.",
    states: "Mientras se resuelve la sesión, el control reserva su ancho (112 px) sin texto.",
  },
  extraPhones: [
    `<h2 class="row-title">Teléfono 390 · al bajar</h2>`,
    `<div class="phones">${phone({ who: "(c) Reclutadora", label: "Sin barra fija · su vacante con «Editar»", body: boardPhone("z1", { own: true, scrolled: true }) })}${phone({ who: "(a) Visitante", label: "Sin barra fija · misma tarjeta", body: boardPhone("z2", { scrolled: true }) })}</div>`,
  ],
});
