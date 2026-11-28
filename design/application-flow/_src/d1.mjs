// 01 · Una página con resumen fijo: every section on one scrolling page; the right rail keeps the vacancy,
// the live summary with «Editar» per section, and the single «Enviar postulación».
import { D, ic, esc, badge, btn, choice, cvOptions, fileField, openQuestion, datosList, countryOk, reviewBody, consent, successState, closedState, appliedState, networkNote, logo, jobChips, phoneShell } from "./shared.mjs";

export const file = "01-una-pagina-con-resumen-fijo.html";
export const title = "01 · Una página con resumen fijo";

export const states = [
  { id: "llenando", label: "Llenando", desc: "Todo en una página: Datos ya viene de tu perfil, el CV sugerido llega elegido y las preguntas se responden en orden. El panel derecho cuenta lo que falta y es el resumen; en el teléfono, la barra inferior dice cuánto falta." },
  { id: "sin-cv", label: "Sin CV", desc: "Biblioteca vacía: la sección CV explica qué pasa y ofrece el FileField; al subirlo queda en tu biblioteca y elegido para esta vacante (comportamiento actual de CvPicker)." },
  { id: "errores", label: "Faltan respuestas", desc: "Al pulsar «Enviar postulación» con huecos: un resumen de errores arriba enlaza a cada campo, el foco va al resumen, cada error queda ligado a su campo (aria-describedby) y el panel marca la sección en rojo con palabra, no solo color." },
  { id: "lista", label: "Lista para enviar", desc: "Las tres secciones listas: el panel muestra el resumen con «Editar» por sección (lleva a la sección y le da el foco). En el teléfono, «Revisar y enviar» abre una hoja inferior con el mismo resumen." },
  { id: "enviando", label: "Enviando", desc: "El botón dice «Enviando…» con spinner y aria-busy; el formulario queda bloqueado para no cambiar lo que se envía." },
  { id: "enviada", label: "Enviada", desc: "El formulario se reemplaza por la confirmación con qué sigue y «Ver mi postulación». La vacante sigue a la vista. Sin toast extra: la página ya lo dice." },
  { id: "error-red", label: "Error de red", desc: "Sin respuesta del servidor: se conservan los datos y «Reintentar» reusa la misma clave (no duplica). El mensaje vive junto al botón, con role=alert." },
  { id: "cerrada", label: "Vacante cerrada", desc: "La vacante dejó de recibir postulaciones (409 vacancy_not_accepting_applications o vacante cerrada): se dice que no se envió y adónde ir." },
  { id: "ya-postulado", label: "Ya te postulaste", desc: "409 already_applied (o el estado que trae P2): muestra el estado de la postulación existente y «Ver mi postulación»." },
];

export const css = `
.d1{display:grid;gap:24px;max-width:1120px;margin:0 auto}
.d1-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px 24px}
.d1-head h1{font-size:28px;line-height:36px;font-weight:600;letter-spacing:-.02em}
.d1-head p{color:var(--muted-foreground)}
.d1-grid{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:24px;align-items:start}
.d1-rail{position:sticky;top:24px;display:grid;gap:16px}
.d1-secs{display:grid;gap:16px;min-width:0}
.d1-sec .sec-h{align-items:center}
.d1-sec .sec-h .l{display:flex;gap:12px;align-items:center;min-width:0}
.d1-sec .sec-h .l div{display:grid;gap:2px;min-width:0}
.d1-sec .sec-h p{font-size:13px;line-height:18px}
.d1-sum{display:grid;gap:0}
.d1-row{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 0;border-top:1px solid color-mix(in oklab,var(--border) 70%,transparent)}
.d1-row:first-child{border-top:0;padding-top:4px}
.d1-row .tx2 small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.d1-row .bad{color:var(--status-danger)}
.d1-row .btn{padding:0 10px}
.err-sum{display:grid;gap:8px;padding:16px;border-radius:18px;background:color-mix(in oklab,var(--status-danger) 7%,var(--card));box-shadow:inset 0 0 0 1.5px var(--destructive)}
.err-sum h2{font-size:16px;line-height:24px;font-weight:600;display:flex;gap:8px;align-items:center;color:var(--status-danger)}
.err-sum ul{display:grid;gap:4px;padding-left:20px;list-style:disc}
.err-sum a{color:var(--foreground);text-decoration:underline;text-underline-offset:3px;min-height:32px;display:inline-flex;align-items:center}
.ph .err-sum a{min-height:44px}
.empty-in{display:flex;gap:14px;align-items:flex-start;padding:16px;border-radius:18px;border:1px dashed var(--border)}
.empty-in b{display:block;font-size:16px;line-height:24px;font-weight:600}
.empty-in p{color:var(--muted-foreground)}
.vc-m{display:grid;gap:12px}
.mprog{display:grid;gap:2px;flex:1;min-width:0}
.mprog b{font-size:14px;line-height:20px;font-weight:600}
.mprog span{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.mprog.bad b{color:var(--status-danger)}
.locked{pointer-events:none}
`;

