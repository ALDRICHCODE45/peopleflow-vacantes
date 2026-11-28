// 02 · Pasos con tarjeta de vacante: a real stepper (names + states), one focused step per card,
// and a side vacancy card that also collects what you already chose.
import { D, ic, badge, btn, choice, cvOptions, fileField, openQuestion, datosList, countryOk, reviewBody, consent, successState, closedState, appliedState, networkNote, logo, jobChips, phoneShell } from "./shared.mjs";

export const file = "02-pasos-con-tarjeta-de-vacante.html";
export const title = "02 · Pasos con tarjeta de vacante";

export const states = [
  { id: "datos", label: "1 · Datos", desc: "Paso 1 de 4. El stepper nombra los cuatro pasos y su estado (hecho, actual, pendiente). Datos viene del perfil, de solo lectura, con «Editar perfil». La tarjeta de la vacante queda fija a la derecha." },
  { id: "pais", label: "Datos · sin país", desc: "Vacante remota solo para México y perfil sin país (country-gate.tsx): el aviso aparece desde el paso 1 con «Completar perfil», no hasta el final. Se puede avanzar, pero «Enviar» seguirá bloqueado." },
  { id: "cv", label: "2 · CV", desc: "Elegir CV: lista con formato, peso, fecha y «Sugerido» / «Ya lo usaste»; a la derecha, la vista previa de metadatos del elegido con «Descargar». Subir otro debajo. La tarjeta lateral ya muestra el CV elegido." },
  { id: "sin-cv", label: "CV · biblioteca vacía", desc: "Sin CVs: la tarjeta explica qué pasa y el FileField es la acción principal (al subir queda elegido)." },
  { id: "preguntas", label: "3 · Preguntas", desc: "Las preguntas de la empresa en una tarjeta: opción única con ChoiceList y abierta con contador. Cada una dice «Obligatoria»." },
  { id: "errores", label: "Preguntas · errores", desc: "«Continuar» con huecos: el stepper marca el paso con «2 por responder», cada campo muestra su error (role=alert, aria-describedby) y el foco va al primer campo inválido (como hoy)." },
  { id: "resumen", label: "4 · Resumen", desc: "Revisión con «Editar» por sección (vuelve a ese paso y regresa aquí con «Continuar»), la línea de qué recibe la empresa y «Enviar postulación»." },
  { id: "enviando", label: "Enviando", desc: "«Enviando…» con spinner y aria-busy; «Atrás» y «Editar» quedan inactivos." },
  { id: "enviada", label: "Enviada", desc: "El stepper se completa y la tarjeta del paso se vuelve la confirmación con qué sigue y «Ver mi postulación»." },
  { id: "error-red", label: "Error de red", desc: "Sin respuesta: el error vive en el pie de la tarjeta junto a «Reintentar» (misma clave, no duplica)." },
  { id: "cerrada", label: "Vacante cerrada", desc: "La vacante dejó de recibir postulaciones: el stepper desaparece (ya no hay pasos que hacer) y la tarjeta lateral marca «Vacante cerrada»." },
  { id: "ya-postulado", label: "Ya te postulaste", desc: "already_applied: estado de la postulación existente y «Ver mi postulación»." },
];

