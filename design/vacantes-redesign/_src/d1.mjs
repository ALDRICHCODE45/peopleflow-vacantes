// 01 · Barra y panel de filtros (research §1A, hybrid): compact lavender hero with keywords + location and the count;
// one toolbar = modality segmented + 4 popover chips that show their value + a prominent «Todos los filtros · n»
// that opens a right drawer (collapsible sections, pinned «Limpiar» / «Ver N vacantes»). Full-width cards, no column.
import { ic, esc, segModes, sortSel, achip, vlist, pager, desktopShell, frameD, frameM, phonePage, phoneSheet, mcss,
  salaryFields, secUbicacion, secCondiciones, secSalario, secPerfil, S_A, S_C, LIST_A, LIST_C } from "./shared.mjs";

export const file = "01-barra-y-panel-de-filtros.html";
export const title = "01 · Barra y panel de filtros";

export const css = mcss + `
.h1hero{position:relative;padding:24px 24px 20px;background:radial-gradient(38% 160% at 100% 0%,color-mix(in oklab,var(--primary-text) var(--brand-glow-a),transparent),transparent 72%),radial-gradient(30% 120% at 0% 100%,color-mix(in oklab,var(--primary-text) var(--brand-glow-b),transparent),transparent 70%),var(--brand-hero);border-bottom:1px solid color-mix(in oklab,var(--primary) 12%,var(--border))}
.h1hero .r1{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:16px}
.h1hero h1{font-size:28px;line-height:36px;font-weight:600;letter-spacing:-.02em;margin-top:4px}
.sbar{display:flex;align-items:center;gap:0;padding:6px;border-radius:22px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.sbar .f{display:flex;align-items:center;gap:10px;flex:1;min-width:0;min-height:44px;padding:0 14px;border-radius:16px}
.sbar .f:focus-within{background:var(--brand-wash)}
.sbar .f .i{color:var(--brand-accent)}
.sbar .f input{flex:1;min-width:0;border:0;background:transparent;outline:none;font-size:15px}
.sbar .f input::placeholder{color:var(--muted-foreground)}
.sbar .f.loc{flex:0 0 260px}
.h1hero .r2{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:center}
.segb.tall{min-height:56px;padding:6px;border-radius:22px;box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.segb.tall button{min-height:44px;padding:0 14px;border-radius:16px}
.sbar .dv{width:1px;height:28px;background:var(--border)}
.sbar .btn{min-height:44px;padding:0 22px}
.fbar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:14px 24px;background:color-mix(in srgb,var(--background) 94%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-bottom:1px solid var(--border)}
.lst{display:flex;flex-direction:column;gap:16px;padding:20px 24px 32px}
.fbar{gap:8px}
.fbar .sortw{margin-left:auto}
.lst h2{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.015em}
.pop.wide{width:420px}
.frame-d:not(.vp) .fbar{position:relative}
`;

const n = S => S.states.length + (S.from ? 1 : 0) + S.lang.length + (S.mode !== "Todas" ? 1 : 0);

function hero(p, S) {
  return `<section class="h1hero" aria-labelledby="${p}-h1">
  <div class="r1"><div><p class="eyebrow">Bolsa de trabajo</p><h1 id="${p}-h1">Encuentra tu próximo trabajo</h1></div>
    <p class="res-c" role="status"><b>${S.count}</b> ${S.count === 1 ? "vacante coincide" : "vacantes coinciden"} con tu búsqueda</p></div>
  <div class="r2"><form class="sbar" role="search" aria-label="Buscar vacantes" onsubmit="return false">
    <label class="f">${ic("i-search")}<span class="sr">Puesto o palabra clave</span><input placeholder="Puesto o palabra clave" autocomplete="off"></label>
    <span class="dv" aria-hidden="true"></span>
    <label class="f loc">${ic("i-pin")}<span class="sr">Estado o municipio</span><input placeholder="Estado o municipio" value="${S.states[0] || ""}" autocomplete="off"></label>
    <button type="submit" class="btn btn-primary">${ic("i-search")}Buscar</button></form>
    ${segModes(p, S.mode, "tall")}</div></section>`;
}

function chip({ icon, k, v, open = false, focus = false, pop = "" }) {
  const on = !!v;
  return `<span class="anchor"><span class="pchip${on ? " on" : ""}${open ? " open" : ""}"><button type="button" aria-haspopup="dialog" aria-expanded="${open}"${focus ? ' class="is-focus"' : ""}>${ic(icon, "lead")}${on ? `<span class="sr">${k}: </span>${esc(v)}` : k}${ic("i-down", "chev")}</button>${on ? `<button type="button" class="x" aria-label="Quitar filtro ${k}: ${esc(v)}">${ic("i-x")}</button>` : ""}</span>${pop}</span>`;
}

function toolbar(p, S, { salaryOpen = false, focusContrato = false } = {}) {
  const pop = salaryOpen ? `<div class="pop wide" role="dialog" aria-labelledby="${p}-pop-t">
    <div class="pop-h"><div><b id="${p}-pop-t">Salario</b><p>Puedes indicar uno o ambos montos. Los límites están incluidos.</p></div><button type="button" class="close" aria-label="Cerrar">${ic("i-x")}</button></div>
    ${salaryFields(p, { from: "20,000", focus: true })}
    <div class="pop-f"><p class="live">Se aplica con Enter o al salir del campo</p><button type="button" class="btn btn-ghost">Limpiar</button></div></div>` : "";
  return `<div class="fbar" role="toolbar" aria-label="Filtros">
    ${chip({ icon: "i-pin", k: "Ubicación", v: S.states[0] })}
    ${chip({ icon: "i-cash", k: "Salario", v: S.from ? `desde $${S.from}` : "", open: salaryOpen, pop })}
    ${chip({ icon: "i-file", k: "Contrato", focus: focusContrato })}
    ${chip({ icon: "i-layers", k: "Área" })}
    <button type="button" class="allf" aria-haspopup="dialog">${ic("i-sliders")}Todos los filtros<span class="count">${n(S)}</span></button>
    <span class="sortw">${sortSel(p)}</span></div>`;
}