const P = (m, s) => `${m ? "m" : "d"}-${s}`;

function secHead(n, titleTxt, sub, status, done, err, id) {
  return `<div class="sec-h"><div class="l"><span class="num-dot${done ? " done" : ""}${err ? " err" : ""}" aria-hidden="true">${done ? ic("i-check") : err ? "!" : n}</span><div><h2 id="${id}" tabindex="-1">${titleTxt}</h2><p>${sub}</p></div></div>${status}</div>`;
}

function sections(s, m) {
  const p = P(m, s);
  const filled = ["lista", "enviando", "error-red"].includes(s);
  const errs = s === "errores";
  const noCv = s === "sin-cv";
  const lock = s === "enviando" ? " locked" : "";
  const q1 = filled || errs ? 2 : s === "llenando" || noCv ? 2 : null;
  const q2 = filled ? 0 : null;
  const v3 = filled ? D.answer3 : errs ? (D.answer3 + " ").repeat(7).trim() : "";
  const qDone = filled;
  const qStatus = qDone ? badge("success", "Listo") : errs ? badge("danger", "2 por corregir") : badge("neutral", "1 de 3");
  return `<div class="d1-secs${lock}"${s === "enviando" ? ` aria-busy="true" inert` : ""}>
  ${errs ? `<div class="err-sum" role="alert" tabindex="-1" data-focus id="${p}-errs" aria-labelledby="${p}-errs-t"><h2 id="${p}-errs-t">${ic("i-alert")}Revisa 2 respuestas antes de enviar</h2>
    <ul><li><a href="#${p}-q2-a">¿Puedes empezar en las próximas dos semanas? · Responde esta pregunta.</a></li><li><a href="#${p}-q3">Cuéntanos sobre un proyecto… · Tu respuesta supera el límite de caracteres.</a></li></ul></div>` : ""}
  <section class="card d1-sec" aria-labelledby="${p}-s1">
    ${secHead(1, "Tus datos", "Vienen de tu perfil de candidato.", badge("success", "Listo"), true, false, `${p}-s1`)}
    ${datosList({ m })}
    ${countryOk()}
    <p class="quiet">${ic("i-info")}<span>¿Algo cambió? <a class="link" href="#" style="min-height:24px">Editar perfil${ic("i-arrow")}</a> Se abre en una pestaña nueva; al volver, actualiza esta sección.</span></p>
  </section>
  <section class="card d1-sec" aria-labelledby="${p}-s2">
    ${secHead(2, "Tu CV", noCv ? "Necesitas uno para postularte." : "Elige cuál recibirá la empresa.", noCv ? badge("neutral", "Falta") : badge("success", "Listo"), !noCv, false, `${p}-s2`)}
    ${noCv ? `<div class="empty-in"><span class="tile mut">${ic("i-cv")}</span><div><b>Todavía no tienes un CV</b><p>Sube tu CV para completar esta postulación. Se agregará a tu biblioteca y quedará seleccionado para esta vacante.</p></div></div>${fileField(p, { m, empty: true, label: "Sube tu CV" })}`
      : `${choice(p, { legend: "CV de tu biblioteca", name: "cv", options: cvOptions(), checked: "cv1", req: false, hideLegend: true })}
      <p class="quiet">${ic("i-sparkle")}<span>Sugerimos tu CV más reciente. Puedes elegir otro o subir uno nuevo.</span></p>
      <details><summary class="link" style="cursor:pointer;list-style:none">${ic("i-upload")}Subir otro CV</summary><div style="padding-top:8px">${fileField(p, { m, hideLabel: true })}</div></details>`}
  </section>
  <section class="card d1-sec" aria-labelledby="${p}-s3">
    ${secHead(3, `Preguntas de ${D.job.company}`, "Las 3 son obligatorias.", qStatus, qDone, errs, `${p}-s3`)}
    ${choice(p, { legend: D.q[0].prompt, name: "q1", options: D.q[0].options, checked: q1 })}
    <div id="${p}-q2-a">${choice(p, { legend: D.q[1].prompt, name: "q2", options: D.q[1].options, checked: q2, error: errs ? "Responde esta pregunta." : undefined })}</div>
    ${openQuestion(p, D.q[2], { value: v3, error: errs ? "Tu respuesta supera el límite de caracteres." : undefined })}
  </section></div>`;
}