export const css = `
.d2{display:grid;gap:24px;max-width:1120px;margin:0 auto}
.d2-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
.d2-head h1{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.02em}
.d2-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:24px;align-items:start}
.d2-aside{position:sticky;top:24px;display:grid;gap:16px}
.stepper{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:0;padding:8px;border-radius:22px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.stepper{grid-template-columns:minmax(0,1fr) repeat(calc(var(--n,4) - 1),minmax(0,1.2fr))}
.stepper li{display:flex;align-items:center;gap:8px;min-width:0}
.stepper li+li::before{content:"";flex:0 0 32px;height:2px;border-radius:2px;background:var(--border)}
.stepper li.done+li::before{background:var(--sel)}
.stepper .st{flex:1;min-width:0}
.st{display:flex;align-items:center;gap:10px;width:100%;min-height:56px;padding:8px 12px;border:0;border-radius:16px;background:transparent;text-align:left}
button.st:hover{background:var(--muted)}
.st .tx2 b{font-size:14px}
.st .tx2 small{white-space:nowrap}
li[aria-current="step"] .st{background:color-mix(in oklab,var(--primary) 8%,var(--card));box-shadow:inset 0 0 0 1px color-mix(in oklab,var(--primary) 30%,transparent)}
li[aria-current="step"] .num-dot:not(.err){background:var(--sel);color:var(--on-sel)}
li.todo .tx2 b{color:var(--muted-foreground);font-weight:500}
.st small.bad{color:var(--status-danger);font-weight:500}
.stepcard{padding:0;gap:0}
.stepcard .sc-h{display:grid;gap:4px;padding:24px 24px 0}
.stepcard .eyebrow{font-size:12px;line-height:16px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--primary-text)}
.stepcard h2{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.01em}
.stepcard .sc-h p{color:var(--muted-foreground)}
.stepcard .sc-b{display:grid;gap:20px;padding:20px 24px 24px}
.stepcard .sc-f{display:flex;align-items:center;gap:12px;padding:16px 24px;border-top:1px solid color-mix(in oklab,var(--border) 70%,transparent)}
.stepcard .sc-f .end{margin-left:auto;display:flex;align-items:center;gap:12px}
.cvgrid{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:20px;align-items:start}
.prev{display:grid;gap:12px;padding:16px;border-radius:18px;background:color-mix(in oklab,var(--muted) 60%,var(--card));box-shadow:inset 0 0 0 1px var(--border)}
.prev .sheet{display:grid;gap:6px;padding:14px;border-radius:12px;background:var(--card);box-shadow:0 0 0 1px var(--border)}
.prev .sheet i{display:block;height:6px;border-radius:4px;background:var(--muted)}
.prev dl{display:grid;gap:8px}
.prev dt{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.prev dd{font-size:13px;line-height:18px;font-weight:500}
.mini{display:grid;gap:0}
.mini li{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid color-mix(in oklab,var(--border) 70%,transparent)}
.mini li:first-child{border-top:0;padding-top:0}
.mini .i{margin-top:2px;color:var(--muted-foreground)}
.mini .ok .i{color:var(--status-success)}
.mini b{display:block;font-size:13px;line-height:18px;font-weight:500}
.mini span{display:block;font-size:12px;line-height:16px;color:var(--muted-foreground);overflow-wrap:anywhere}
/* phone */
.mstep{display:grid;gap:8px}
.mstep .row{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.mstep .row b{font-size:15px;line-height:22px;font-weight:600}
.mstep .row span{font-size:12px;color:var(--muted-foreground)}
.mstep ol{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.mstep li{display:grid;gap:4px;font-size:11px;line-height:14px;color:var(--muted-foreground);font-weight:500}
.mstep li::before{content:"";height:4px;border-radius:4px;background:var(--border)}
.mstep li.done::before{background:var(--sel)}
.mstep li[aria-current="step"]{color:var(--foreground);font-weight:600}
.mstep li[aria-current="step"]::before{background:var(--sel)}
.mstep li.err{color:var(--status-danger)}
.mstep li.err::before{background:var(--destructive)}
.mvac{display:flex;gap:12px;align-items:center;padding:12px;border-radius:18px;background:var(--card);box-shadow:0 0 0 1px var(--border)}
.mvac .tx{display:grid;min-width:0;flex:1}
.mvac b{font-size:14px;line-height:20px;font-weight:600}
.mvac span{font-size:12px;line-height:16px;color:var(--muted-foreground)}
.mvac .money{font-size:13px;line-height:18px;font-weight:600;color:var(--foreground)}
.ph .stepcard .sc-h{padding:16px 16px 0}
.ph .stepcard .sc-b{padding:16px}
.ph .stepcard h2{font-size:19px;line-height:26px}
.ph .cvgrid{grid-template-columns:minmax(0,1fr)}
.locked{pointer-events:none}
`;

const NAMES = ["Datos", "CV", "Preguntas", "Resumen"];
const IDS = ["datos", "cv", "preguntas", "resumen"];
const pos = s => ({ datos: 0, pais: 0, cv: 1, "sin-cv": 1, preguntas: 2, errores: 2, resumen: 3, enviando: 3, "error-red": 3 })[s];
const P = (m, s) => `${m ? "m" : "d"}-${s}`;