function listArea(p, S, keys, withPager) {
  const extra = S.lang.map(l => achip("Idiomas", l)).join("");
  return `<div class="lst">
    ${extra ? `<div class="applied" role="group" aria-label="Otros filtros activos">${extra}<button type="button" class="btn btn-link">Limpiar todo</button></div>` : ""}
    <h2>Vacantes disponibles</h2>
    ${vlist(keys, { p })}
    ${withPager ? pager({ from: 1, to: 3, total: 3, page: 1, pages: 1 }) : ""}</div>`;
}

function drawer(p) {
  const S = { ...S_A, lang: ["Inglés"] };
  return `<div class="scrim" aria-hidden="true"></div><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="${p}-dr-t">
    <div class="dr-h"><div class="t"><b id="${p}-dr-t">Todos los filtros</b><p>La lista cambia cuando pulses «Ver vacantes». La modalidad está en la barra.</p></div><button type="button" class="close" aria-label="Cerrar filtros">${ic("i-x")}</button></div>
    <div class="dr-b">${secUbicacion(p, S, { open: true })}${secCondiciones(p, S)}${secSalario(p, S)}${secPerfil(p, S, { open: true })}</div>
    <div class="dr-f"><button type="button" class="btn btn-ghost">Limpiar</button><button type="button" class="btn btn-primary btn-lg">Ver 21 vacantes</button></div></aside>`;
}

export function render() {
  const pa = "a", pb = "b", pc = "c";
  const A = frameD({ label: "Escritorio 1440 · arriba de la página · popover «Salario» abierto", vp: true,
    note: "<b>Estado:</b> Híbrido + Ciudad de México (37 vacantes). La modalidad es un solo control segmentado junto a la búsqueda («qué, dónde, cómo»): la elegida se llena de morado y lleva palomita, sin badge aparte (S2). «Ubicación» muestra su valor dentro del chip; «Salario» abre su popover y aplica al momento (Enter o al salir del campo), sin «Aplicar filtros» (S3). El hero lavanda con brillo suave es el único degradado (S1).",
    body: desktopShell(hero(pa, S_A) + toolbar(pa, S_A, { salaryOpen: true }) + listArea(pa, S_A, LIST_A, false)) });
  const B = frameD({ label: "Escritorio 1440 · oscuro · «Todos los filtros» abierto (panel derecho)", vp: true, dark: true,
    note: "<b>Estado:</b> el mismo, más Inglés elegido en el panel. Secciones plegables (Ubicación y Tu perfil abiertas) y pie fijo con «Limpiar» y «Ver 21 vacantes»: aquí sí hay confirmación, porque el panel junta varias decisiones. El número del botón necesita una consulta con el borrador (ver self-check, supuestos). Los tintes y el anillo usan los valores oscuros de la escalera.",
    body: desktopShell(hero(pb, S_A) + toolbar(pb, S_A) + listArea(pb, S_A, LIST_A, false), { overlay: drawer(pb) }) });
  const C = frameD({ label: "Escritorio 1440 · filtros aplicados, lista corta · la página termina en el paginador", vp: false,
    note: "<b>Estado:</b> Híbrido + Ciudad de México + Salario desde $20,000 + Inglés = 3 vacantes. Sin columna al lado, la altura de la página es la de la lista: después del paginador no hay más scroll (S4, problema 1). Los chips de la barra ya dicen su valor; debajo solo aparece «Idiomas: Inglés», que no tiene chip propio, y «Limpiar todo». El chip «Contrato» muestra el anillo de foco morado.",
    body: desktopShell(hero(pc, S_C) + toolbar(pc, S_C, { focusContrato: true }) + listArea(pc, S_C, LIST_C, true)),
    end: "Fin de la página · 0 px de scroll después del paginador" });

  const m1 = frameM({ label: "Teléfono 390 · lista (desplázala)", note: "Barra compacta fija con la búsqueda resumida y «Filtros (2)»; debajo, la fila segmentada de modalidad y los chips activos. La primera tarjeta entra en la primera pantalla (problema 11).",
    body: phonePage({ p: "m1", S: S_A }) });
  const m2 = frameM({ label: "Teléfono 390 · hoja «Filtros»", lock: true, note: "Hoja inferior con las mismas secciones plegables y un pie fijo de 76 px (hoy 213 px): «Limpiar» y «Ver 21 vacantes».",
    body: phonePage({ p: "m2", S: S_A, sheet: phoneSheet({ p: "m2", sub: "2 aplicados · Inglés por aplicar", cta: "Ver 21 vacantes", body: secUbicacion("m2s", S_A, { open: true }) + secCondiciones("m2s", S_A) + secSalario("m2s", S_A) + secPerfil("m2s", { ...S_A, lang: ["Inglés"] }) }) }) });
  const m3 = frameM({ label: "Teléfono 390 · oscuro · final de la lista", dark: true, scrollTo: "end", note: "Con 3 resultados la página termina en «Página 1 de 1»; la barra compacta sigue arriba.",
    body: phonePage({ p: "m3", S: S_C, list: LIST_C }) });
  return `${A}${B}${C}<div class="phones">${m1}${m2}${m3}</div>`;
}
