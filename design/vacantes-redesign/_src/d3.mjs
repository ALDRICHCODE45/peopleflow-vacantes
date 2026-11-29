// 03 · Filtros por grupo en el encabezado: a brand-forward header (lavender gradient + soft purple glow, echoing the
// candidate dashboard) holding search + location; under it one filter bar = modality segmented + 4 grouped popovers
// (Ubicación, Condiciones, Salario, Tu perfil). Each panel holds its group's real fields and applies live.
// No sidebar, no drawer. Extends the audit log's «Filter bar with chips» recipe (name + count on the button, values in chips).
import { ic, esc, OPT, segModes, sortSel, achip, vlist, pager, desktopShell, frameD, frameM, phonePage, phoneSheet, mcss,
  radioChips, radioList, toggleChips, numField, selectField, comboTags, salaryFields, S_A, S_C, LIST_A, LIST_C } from "./shared.mjs";

export const file = "03-filtros-por-grupo-en-el-encabezado.html";
export const title = "03 · Filtros por grupo en el encabezado";

export const css = mcss + `
.bh{position:relative;margin:20px 24px 0;padding:28px 32px;border-radius:24px;display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:24px 40px;align-items:end;overflow:hidden;
  background:radial-gradient(42% 150% at 100% 0%,color-mix(in oklab,var(--primary-text) var(--brand-glow-a),transparent),transparent 70%),radial-gradient(34% 120% at 0% 100%,color-mix(in oklab,var(--primary-text) var(--brand-glow-b),transparent),transparent 72%),linear-gradient(135deg,var(--brand-selected-bg),var(--brand-wash));
  box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,var(--border)),0 10px 24px -18px color-mix(in srgb,var(--primary) 55%,transparent)}
.dark .bh,.dark .m-hero.brand{box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 34%,var(--border))}
.bh h1{font-size:30px;line-height:38px;font-weight:600;letter-spacing:-.025em;margin-top:6px}
.bh .sub{margin-top:4px;font-size:15px;line-height:24px;color:var(--muted-foreground)}
.bh .sbar{grid-column:1 / -1}
.bh-stat{display:grid;gap:2px;justify-items:end;text-align:right}
.bh-stat b{font-size:40px;line-height:44px;font-weight:600;letter-spacing:-.03em;color:var(--primary-text);font-variant-numeric:tabular-nums}
.bh-stat span{font-size:13px;line-height:18px;color:var(--muted-foreground)}
.sbar{display:flex;align-items:center;padding:6px;border-radius:22px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.sbar .f{display:flex;align-items:center;gap:10px;flex:1;min-width:0;min-height:48px;padding:0 16px;border-radius:16px}
.sbar .f:focus-within{background:var(--brand-wash)}
.sbar .f .i{color:var(--brand-accent);width:18px;height:18px}
.sbar .f input{flex:1;min-width:0;border:0;background:transparent;outline:none;font-size:16px}
.sbar .f input::placeholder{color:var(--muted-foreground)}
.sbar .f.loc{flex:0 0 320px}
.sbar .dv{width:1px;height:28px;background:var(--border)}
.sbar .btn{min-height:48px;padding:0 24px}
.gbar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px;padding:12px 24px;background:color-mix(in srgb,var(--background) 94%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-bottom:1px solid var(--border)}
.frame-d:not(.vp) .gbar{position:relative}
.gbar .count{margin-left:2px}
.lst{display:flex;flex-direction:column;gap:16px;padding:20px 24px 32px}
.lst .res-h .l{display:flex;align-items:baseline;gap:12px}
.lst h2{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.015em}
.pop.panel{width:min(600px,calc(100vw - 2rem));gap:16px}
.panel .cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px}
.panel .cols>div{display:flex;flex-direction:column;gap:16px;min-width:0}
.panel .rlist{max-height:none}
.m-hero.brand{margin:12px 12px 0;border-radius:22px;padding:18px 16px 16px;background:radial-gradient(60% 140% at 100% 0%,color-mix(in oklab,var(--primary-text) var(--brand-glow-a),transparent),transparent 70%),linear-gradient(135deg,var(--brand-selected-bg),var(--brand-wash));box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,var(--border))}
.m-hero.brand p.s{margin-top:2px;font-size:13px;line-height:18px;color:var(--muted-foreground)}
.gtabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:12px 8px 4px}
.gtabs .opt{justify-content:center}
`;

const groupCounts = S => ({ ubic: S.states.length, cond: 0, sal: S.from ? 1 : 0, perfil: S.lang.length });

function gbtn({ icon, label, count = 0, open = false, panel = "" }) {
  return `<span class="anchor"><span class="pchip${count ? " on" : ""}${open ? " open" : ""}"><button type="button" aria-haspopup="dialog" aria-expanded="${open}" aria-label="${label}${count ? `, ${count} activo${count > 1 ? "s" : ""}` : ""}">${ic(icon, "lead")}${label}${count ? `<span class="count">${count}</span>` : ""}${ic("i-down", "chev")}</button></span>${panel}</span>`;
}