function stepper(s) {
  const c = pos(s), all = s === "enviada";
  return `<nav aria-label="Pasos de la postulación"><ol class="stepper">${NAMES.map((n, i) => {
    const done = all || i < c, cur = !all && i === c, err = cur && (s === "errores" || s === "pais");
    const sub = done ? "Listo" : err ? (s === "errores" ? "2 por responder" : "Falta tu país") : cur ? "En curso" : "Pendiente";
    const dot = `<span class="num-dot${done ? " done" : ""}${err ? " err" : ""}" aria-hidden="true">${done ? ic("i-check") : err ? "!" : i + 1}</span>`;
    const body = `${dot}<span class="tx2"><b>${n}</b><small${err ? ` class="bad"` : ""}>${sub}</small></span>`;
    const cls = done ? "done" : cur ? "cur" : "todo";
    return `<li class="${cls}"${cur ? ` aria-current="step"` : ""}>${done && !all && s !== "enviando" ? `<button type="button" class="st" data-go="${IDS[i]}" aria-label="${n}, listo. Volver a este paso">${body}</button>` : `<span class="st">${body}</span>`}</li>`;
  }).join("")}</ol></nav>`;
}
function mstepper(s) {
  const c = pos(s);
  return `<nav class="mstep" aria-label="Pasos de la postulación"><div class="row"><b>${NAMES[c]}</b><span>Paso ${c + 1} de 4</span></div><ol>${NAMES.map((n, i) => {
    const done = i < c, cur = i === c, err = cur && (s === "errores" || s === "pais");
    return `<li class="${done ? "done" : ""}${err ? " err" : ""}"${cur ? ` aria-current="step"` : ""}>${n}<span class="sr">${done ? ", listo" : cur ? (err ? ", con pendientes" : ", paso actual") : ", pendiente"}</span></li>`;
  }).join("")}</ol></nav>`;
}

function body(s, p, m) {
  if (s === "datos" || s === "pais") return `${s === "pais" ? `<dl class="kv">
      <div><dt>${ic("i-user")}Nombre completo</dt><dd>${D.person.name}</dd></div><div><dt>${ic("i-mail")}Correo electrónico</dt><dd>${D.person.email}</dd></div>
      <div><dt>${ic("i-phone")}Teléfono</dt><dd class="num">${D.person.phone}</dd></div><div><dt>${ic("i-pin")}Ubicación</dt><dd class="muted" style="font-weight:400">Sin país en tu perfil</dd></div></dl>
      <div class="note warn" role="status">${ic("i-alert")}<div class="tx"><b>Agrega tu país en tu perfil para postularte.</b><span>Esta vacante solo acepta postulantes de: México.</span><div class="acts">${btn("Completar perfil", { kind: "outline", href: "#", icon: "i-pencil" })}</div></div></div>`
    : `${datosList({ m })}${countryOk()}`}
    <p class="quiet">${ic("i-info")}<span>Para cambiar algo, <a class="link" href="#" style="min-height:24px">edita tu perfil${ic("i-arrow")}</a>. Volverás a este paso con tus avances.</span></p>`;
  if (s === "cv") return `<div class="cvgrid">
      ${choice(p, { legend: "Elige un CV de tu biblioteca", name: "cv", options: cvOptions(), checked: "cv1", req: false, describedBy: `${p}-cvh` })}
      <aside class="prev" aria-labelledby="${p}-pv"><h3 id="${p}-pv" style="font-size:13px;line-height:18px;font-weight:600">CV elegido</h3>
        <div style="display:flex;gap:12px;align-items:center"><span class="ft lg f-PDF" aria-hidden="true">PDF</span><b style="font-weight:600;overflow-wrap:anywhere">${D.cvs[0].name}</b></div>
        <dl><div><dt>Formato y peso</dt><dd>PDF · ${D.cvs[0].size}</dd></div><div><dt>Subido</dt><dd>${D.cvs[0].date}</dd></div><div><dt>Uso</dt><dd>Aún no lo usas en otras postulaciones</dd></div></dl>
        ${btn("Descargar para revisarlo", { kind: "outline", href: "#", icon: "i-download", cls: "btn-block" })}</aside></div>
    <p class="hint" id="${p}-cvh">Es obligatorio. «Sugerido» es tu CV más reciente.</p>
    ${fileField(p, { m, label: "¿No está aquí? Sube un CV nuevo" })}`;
  if (s === "sin-cv") return `<div class="state" style="gap:12px"><span class="tile mut">${ic("i-cv")}</span><div style="display:grid;gap:4px"><h3 style="font-size:16px;line-height:24px;font-weight:600">Todavía no tienes un CV</h3><p class="muted">Sube tu CV para completar esta postulación. Se agregará a tu biblioteca y quedará seleccionado para esta vacante.</p></div></div>
    ${fileField(p, { m, empty: true, label: "Sube tu CV" })}`;
  if (s === "preguntas" || s === "errores") {
    const e = s === "errores";
    return `${e ? `<p class="er" role="alert">${ic("i-alert")}Faltan 2 respuestas. Están marcadas abajo.</p>` : ""}
      ${choice(p, { legend: D.q[0].prompt, name: "q1", options: D.q[0].options, checked: 2 })}
      ${choice(p, { legend: D.q[1].prompt, name: "q2", options: D.q[1].options, checked: null, error: e ? "Responde esta pregunta." : undefined })}
      ${openQuestion(p, D.q[2], { value: "", error: e ? "Responde esta pregunta." : undefined })}`;
  }
  if (["resumen", "enviando", "error-red"].includes(s)) return `${reviewBody(p, { m })}${consent()}`;
  return "";
}

