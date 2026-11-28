// 03 · Una pregunta a la vez: conversational. One decision per screen with a large prompt; the vacancy
// stays as a band on top; on desktop a vertical map shows every screen, on the phone a segmented bar.
import { D, ic, badge, btn, choice, cvOptions, fileField, openQuestion, datosList, countryOk, consent, successState, closedState, appliedState, networkNote, logo, jobChips, phoneShell } from "./shared.mjs";

export const file = "03-una-pregunta-a-la-vez.html";
export const title = "03 · Una pregunta a la vez";

export const states = [
  { id: "datos", label: "Datos", desc: "Una sola decisión por pantalla. La primera confirma tus datos («Sí, continuar» o «Editar perfil»). Escritorio: banda de la vacante arriba y mapa de pantallas a la izquierda; teléfono: barra segmentada y botón fijo abajo." },
  { id: "cv", label: "CV", desc: "«¿Con qué CV te postulas?» con filas grandes (64 px), el sugerido primero y sus metadatos; subir otro es una acción secundaria." },
  { id: "sin-cv", label: "CV · biblioteca vacía", desc: "Sin CVs: la pantalla pide subir uno; al subirlo queda elegido y se avanza con «Continuar»." },
  { id: "p1", label: "Pregunta 1", desc: "Opción única, una por pantalla. No avanza sola al elegir (evita saltos inesperados con teclado o lector): siempre «Continuar»." },
  { id: "p2-error", label: "Pregunta 2 · error", desc: "«Continuar» sin respuesta: error bajo las opciones, ligado al grupo, y el foco vuelve a la primera opción. El mapa marca la pregunta con «Falta»." },
  { id: "p3", label: "Pregunta 3 · abierta", desc: "Pregunta abierta con área grande y contador vivo «n de 2000 caracteres»." },
  { id: "resumen", label: "Revisar", desc: "Todo en una lista: cada fila (datos, CV y cada pregunta) tiene «Editar», que abre esa pantalla y regresa aquí al continuar." },
  { id: "enviando", label: "Enviando", desc: "«Enviando…» con spinner y aria-busy; las filas de «Editar» quedan inactivas." },
  { id: "enviada", label: "Enviada", desc: "Pantalla de cierre con qué sigue y «Ver mi postulación»; el mapa queda completo." },
  { id: "error-red", label: "Error de red", desc: "Sin respuesta: el aviso aparece sobre el botón, que pasa a «Reintentar» (misma clave, no duplica)." },
  { id: "cerrada", label: "Vacante cerrada", desc: "La vacante dejó de recibir postulaciones: se dice que no se envió y adónde ir; la banda marca «Vacante cerrada»." },
  { id: "ya-postulado", label: "Ya te postulaste", desc: "already_applied: estado de la postulación existente y «Ver mi postulación»." },
];

export const css = `
.d3{display:grid;gap:24px;max-width:1120px;margin:0 auto}
.band{display:flex;align-items:center;gap:16px;padding:16px 20px;border-radius:24px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.band .tx{display:grid;gap:2px;min-width:0}
.band .tx b{font-size:17px;line-height:24px;font-weight:600}
.band .tx span{font-size:13px;line-height:18px;color:var(--muted-foreground)}
.band .end{margin-left:auto;display:flex;align-items:center;gap:16px}
.band .money{font-size:16px;line-height:22px}
.d3-grid{display:grid;grid-template-columns:240px minmax(0,1fr);gap:40px;align-items:start}
.map{position:sticky;top:24px;display:grid;gap:4px}
.map h2{font-size:12px;line-height:16px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground);padding:0 12px 8px}
.map ol{display:grid;gap:2px}
.map .it{display:flex;align-items:center;gap:10px;width:100%;min-height:40px;padding:6px 12px;border:0;border-radius:12px;background:transparent;text-align:left;font-size:14px;line-height:20px;color:var(--muted-foreground)}
.map button.it{color:var(--foreground)}
.map button.it:hover{background:var(--muted)}
.map .it .num-dot{width:22px;height:22px;font-size:11px}
.map .it .num-dot .i{width:12px;height:12px}
.map li[aria-current="step"]>.it{background:color-mix(in oklab,var(--primary) 8%,var(--card));color:var(--foreground);font-weight:600;box-shadow:inset 0 0 0 1px color-mix(in oklab,var(--primary) 30%,transparent)}
.map li[aria-current="step"]>.it .num-dot:not(.err){background:var(--sel);color:var(--on-sel)}
.map .sub{display:grid;gap:2px;padding-left:22px;margin:2px 0 2px 12px;border-left:2px solid var(--border)}
.map .sub .it{min-height:36px;font-size:13px}
.map .bad{color:var(--status-danger);font-weight:500;margin-left:auto;font-size:12px}
.focus{display:grid;gap:24px;max-width:640px;padding:8px 0 40px}
.focus .eyebrow{font-size:13px;line-height:18px;font-weight:600;color:var(--primary-text)}
.focus h2.q{font-size:26px;line-height:34px;font-weight:600;letter-spacing:-.02em;max-width:30ch}
.focus .sub{font-size:15px;line-height:24px;color:var(--muted-foreground)}
.focus .ctas{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.focus .kbd{font-size:12px;color:var(--muted-foreground)}
.focus .kbd kbd{font:inherit;font-weight:600;padding:1px 6px;border-radius:6px;box-shadow:inset 0 0 0 1px var(--border);background:var(--card)}
.rvl{border-radius:18px;background:var(--card);box-shadow:0 0 0 1px var(--border)}
.rvl li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:start;padding:14px 16px}
.rvl li+li{border-top:1px solid color-mix(in oklab,var(--border) 60%,transparent)}
.rvl .k{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.rvl .v{font-size:14px;line-height:20px;font-weight:500;overflow-wrap:anywhere}
.rvl .v.long{font-weight:400;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.rvl .btn{padding:0 10px;margin:-6px -6px 0 0}
.seg{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;padding:0 16px 10px;background:color-mix(in srgb,var(--background) 92%,transparent)}
.seg i{display:block;height:4px;border-radius:4px;background:var(--border)}
.seg i.on{background:var(--sel)}
.seg i.err{background:var(--destructive)}
.ph .focus{gap:20px;padding:8px 0 16px}
.ph .focus h2.q{font-size:22px;line-height:30px}
.locked{pointer-events:none}
`;