function summaryRows(s, p) {
  const noCv = s === "sin-cv", errs = s === "errores", filled = ["lista", "enviando", "error-red"].includes(s);
  const row = (n, done, err, label, value, go) => `<li class="d1-row"><span class="num-dot${done ? " done" : ""}${err ? " err" : ""}" aria-hidden="true">${done ? ic("i-check") : err ? "!" : n}</span>
    <span class="tx2"><b>${label}<span class="sr">${done ? ", listo" : err ? ", con errores" : ", pendiente"}</span></b><small class="${err ? "bad" : ""}">${value}</small></span>
    <a class="btn btn-ghost" href="#${p}-${go}" aria-label="Editar ${label.toLowerCase()}">${done ? "Editar" : "Ir"}</a></li>`;
  return `<ul class="d1-sum" aria-label="Estado de tu postulación">
    ${row(1, true, false, "Tus datos", `${D.person.name} · ${D.person.email}`, "s1")}
    ${row(2, !noCv, false, "CV", noCv ? "Falta subir o elegir un CV" : D.cvs[0].name, "s2")}
    ${row(3, filled, errs, "Preguntas", filled ? "3 de 3 respondidas" : errs ? "2 por corregir" : "1 de 3 respondidas", "s3")}
  </ul>`;
}

function rail(s, p) {
  const after = ["enviada", "cerrada", "ya-postulado"].includes(s);
  const vac = `<section class="card" aria-labelledby="${p}-vac"><div class="vh">${logo()}<div class="tx"><b id="${p}-vac">${D.job.title}</b><span>${D.job.company}</span></div></div>
    <p class="money">${D.job.salary} <small>${D.job.period}</small></p>${jobChips({ salary: false })}
    ${s === "cerrada" ? badge("neutral", "Vacante cerrada", true) : `<a class="link" href="#">Ver la vacante completa${ic("i-arrow")}</a>`}</section>`;
  if (after) return `<aside class="d1-rail" aria-label="Vacante">${vac}</aside>`;
  const sending = s === "enviando";
  return `<aside class="d1-rail" aria-label="Vacante y resumen">${vac}
    <section class="card" aria-labelledby="${p}-sum"><div class="sec-h"><h2 id="${p}-sum" style="font-size:16px;line-height:24px">Tu postulación</h2></div>
      ${summaryRows(s, p)}
      ${s === "error-red" ? networkNote(p) : ""}
      ${consent()}
      <button type="button" class="btn btn-primary btn-lg btn-block" data-go="${sending ? "enviada" : s === "lista" ? "enviando" : s === "error-red" ? "enviando" : "errores"}"${sending ? ` aria-busy="true" aria-disabled="true"` : ""}${s === "error-red" ? ` aria-describedby="${p}-net"` : ""}>${sending ? `<span class="spin" aria-hidden="true"></span>Enviando…` : s === "error-red" ? `${ic("i-refresh")}Reintentar` : `${ic("i-send")}Enviar postulación`}</button>
      ${s === "lista" || sending || s === "error-red" ? "" : `<p class="cap" style="text-align:center">Si falta algo, te llevamos directo a ese campo.</p>`}
    </section></aside>`;
}

