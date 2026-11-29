// 02 · Columna fija plegable (research §1B): a 288 px sticky filter column capped at the viewport height with its own
// scroll; collapsible sections (only Modalidad, Ubicación and Salario open); every control applies live (no «Aplicar
// filtros»); applied chips above the list with «Limpiar todo». The column can no longer set the page height.
import { ic, sortSel, achip, achipV, vlist, pager, desktopShell, frameD, frameM, phonePage, phoneSheet, mcss,
  secModalidad, secUbicacion, secCondiciones, secSalario, secPerfil, S_A, S_C, LIST_A, LIST_C } from "./shared.mjs";

export const file = "02-columna-fija-plegable.html";
export const title = "02 · Columna fija plegable";

export const css = mcss + `
.h2hero{display:grid;grid-template-columns:auto minmax(0,1fr);gap:32px;align-items:end;padding:22px 24px 22px;background:radial-gradient(34% 170% at 100% 0%,color-mix(in oklab,var(--primary-text) var(--brand-glow-a),transparent),transparent 72%),var(--brand-hero);border-bottom:1px solid color-mix(in oklab,var(--primary) 12%,var(--border))}
.h2hero h1{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.02em;margin-top:4px;white-space:nowrap}
.sbar{display:flex;align-items:center;padding:6px;border-radius:22px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring)}
.sbar .f{display:flex;align-items:center;gap:10px;flex:1;min-width:0;min-height:44px;padding:0 14px;border-radius:16px}
.sbar .f:focus-within{background:var(--brand-wash)}
.sbar .f .i{color:var(--brand-accent)}
.sbar .f input{flex:1;min-width:0;border:0;background:transparent;outline:none;font-size:15px}
.sbar .f input::placeholder{color:var(--muted-foreground)}
.sbar .f.loc{flex:0 0 250px}
.sbar .dv{width:1px;height:28px;background:var(--border)}
.sbar .btn{min-height:44px;padding:0 20px}
.d2g{display:grid;grid-template-columns:288px minmax(0,1fr);gap:24px;padding:24px;align-items:start}
.sb{position:sticky;top:16px;max-height:796px;display:flex;flex-direction:column;border-radius:24px;background:var(--card);box-shadow:var(--shadow-sm),0 0 0 1px var(--card-ring);min-height:0}
.sb-h{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 16px 12px 20px;border-bottom:1px solid var(--border)}
.sb-h h2{font-size:16px;line-height:24px;font-weight:600;display:flex;align-items:center;gap:8px}
.sb-b{flex:1;min-height:0;overflow:auto;padding:4px 8px;scrollbar-width:thin;scrollbar-color:var(--brand-selected-edge) transparent}
.sb-b details.fs>summary{min-height:52px;gap:10px}
.sb-b details.fs>summary .tile{width:28px;height:28px;border-radius:9px}
.sb-b details.fs>summary .tile .i{width:15px;height:15px}
.sb-b details.fs>summary .st b{font-size:14px;line-height:20px}
.sb-b details.fs .fs-b{gap:14px;padding:2px 8px 16px}
.sb-b .row3{grid-template-columns:1fr 1fr}
.sb-b .row3 .fld:last-child{grid-column:span 2}
.sb-b .opt{padding:0 12px;font-size:13px}
.sb-f{padding:12px 20px;border-top:1px solid var(--border)}
.frame-d:not(.vp) .sb{position:relative;top:0}
.col{display:flex;flex-direction:column;gap:16px;min-width:0;position:relative}
.col h2.lh{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.015em}
.col .res-h .l{display:flex;align-items:baseline;gap:12px}
.progress{position:absolute;top:-12px;left:0;right:0;height:3px;border-radius:99px;background:var(--brand-selected-bg);overflow:hidden}
.progress i{display:block;width:42%;height:100%;border-radius:99px;background:var(--brand-solid)}
.dark .progress i{background:var(--primary-text)}
.dim{opacity:.55;transition:opacity .15s}
@media (prefers-reduced-motion:reduce){.dim{transition:none}}
`;

const nActive = S => S.states.length + (S.from ? 1 : 0) + S.lang.length + (S.mode !== "Todas" ? 1 : 0);

const hero = p => `<section class="h2hero" aria-labelledby="${p}-h1">
  <div><p class="eyebrow">Bolsa de trabajo</p><h1 id="${p}-h1">Encuentra tu próximo trabajo</h1></div>
  <form class="sbar" role="search" aria-label="Buscar vacantes" onsubmit="return false">
    <label class="f">${ic("i-search")}<span class="sr">Puesto o palabra clave</span><input placeholder="Puesto o palabra clave" autocomplete="off"></label>
    <span class="dv" aria-hidden="true"></span>
    <label class="f loc">${ic("i-pin")}<span class="sr">Estado o municipio</span><input placeholder="Estado o municipio" value="Ciudad de México" autocomplete="off"></label>
    <button type="submit" class="btn btn-primary">${ic("i-search")}Buscar</button></form></section>`;