const META = {
  datos: ["Tus datos", "Vienen de tu perfil de candidato. La empresa los verá tal cual."],
  pais: ["Tus datos", "Vienen de tu perfil de candidato. La empresa los verá tal cual."],
  cv: ["Elige tu CV", "Selecciona el CV que recibirá el equipo."],
  "sin-cv": ["Sube tu CV", "Lo necesitas para postularte."],
  preguntas: [`Preguntas de ${D.job.company}`, "Las 3 son obligatorias."],
  errores: [`Preguntas de ${D.job.company}`, "Las 3 son obligatorias."],
  resumen: ["Revisa y envía", "Revisa tus datos, tu CV y tus respuestas antes de enviar."],
  enviando: ["Revisa y envía", "Revisa tus datos, tu CV y tus respuestas antes de enviar."],
  "error-red": ["Revisa y envía", "Revisa tus datos, tu CV y tus respuestas antes de enviar."],
};
const NEXT = { datos: "cv", pais: "cv", cv: "preguntas", "sin-cv": "cv", preguntas: "resumen", errores: "resumen", resumen: "enviando", enviando: "enviada", "error-red": "enviando" };
const BACK = { cv: "datos", "sin-cv": "datos", preguntas: "cv", errores: "cv", resumen: "preguntas", enviando: "preguntas", "error-red": "preguntas" };

function stepCard(s, p, m) {
  const c = pos(s), [h, d] = META[s], sending = s === "enviando";
  const fwdLabel = sending ? `<span class="spin" aria-hidden="true"></span>Enviando…` : s === "error-red" ? `${ic("i-refresh")}Reintentar` : c === 3 ? `${ic("i-send")}Enviar postulación` : `Continuar${ic("i-arrow")}`;
  const fwd = `<button type="button" class="btn btn-primary${m ? "" : " btn-lg"}" data-go="${s === "errores" ? "errores" : NEXT[s]}"${sending ? ` aria-busy="true" aria-disabled="true"` : ""}${s === "error-red" ? ` aria-describedby="${p}-net"` : ""}>${fwdLabel}</button>`;
  const back = BACK[s] ? `<button type="button" class="btn btn-outline${m ? " shrink" : ""}" data-go="${BACK[s]}"${sending ? ` aria-disabled="true"` : ""}>${ic("i-left")}Atrás</button>` : "";
  const card = `<section class="card stepcard" aria-labelledby="${p}-h">
    <div class="sc-h"><p class="eyebrow">Paso ${c + 1} de 4</p><h2 id="${p}-h" tabindex="-1" ${s === "errores" ? "" : "data-focus"}>${h}</h2><p>${d}</p></div>
    <div class="sc-b${sending ? " locked" : ""}"${sending ? ` aria-busy="true" inert` : ""}>${body(s, p, m)}${m && s === "error-red" ? networkNote(p) : ""}</div>
    ${m ? "" : `<div class="sc-f">${back}<div class="end">${s === "error-red" ? `<div style="max-width:420px">${networkNote(p)}</div>` : ""}${fwd}</div></div>`}
  </section>`;
  return { card, fwd, back };
}