const liveFoot = (count, group) => `<div class="pop-f"><p class="live"><span>Se aplica al momento · <b style="color:var(--foreground)">${count}</b> vacantes</span></p><button type="button" class="btn btn-ghost">Limpiar ${group}</button></div>`;

const panelCond = p => `<div class="pop panel" style="left:-120px" role="dialog" aria-labelledby="${p}-pc-t">
  <div class="pop-h"><div><b id="${p}-pc-t">Condiciones</b><p>Jornada, tipo de contrato y área profesional.</p></div><button type="button" class="close" aria-label="Cerrar">${ic("i-x")}</button></div>
  <div class="cols"><div>
    <div class="fld"><span class="lb">Jornada</span>${radioChips("Jornada", ["Todas", ...OPT.sched], "Todas")}</div>
    <div class="fld"><span class="lb">Tipo de contrato</span>${radioChips("Tipo de contrato", ["Todos", ...OPT.contract], "Todos")}</div></div>
    <div><div class="fld"><span class="lb">Área profesional</span>${radioList("Área profesional", ["Todas las áreas", ...OPT.area], "Todas las áreas", 5)}</div></div></div>
  ${liveFoot(37, "condiciones")}</div>`;

const panelPerfil = p => `<div class="pop panel" role="dialog" aria-labelledby="${p}-pp-t" style="left:auto;right:0">
  <div class="pop-h"><div><b id="${p}-pp-t">Tu perfil</b><p>Muestra vacantes que encajan con lo que sabes hacer.</p></div><button type="button" class="close" aria-label="Cerrar">${ic("i-x")}</button></div>
  <div class="cols"><div>
    <div class="fld"><span class="lb">Idiomas</span>${toggleChips("Idiomas", OPT.languages, ["Inglés"])}<button type="button" class="more" style="align-self:flex-start">Ver todos los idiomas${ic("i-down")}</button><p class="hint">Vacantes que piden alguno de estos idiomas.</p></div>
    <div class="fld"><span class="lb">Seniority</span>${toggleChips("Seniority", OPT.seniority, [])}</div></div>
    <div>${numField(p, "yrs", "Tus años de experiencia", "", "Vacantes cuyo mínimo de experiencia cumples o que no piden un mínimo.")}
      ${selectField(p, "edu", "Tu nivel de estudios", "Todos los niveles", { hint: "Vacantes cuyo mínimo de estudios cumples o que no piden un mínimo." })}</div></div>
  ${liveFoot(21, "tu perfil")}</div>`;

function header(p, S) {
  return `<section class="bh" aria-labelledby="${p}-h1">
    <div><p class="eyebrow">Bolsa de trabajo</p><h1 id="${p}-h1">Encuentra tu próximo trabajo</h1><p class="sub">Busca por puesto y lugar; afina con los filtros de abajo.</p></div>
    <p class="bh-stat" role="status"><b>${S.count}</b><span>${S.count === 1 ? "vacante" : "vacantes"} con tu búsqueda</span></p>
    <form class="sbar" role="search" aria-label="Buscar vacantes" onsubmit="return false">
      <label class="f">${ic("i-search")}<span class="sr">Puesto o palabra clave</span><input placeholder="Puesto o palabra clave" autocomplete="off"></label>
      <span class="dv" aria-hidden="true"></span>
      <label class="f loc">${ic("i-pin")}<span class="sr">Estado o municipio</span><input placeholder="Estado o municipio" value="${S.states[0] || ""}" autocomplete="off"></label>
      <button type="submit" class="btn btn-primary">${ic("i-search")}Buscar</button></form></section>`;
}

function gbar(p, S, { open = "" } = {}) {
  const c = groupCounts(S);
  return `<div class="gbar" role="toolbar" aria-label="Filtros">${segModes(p, S.mode)}<span class="vsep" aria-hidden="true"></span>
    ${gbtn({ icon: "i-pin", label: "Ubicación", count: c.ubic })}
    ${gbtn({ icon: "i-brief", label: "Condiciones", count: c.cond, open: open === "cond", panel: open === "cond" ? panelCond(p) : "" })}
    ${gbtn({ icon: "i-cash", label: "Salario", count: c.sal })}
    ${gbtn({ icon: "i-user", label: "Tu perfil", count: open === "perfil" ? 1 : c.perfil, open: open === "perfil", panel: open === "perfil" ? panelPerfil(p) : "" })}</div>`;
}

function listArea(p, S, keys, { withPager = false, draftLang = false } = {}) {
  const lang = draftLang ? ["Inglés"] : S.lang;
  const chips = [...S.states.map(s => achip("Ubicación", s)), S.from ? achip("Salario", `desde $${S.from} MXN mensual bruto`) : "", ...lang.map(l => achip("Idiomas", l))].filter(Boolean).join("");
  return `<div class="lst">
    ${chips ? `<div class="applied" role="group" aria-label="Filtros activos">${chips}<button type="button" class="btn btn-link">Limpiar todo</button></div>` : ""}
    <div class="res-h"><div class="l"><h2>Vacantes disponibles</h2></div>${sortSel(p)}</div>
    ${vlist(keys, { p })}
    ${withPager ? pager({ from: 1, to: S.count, total: S.count, page: 1, pages: 1 }) : ""}</div>`;
}