function sidebar(p, S, { condOpen = false, perfilOpen = false, focus = false, innerScroll = 0 } = {}) {
  return `<aside class="sb" aria-labelledby="${p}-sb-t">
    <div class="sb-h"><h2 id="${p}-sb-t">Filtros<span class="count soft" aria-label="${nActive(S)} activos">${nActive(S)}</span></h2><span class="live">Al momento</span></div>
    <div class="sb-b"${innerScroll ? ` data-inner-scroll="${innerScroll}"` : ""} tabindex="0" aria-label="Secciones de filtros">
      ${secModalidad(p, S, { open: true })}${secUbicacion(p, S, { open: true })}${secSalario(p, S, { open: true, focus })}${secCondiciones(p, S, { open: condOpen })}${secPerfil(p, S, { open: perfilOpen })}</div>
    <div class="sb-f"><p class="hint" style="font-size:12px;line-height:16px;color:var(--muted-foreground)">Las opciones de un mismo filtro se suman. Entre filtros, las vacantes deben cumplir ambas condiciones.</p></div></aside>`;
}

function column(p, S, keys, { withPager = false, updating = false } = {}) {
  const chips = [...S.states.map(s => achip("Estado", s)), S.from ? achip("Salario", `desde $${S.from}`) : "", ...S.lang.map(l => achip("Idiomas", l))].filter(Boolean).join("");
  return `<div class="col">${updating ? `<div class="progress" aria-hidden="true"><i></i></div>` : ""}
    ${chips ? `<div class="applied" role="group" aria-label="Filtros activos">${chips}<button type="button" class="btn btn-link">Limpiar todo</button></div>` : ""}
    <div class="res-h"><div class="l"><h2 class="lh">Vacantes disponibles</h2><p class="res-c" role="status">${updating ? "Actualizando…" : `<b>${S.count}</b> ${S.count === 1 ? "vacante" : "vacantes"}`}</p></div>${sortSel(p)}</div>
    <div${updating ? ' class="dim"' : ""}>${vlist(keys, { p })}</div>
    ${withPager ? pager({ from: 1, to: S.count, total: S.count, page: 1, pages: 1 }) : ""}</div>`;
}

export function render() {
  const A = frameD({ label: "Escritorio 1440 · arriba de la página · un cambio aplicándose", vp: true,
    note: "<b>Estado:</b> Ciudad de México; acabas de elegir «Híbrido». La columna mide 288 px y como máximo la altura de la ventana; solo Modalidad, Ubicación y Salario están abiertas. Cada control aplica al momento (el monto, con Enter o al salir del campo): una barra delgada morada y la lista atenuada muestran que se está actualizando, sin pantalla en blanco ni salto al inicio (S3, problema 2). Los chips sobre la lista resumen lo aplicado; la modalidad no se repite como chip porque su control nunca se pliega (S2, problema 6).",
    body: desktopShell(`${hero("a")}<div class="d2g">${sidebar("a", S_A)}${column("a", S_A, LIST_A, { updating: true })}</div>`) });
  const B = frameD({ label: "Escritorio 1440 · oscuro · página desplazada, columna fija con su propio scroll", vp: true, dark: true,
    note: "<b>Estado:</b> abriste Condiciones y Tu perfil. La página ya bajó 640 px y la columna sigue arriba (sticky, 16 px del borde); como sus secciones abiertas no caben, la columna desplaza su propio contenido (barra delgada morada) sin empujar la página. Área profesional muestra 7 opciones y «Ver 10 áreas más» (truncado en vez de lista larga).",
    body: desktopShell(`${hero("b")}<div class="d2g">${sidebar("b", S_A, { condOpen: true, perfilOpen: true, innerScroll: 620 })}${column("b", S_A, LIST_A)}</div>`) }).replace('class="d-main"', 'class="d-main" data-scroll="640"');
  const C = frameD({ label: "Escritorio 1440 · filtros aplicados, lista corta · la página termina en el paginador", vp: false,
    note: "<b>Estado:</b> Híbrido + Ciudad de México + Salario desde $20,000 + Inglés = 3 vacantes. La columna nunca es más alta que la ventana, así que la página mide lo que mide la lista: después del paginador no hay más scroll (S4, problema 1). Hoy la columna mide 2401 px.",
    body: desktopShell(`${hero("c")}<div class="d2g">${sidebar("c", S_C)}${column("c", S_C, LIST_C, { withPager: true })}</div>`),
    end: "Fin de la página · 0 px de scroll después del paginador" });

  const m1 = frameM({ label: "Teléfono 390 · lista (desplázala)", note: "Sin columna en el teléfono: barra compacta fija con búsqueda y «Filtros (2)», fila segmentada de modalidad y chips activos en una fila desplazable.",
    body: phonePage({ p: "m1", S: S_A }) });
  const m2 = frameM({ label: "Teléfono 390 · hoja «Filtros»", lock: true, note: "La hoja repite las secciones de la columna y su orden (Ubicación y Salario abiertas). En el teléfono sí hay confirmación: pie fijo «Limpiar» / «Ver 21 vacantes».",
    body: phonePage({ p: "m2", S: S_A, sheet: phoneSheet({ p: "m2", sub: "2 aplicados · Inglés por aplicar", cta: "Ver 21 vacantes", body: secUbicacion("m2s", S_A, { open: true }) + secSalario("m2s", S_A, { open: true }) + secCondiciones("m2s", S_A) + secPerfil("m2s", { ...S_A, lang: ["Inglés"] }) }) }) });
  const m3 = frameM({ label: "Teléfono 390 · oscuro · final de la lista", dark: true, scrollTo: "end", note: "3 resultados: la página termina en «Página 1 de 1»; la barra compacta queda fija arriba.",
    body: phonePage({ p: "m3", S: S_C, list: LIST_C }) });
  return `${A}${B}${C}<div class="phones">${m1}${m2}${m3}</div>`;
}