function aside(s, p) {
  const done = pos(s) ?? 4;
  const closed = s === "cerrada";
  const list = ["enviada", "cerrada", "ya-postulado"].includes(s) ? "" : `<section class="card" aria-labelledby="${p}-tp" style="gap:12px"><h2 id="${p}-tp" style="font-size:15px;line-height:22px;font-weight:600">Tu postulación</h2>
    <ul class="mini">
      <li class="${done > 0 ? "ok" : ""}">${ic(done > 0 ? "i-checkc" : "i-user")}<div><b>Datos</b><span>${done > 0 ? `${D.person.name}` : "En curso"}</span></div></li>
      <li class="${done > 1 ? "ok" : ""}">${ic(done > 1 ? "i-checkc" : "i-cv")}<div><b>CV</b><span>${done > 1 || s === "cv" ? D.cvs[0].name : "Pendiente"}</span></div></li>
      <li class="${done > 2 ? "ok" : ""}">${ic(done > 2 ? "i-checkc" : "i-list")}<div><b>Preguntas</b><span>${done > 2 ? "3 de 3 respondidas" : done === 2 ? (s === "errores" ? "1 de 3 respondidas" : "1 de 3 respondidas") : "3 preguntas"}</span></div></li>
    </ul></section>`;
  return `<aside class="d2-aside" aria-label="Vacante">
    <section class="card" aria-labelledby="${p}-vac"><div class="vh">${logo("lg")}<div class="tx"><b id="${p}-vac">${D.job.title}</b><span>${D.job.company}</span><span>${D.job.published}</span></div></div>
      <p class="money">${D.job.salary} <small>${D.job.period}</small></p>${jobChips({ salary: false })}
      ${closed ? badge("neutral", "Vacante cerrada", true) : `<a class="link" href="#">Ver la vacante completa${ic("i-arrow")}</a>`}</section>
    ${list}</aside>`;
}

function desktop(s) {
  const p = P(false, s);
  const after = { enviada: successState, cerrada: closedState, "ya-postulado": appliedState }[s];
  return `<div class="d2">
    <header class="d2-head"><h1>Postularme</h1><a class="btn btn-ghost" href="#">${ic("i-left")}Volver a la vacante</a></header>
    ${s === "cerrada" || s === "ya-postulado" ? "" : stepper(s)}
    <div class="d2-grid">${after ? `<section class="card" style="padding:32px">${after(p)}</section>` : stepCard(s, p, false).card}${aside(s, p)}</div></div>`;
}

function phone(s) {
  const p = P(true, s);
  const after = { enviada: successState, cerrada: closedState, "ya-postulado": appliedState }[s];
  const vac = `<section class="mvac" aria-label="Vacante">${logo("sm")}<div class="tx"><b>${D.job.title}</b><span>${D.job.company} · ${D.job.mode}</span><span class="money">${D.job.salary} <span style="display:inline;font-weight:500">${D.job.period}</span></span></div>${s === "cerrada" ? badge("neutral", "Cerrada", true) : ""}</section>`;
  if (after) return phoneShell(`<div class="m-main">${vac}<section class="card">${after(p, { m: true })}</section></div>`);
  const { card, fwd, back } = stepCard(s, p, true);
  return phoneShell(`<div class="m-main">${vac}${mstepper(s)}${card}</div><div class="mbar">${back}${fwd}</div>`);
}

export function render(s, m) { return m ? phone(s) : desktop(s); }