const mHero = (p, S) => `<section class="m-hero brand" aria-labelledby="${p}-h1"><p class="eyebrow">Bolsa de trabajo</p><h1 id="${p}-h1">Encuentra tu próximo trabajo</h1><p class="s"><b style="color:var(--primary-text)">${S.count}</b> vacantes con tu búsqueda</p></section>`;

export function render() {
  const A = frameD({ label: "Escritorio 1440 · arriba de la página · panel «Condiciones» abierto", vp: true,
    note: "<b>Estado:</b> Híbrido + Ciudad de México (37 vacantes). El encabezado de marca (degradado lavanda y brillo morado, como «Siguiente paso» del dashboard) lleva la búsqueda y la cifra (S1). Debajo, una sola barra: modalidad segmentada y cuatro grupos. Cada botón dice el nombre del grupo y cuántos valores tiene; los valores viven en los chips (misma regla que la barra de filtros de la bitácora). El panel junta los campos del grupo y aplica al momento: el pie dice cuántas vacantes quedan (S3).",
    body: desktopShell(header("a", S_A) + gbar("a", S_A, { open: "cond" }) + listArea("a", S_A, LIST_A)) });
  const B = frameD({ label: "Escritorio 1440 · oscuro · panel «Tu perfil» abierto", vp: true, dark: true,
    note: "<b>Estado:</b> acabas de marcar Inglés en «Tu perfil»: el botón ya cuenta 1, el chip «Idiomas: Inglés» aparece abajo y la lista quedó en 21. En oscuro el encabezado pasa a los tintes oscuros de la escalera (11 % y 24 %) y al brillo del 22 %, con anillo morado en lugar de sombra.",
    body: desktopShell(header("b", { ...S_A, count: 21 }) + gbar("b", S_A, { open: "perfil" }) + listArea("b", S_A, LIST_A, { draftLang: true })) });
  const C = frameD({ label: "Escritorio 1440 · filtros aplicados, lista corta · la página termina en el paginador", vp: false,
    note: "<b>Estado:</b> Híbrido + Ciudad de México + Salario desde $20,000 + Inglés = 3 vacantes. Sin columna ni panel lateral, la página termina en el paginador (S4). Los chips muestran el valor completo (Salario con moneda, periodo y base) con «Limpiar todo».",
    body: desktopShell(header("c", S_C) + gbar("c", S_C) + listArea("c", S_C, LIST_C, { withPager: true })),
    end: "Fin de la página · 0 px de scroll después del paginador" });

  const sheetBody = `<div class="gtabs" role="tablist" aria-label="Grupos de filtros">${["Ubicación", "Condiciones", "Salario", "Tu perfil"].map((g, i) => `<button type="button" class="opt" role="tab" aria-selected="${g === "Condiciones"}">${ic("i-check")}${g}${i === 0 ? ' <span class="count soft">1</span>' : ""}</button>`).join("")}</div>
    <div role="tabpanel" style="display:flex;flex-direction:column;gap:16px;padding:12px 8px 20px">
      <div class="fld"><span class="lb">Jornada</span>${radioChips("Jornada", ["Todas", ...OPT.sched], "Medio tiempo")}</div>
      <div class="fld"><span class="lb">Tipo de contrato</span>${radioChips("Tipo de contrato", ["Todos", ...OPT.contract], "Todos")}</div>
      <div class="fld"><span class="lb">Área profesional</span>${radioList("Área profesional", ["Todas las áreas", ...OPT.area], "Todas las áreas", 6)}</div></div>`;
  const m1 = frameM({ label: "Teléfono 390 · lista (desplázala)", note: "El encabezado de marca se reduce a una tarjeta lavanda con la cifra; la barra compacta (búsqueda + «Filtros (2)») queda fija al bajar; modalidad segmentada debajo.",
    body: phonePage({ p: "m1", S: S_A, hero: mHero("m1", S_A) }) });
  const m2 = frameM({ label: "Teléfono 390 · hoja «Filtros» por grupos", lock: true, note: "La hoja usa los mismos cuatro grupos que la barra de escritorio, como pestañas: un grupo a la vez, sin scroll largo. Pie fijo con «Ver 12 vacantes».",
    body: phonePage({ p: "m2", S: S_A, hero: mHero("m2", S_A), sheet: phoneSheet({ p: "m2", sub: "2 aplicados · Medio tiempo por aplicar", cta: "Ver 12 vacantes", body: sheetBody }) }) });
  const m3 = frameM({ label: "Teléfono 390 · oscuro · final de la lista", dark: true, scrollTo: "end", note: "3 resultados: la página termina en «Página 1 de 1».",
    body: phonePage({ p: "m3", S: S_C, list: LIST_C, hero: mHero("m3", S_C) }) });
  return `${A}${B}${C}<div class="phones">${m1}${m2}${m3}</div>`;
}