const P = (m, s) => `${m ? "m" : "d"}-${s}`;
// screen order for the map and the phone bar
const ORDER = ["datos", "cv", "p1", "p2", "p3", "resumen"];
const idx = s => ({ datos: 0, cv: 1, "sin-cv": 1, p1: 2, "p2-error": 3, p3: 4, resumen: 5, enviando: 5, "error-red": 5, enviada: 6 })[s];

function map(s, p) {
  const c = idx(s), err = s === "p2-error";
  const it = (i, label, go, n) => {
    const done = i < c, cur = i === c, e = cur && err;
    const dot = `<span class="num-dot${done ? " done" : ""}${e ? " err" : ""}" aria-hidden="true">${done ? ic("i-check") : e ? "!" : n}</span>`;
    const inner = `${dot}<span>${label}<span class="sr">${done ? ", listo" : cur ? ", pantalla actual" : ", pendiente"}</span></span>${e ? `<span class="bad">Falta</span>` : ""}`;
    return { done, cur, html: done && s !== "enviando" && s !== "enviada" ? `<button type="button" class="it" data-go="${go}">${inner}</button>` : `<span class="it">${inner}</span>` };
  };
  const a = it(0, "Tus datos", "datos", 1), b = it(1, "CV", "cv", 2), q1 = it(2, "Experiencia", "p1", "1"), q2 = it(3, "Disponibilidad", "p2-error", "2"), q3 = it(4, "Un proyecto tuyo", "p3", "3"), r = it(5, "Revisar y enviar", "resumen", 4);
  const qcur = c >= 2 && c <= 4, qdone = c > 4;
  return `<nav class="map" aria-labelledby="${p}-map"><h2 id="${p}-map">Tu postulación</h2><ol>
    <li${a.cur ? ` aria-current="step"` : ""}>${a.html}</li><li${b.cur ? ` aria-current="step"` : ""}>${b.html}</li>
    <li><span class="it"><span class="num-dot${qdone ? " done" : ""}" aria-hidden="true">${qdone ? ic("i-check") : 3}</span><span>Preguntas${qcur ? "" : ""}<span class="sr">${qdone ? ", listas" : ""}</span></span></span>
      <ol class="sub"><li${q1.cur ? ` aria-current="step"` : ""}>${q1.html}</li><li${q2.cur ? ` aria-current="step"` : ""}>${q2.html}</li><li${q3.cur ? ` aria-current="step"` : ""}>${q3.html}</li></ol></li>
    <li${r.cur ? ` aria-current="step"` : ""}>${r.html}</li></ol></nav>`;
}