function desktop(s) {
  const p = P(false, s);
  const after = { enviada: successState, cerrada: closedState, "ya-postulado": appliedState }[s];
  return `<div class="d1">
    <header class="d1-head"><div style="display:grid;gap:4px"><h1 tabindex="-1" ${after || s === "errores" ? "" : "data-focus"}>Postúlate a ${D.job.title}</h1><p>${D.job.company} · Revisa tus datos, elige tu CV y responde 3 preguntas.</p></div>
    <a class="btn btn-ghost" href="#">${ic("i-left")}Volver a la vacante</a></header>
    <div class="d1-grid">${after ? `<section class="card" style="padding:32px">${after(p)}</section>` : sections(s, false)}${rail(s, p)}</div></div>`;
}

function phone(s) {
  const p = P(true, s);
  const after = { enviada: successState, cerrada: closedState, "ya-postulado": appliedState }[s];
  const vac = `<section class="card vc-m" aria-labelledby="${p}-vac"><div class="vh">${logo("sm")}<div class="tx"><b id="${p}-vac">${D.job.title}</b><span>${D.job.company}</span></div></div>${jobChips()}${s === "cerrada" ? badge("neutral", "Vacante cerrada", true) : ""}</section>`;
  if (after) return phoneShell(`<div class="m-main">${vac}<section class="card">${after(p, { m: true })}</section></div>`);
  const errs = s === "errores", filled = ["lista", "enviando", "error-red"].includes(s);
  const drawer = filled ? `<div class="scrim" data-go="llenando" aria-hidden="true"></div>
    <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="${p}-dr" data-esc="llenando">
      <div class="grab" aria-hidden="true"></div>
      <div class="dh"><div><h2 id="${p}-dr" tabindex="-1" data-focus>Revisa tu postulación</h2><p class="cap">${D.job.title} · ${D.job.company}</p></div><button class="close" type="button" data-go="llenando" aria-label="Cerrar">${ic("i-x")}</button></div>
      <div class="db">${reviewBody(p, { m: true, go: { datos: "llenando", cv: "llenando", preguntas: "llenando" } })}</div>
      <div class="df">${s === "error-red" ? networkNote(p) : ""}${consent()}
        <button type="button" class="btn btn-primary btn-block" data-go="${s === "enviando" ? "enviada" : "enviando"}"${s === "enviando" ? ` aria-busy="true" aria-disabled="true"` : ""}${s === "error-red" ? ` aria-describedby="${p}-net"` : ""}>${s === "enviando" ? `<span class="spin" aria-hidden="true"></span>Enviando…` : s === "error-red" ? `${ic("i-refresh")}Reintentar` : `${ic("i-send")}Enviar postulación`}</button></div>
    </div>` : "";
  const prog = s === "sin-cv" ? `<div class="mprog"><b>1 de 3 listas</b><span>Falta tu CV y 2 preguntas</span></div>`
    : errs ? `<div class="mprog bad"><b>2 por corregir</b><span>Están marcadas arriba</span></div>`
    : filled ? `<div class="mprog"><b>3 de 3 listas</b><span>Todo listo para enviar</span></div>`
    : `<div class="mprog"><b>2 de 3 listas</b><span>Faltan 2 preguntas</span></div>`;
  return phoneShell(`<div class="m-main">
    <div style="display:grid;gap:4px"><h1 tabindex="-1" ${errs || filled ? "" : "data-focus"} style="font-size:22px;line-height:30px;font-weight:600;letter-spacing:-.01em">Postúlate a ${D.job.title}</h1><p class="muted">Revisa tus datos, elige tu CV y responde 3 preguntas.</p></div>
    ${vac}${sections(s, true)}</div>
    <div class="mbar">${prog}<button type="button" class="btn btn-primary shrink" data-go="${errs || s === "llenando" || s === "sin-cv" ? "errores" : "lista"}">Revisar y enviar</button></div>${drawer}`);
}

export function render(s, m) {
  return m ? phone(s) : desktop(s);
}
