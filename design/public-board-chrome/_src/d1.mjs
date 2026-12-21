/* 01 · Barra de bolsa: one 64 px board bar shared in feel with peopleflow.tech; content links depend on the session. */
import { nextId, compose } from "./shared.mjs";
import { css as chromeCss, logo, themeBtn, links, account, loadingEnd, mpanel, phoneTrigger } from "./chrome.mjs";

export const file = "01-barra-de-bolsa.html";
export const title = "01 · Barra de bolsa";

const css = `${chromeCss}
.ph .bbar{z-index:58}
`;

export function header({ viewer = "visitor", open = null, dark = false, detail = false } = {}) {
  let end;
  if (viewer === "loading") end = loadingEnd([40, 84, 124]);
  else if (viewer === "visitor") end = `${themeBtn(dark)}<a class="nl" href="#">Ingresar</a><a class="btn btn-outline" href="#">Crear cuenta</a>`;
  else end = `${themeBtn(dark)}${account(viewer, { open: open === "account", id: nextId("acct"), dark })}`;
  return `<header class="bbar"><div class="in">${logo(viewer)}${links(viewer, { detail })}<div class="bend">${end}</div></div></header>`;
}

export function phoneHeader({ viewer = "visitor", p, open = false, dark = false }) {
  const id = `${p}-menu`;
  return `<header class="bbar"><div class="in">${logo(viewer)}${phoneTrigger(viewer, { id, open })}</div></header>${mpanel(viewer, { id, open, dark, label: viewer === "visitor" ? "Menú" : "Menú y cuenta" })}`;
}

export const build = () => compose({
  title, css, header, phoneHeader,
  phoneListC: true, phoneLabelC: "Al subir · su vacante con «Editar»",
  intro: {
    n: "01", title: "Barra de bolsa",
    lead: "Una barra de bolsa de trabajo, no el armazón de una app: logo a la izquierda, hasta tres destinos de contenido, y a la derecha las utilidades de tu sesión. La vacante se ve igual para todos; lo único que cambia es el grupo de cuenta y, si la vacante es tuya, sus verbos.",
    viewers: [
      ["Visitante", "Logo (→ peopleflow.tech) · Vacantes · Para empresas · tema · «Ingresar» · «Crear cuenta»."],
      ["Candidato con sesión", "Logo · Vacantes · Mis postulaciones · Guardadas · tema · avatar. Llega a su espacio con un clic: sus dos destinos frecuentes en la barra y «Mi panel» primero en su menú."],
      ["Reclutadora con sesión", "Logo · Vacantes · Mi panel · tema · avatar. En su propia vacante: «Editar» en la tarjeta; «Editar vacante» + «Más acciones» junto al título y «Ver postulantes» en el lugar de «Postularme»."],
      ["Teléfono 390", "Logo · «Ingresar» · Menú (visitante), o un solo botón avatar + menú (con sesión). Fija, 56 px; se esconde al bajar y regresa al subir."],
    ],
    why: [
      ["Ningún portal público usa barra lateral: OCC, Indeed, Bumeran, LinkedIn, Get on Board y Glassdoor usan una barra superior con la marca a la izquierda y las utilidades a la derecha.", "Q1 · 9 productos revisados a 1440 y 390"],
      ["Un solo «Ingresar», y para empresas un enlace discreto («OCC Empresas», «Para empleadores»): nunca un modo ni una insignia.", "Q1 · OCC, Glassdoor, Welcome to the Jungle"],
      ["Mostrar los destinos en escritorio: esconderlos en un menú casi reduce a la mitad que se descubran.", "Q3 · nngroup.com/articles/hamburger-menus"],
      ["El dueño ve un verbo junto al objeto, como «Editar video» en YouTube; nadie anuncia en qué modo está la página.", "Q2 · YouTube, Medium, GitHub"],
      ["Misma altura, logo, etiquetas y grupo derecho que peopleflow.tech: una familia consistente, y el logo regresa al visitante al sitio.", "Q4 · GOV.UK service navigation · WCAG 3.2.3"],
    ],
    cost: "Tres juegos de enlaces según la sesión que hay que resolver antes del primer pintado, y una barra fija que en teléfono necesita esconderse al bajar para no robar alto.",
  },
  notes: {
    a: "64 px a todo el ancho, alineada con el contenido (1280), fija y con el comportamiento de NN/g: se esconde al bajar y regresa al subir. «Para empresas» lleva a peopleflow.tech, donde viven el registro y el ingreso de empresa. «Crear cuenta» va con contorno: el sólido de la vista sigue siendo «Buscar», y la cuenta se pide al postularte o guardar.",
    b: "Sus dos destinos entre visitas (Mis postulaciones, Guardadas) están en la barra; su menú abre con «Mi panel» y no repite lo que ya está a la vista. La bolsa no cambia: mismo hero, mismos filtros, mismas tarjetas.",
    c: "«Analista de Nómina» es de Grupo Altavista, su empresa. El guardado (que no tiene sentido sobre tu propia vacante) se vuelve «Editar», con contorno, junto a «Ver vacante». Nada más cambia: ni etiqueta, ni color, ni orden. Las otras tarjetas son las de siempre.",
    dark: "El mismo grupo de cuenta en oscuro; la tarjeta propia conserva su «Editar».",
    e1: "Verbos del objeto en la fila del título: «Editar vacante» y «Más acciones» (Pausar publicación, Duplicar vacante, Abrir en mi panel). En el lugar de «Postularme» va «Ver postulantes», y «Guardar» pasa a «Copiar enlace»: mismos tamaños, nada se mueve. Solo enlaces: ningún dato privado (conteos, nombres de postulantes) entra en la página pública.",
    e2: "Vacante de Logística Norteña del Golfo: la reclutadora la ve exactamente como un visitante, «Postularme» incluido. Solo cambia el grupo de la derecha.",
    states: "Mientras se resuelve la sesión solo aparece «Vacantes» y el lado derecho reserva su ancho, sin texto. Resolverla en el servidor evita que los enlaces de la sesión lleguen después.",
  },
});