const reviewRows = (p, lock) => {
  const e = (go, label) => `<button type="button" class="btn btn-ghost" data-go="${go}" aria-label="Editar ${label}"${lock ? ` aria-disabled="true"` : ""}>${ic("i-pencil")}Editar</button>`;
  return `<ul class="rvl${lock ? " locked" : ""}" aria-label="Tus respuestas">
    <li><div><p class="k">Tus datos</p><p class="v">${D.person.name}</p><p class="cap" style="overflow-wrap:anywhere">${D.person.email} · ${D.person.phone}</p></div>${e("datos", "tus datos")}</li>
    <li><div><p class="k">CV</p><p class="v">${D.cvs[0].name}</p><p class="cap">PDF · ${D.cvs[0].size}</p></div>${e("cv", "el CV")}</li>
    <li><div><p class="k">${D.q[0].prompt}</p><p class="v">${D.q[0].options[2]}</p></div>${e("p1", "la respuesta sobre experiencia")}</li>
    <li><div><p class="k">${D.q[1].prompt}</p><p class="v">${D.q[1].options[0]}</p></div>${e("p2-error", "la respuesta sobre disponibilidad")}</li>
    <li><div><p class="k">${D.q[2].prompt}</p><p class="v long">${D.answer3}</p></div>${e("p3", "la respuesta sobre tu proyecto")}</li></ul>`;
};

function screen(s, p, m) {
  const k = `<p class="kbd" aria-hidden="true">o presiona <kbd>Enter</kbd></p>`;
  const cont = (go, label = "Continuar") => `<button type="button" class="btn btn-primary btn-lg${m ? " btn-block" : ""}" data-go="${go}">${label}${ic("i-arrow")}</button>`;
  const head = (eyebrow, q, sub) => `<div style="display:grid;gap:8px"><p class="eyebrow">${eyebrow}</p><h2 class="q" id="${p}-q" tabindex="-1" ${s === "p2-error" ? "" : "data-focus"}>${q}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}</div>`;
  const S = {
    datos: () => ({ body: `${head("Antes de empezar", "¿Tus datos están al día?", "Los tomamos de tu perfil. Así los verá Trust People Company.")}
      <section class="card" aria-label="Tus datos">${datosList({ m })}</section>${countryOk()}`,
      ctas: [cont("cv", "Sí, continuar"), btn("Editar perfil", { kind: "outline", href: "#", icon: "i-pencil", cls: `btn-lg${m ? " btn-block" : ""}` })] }),
    cv: () => ({ body: `${head("Tu CV", "¿Con qué CV te postulas?", "La empresa recibe una copia; tu biblioteca no cambia.")}
      ${choice(p, { legend: "¿Con qué CV te postulas?", name: "cv", options: cvOptions(), checked: "cv1", req: false, big: true, hideLegend: true })}
      <details><summary class="link" style="cursor:pointer;list-style:none">${ic("i-upload")}Subir otro CV</summary><div style="padding-top:8px">${fileField(p, { m, hideLabel: true })}</div></details>`,
      ctas: [cont("p1")] }),
    "sin-cv": () => ({ body: `${head("Tu CV", "Sube el CV que verá la empresa", "Todavía no tienes un CV. Se agregará a tu biblioteca y quedará seleccionado para esta vacante.")}${fileField(p, { m, empty: true, label: "Tu CV" })}`,
      ctas: [`<button type="button" class="btn btn-primary btn-lg${m ? " btn-block" : ""}" aria-disabled="true" aria-describedby="${p}-why">Continuar${ic("i-arrow")}</button>`, `<p class="cap" id="${p}-why">Sube un CV para continuar.</p>`] }),
    p1: () => ({ body: `${head("Pregunta 1 de 3 · Obligatoria", D.q[0].prompt)}${choice(p, { legend: D.q[0].prompt, name: "q1", options: D.q[0].options, checked: 2, big: true, hideLegend: true })}`, ctas: [cont("p2-error")] }),
    "p2-error": () => ({ body: `${head("Pregunta 2 de 3 · Obligatoria", D.q[1].prompt)}${choice(p, { legend: D.q[1].prompt, name: "q2", options: D.q[1].options, checked: null, big: true, hideLegend: true, error: "Responde esta pregunta." })}`, ctas: [cont("p3")], focusFirst: true }),
    p3: () => ({ body: `${head("Pregunta 3 de 3 · Obligatoria", D.q[2].prompt, "Escribe con tus palabras; tres o cuatro líneas bastan.")}${openQuestion(p, { ...D.q[2], prompt: "Tu respuesta" }, { value: D.answer3, rows: m ? 7 : 6 })}`, ctas: [cont("resumen")] }),
    resumen: () => ({ body: `${head("Último paso", "Revisa y envía tu postulación")}${reviewRows(p)}${consent()}`, ctas: [`<button type="button" class="btn btn-primary btn-lg${m ? " btn-block" : ""}" data-go="enviando">${ic("i-send")}Enviar postulación</button>`] }),
    enviando: () => ({ body: `${head("Último paso", "Revisa y envía tu postulación")}<div aria-busy="true" inert>${reviewRows(p, true)}</div>${consent()}`, ctas: [`<button type="button" class="btn btn-primary btn-lg${m ? " btn-block" : ""}" data-go="enviada" aria-busy="true" aria-disabled="true"><span class="spin" aria-hidden="true"></span>Enviando…</button>`] }),
    "error-red": () => ({ body: `${head("Último paso", "Revisa y envía tu postulación")}${reviewRows(p)}${consent()}${networkNote(p)}`, ctas: [`<button type="button" class="btn btn-primary btn-lg${m ? " btn-block" : ""}" data-go="enviando" aria-describedby="${p}-net">${ic("i-refresh")}Reintentar</button>`] }),
  };
  return S[s]();
}

const BACK = { cv: "datos", "sin-cv": "datos", p1: "cv", "p2-error": "p1", p3: "p2-error", resumen: "p3", "error-red": "p3" };

function desktop(s) {
  const p = P(false, s);
  const after = { enviada: successState, cerrada: closedState, "ya-postulado": appliedState }[s];
  const band = `<header class="band" aria-label="Vacante">${logo()}<div class="tx"><b>${D.job.title}</b><span>${D.job.company}</span></div>
    <div class="end">${s === "cerrada" ? badge("neutral", "Vacante cerrada", true) : jobChips({ salary: false })}<p class="money">${D.job.salary} <small>${D.job.period}</small></p></div></header>`;
  if (after) return `<div class="d3"><h1 class="sr">Postularme a ${D.job.title}</h1>${band}<div class="d3-grid">${s === "enviada" ? map(s, p) : "<div></div>"}<section class="focus">${after(p)}</section></div></div>`;
  const sc = screen(s, p, false);
  return `<div class="d3"><h1 class="sr">Postularme a ${D.job.title}</h1>${band}
    <div class="d3-grid">${map(s, p)}<section class="focus" aria-labelledby="${p}-q">${sc.body}
      <div class="ctas">${BACK[s] ? `<button type="button" class="btn btn-ghost btn-lg" data-go="${BACK[s]}"${s === "enviando" ? ` aria-disabled="true"` : ""}>${ic("i-left")}Atrás</button>` : ""}${sc.ctas.join("")}${["datos", "cv", "p1", "p2-error"].includes(s) ? `<p class="kbd" aria-hidden="true">o presiona <kbd>Enter</kbd></p>` : ""}</div></section></div></div>`;
}

function phone(s) {
  const p = P(true, s);
  const after = { enviada: successState, cerrada: closedState, "ya-postulado": appliedState }[s];
  const c = idx(s);
  const seg = after && s !== "enviada" ? "" : `<div class="seg" role="img" aria-label="${s === "enviada" ? "Postulación completa" : `Pantalla ${c + 1} de 6`}">${ORDER.map((_, i) => `<i class="${i < c || s === "enviada" ? "on" : ""}${i === c ? (s === "p2-error" ? " err" : " on") : ""}"></i>`).join("")}</div>`;
  const top = `<header class="ph-top" style="border-bottom:0">${BACK[s] ? `<button class="ghost-ic" type="button" data-go="${BACK[s]}" aria-label="Pantalla anterior">${ic("i-left")}</button>` : `<a class="ghost-ic" href="#" aria-label="Volver a la vacante">${ic("i-x")}</a>`}
    <div class="t"><b>${D.job.title}</b><span>${D.job.company} · ${D.job.salary} ${D.job.period}</span></div>
    <button class="ghost-ic" type="button" aria-label="Abrir menú">${ic("i-menu")}</button></header>`;
  const wrap = inner => `<div style="position:sticky;top:0;z-index:5">${top}${seg}</div>${inner}`;
  if (after) return wrap(`<div class="m-main"><h1 class="sr">Postularme a ${D.job.title}</h1>${s === "cerrada" ? `<div>${badge("neutral", "Vacante cerrada", true)}</div>` : ""}<section class="focus">${after(p, { m: true })}</section></div>`);
  const sc = screen(s, p, true);
  return wrap(`<div class="m-main"><h1 class="sr">Postularme a ${D.job.title}</h1><section class="focus" aria-labelledby="${p}-q">${sc.body}</section></div>
    <div class="mbar" style="flex-direction:column;align-items:stretch">${sc.ctas.join("")}</div>`);
}

export function render(s, m) { return m ? phone(s) : desktop(s); }
