/* ---------- 6 · interactions ---------- */
const fig=(cap,html)=>`<figure>${html}<figcaption>${cap}</figcaption></figure>`;
const sv=(cls,extra='')=>`<button class="save ${cls}" type="button" aria-label="Guardar Analista de Datos Jr"${extra}>${ic('i-bookmark')}</button>`;
const stateStrip=()=>`<section class="card" aria-label="Estados de los controles"><div class="head"><div><h4 style="font-size:15px;line-height:22px;font-weight:600">Guardar</h4></div></div>
  <div class="strip">${fig('Reposo',sv(''))}${fig('Encima',sv('is-hover'))}${fig('Foco',sv('is-focus'))}${fig('Presionado',sv('is-active'))}${fig('Guardada',sv('','aria-pressed="true"'))}${fig('Sin conexión',sv('','aria-disabled="true"'))}</div>
  <div class="head"><div><h4 style="font-size:15px;line-height:22px;font-weight:600">Enlace de evento · «+N más» · «Ver N más»</h4></div></div>
  <div class="strip">${fig('Reposo',`<a class="link" href="#">Ver postulación</a>`)}${fig('Encima',`<a class="link is-hover" href="#">Ver postulación</a>`)}${fig('Foco',`<a class="link is-focus" href="#">Ver postulación</a>`)}${fig('Presionado',`<a class="link is-active" href="#">Ver postulación</a>`)}
  ${fig('«+N más»',`<button class="more-chip" type="button">+7 más</button>`)}${fig('Encima',`<button class="more-chip is-hover" type="button">+7 más</button>`)}${fig('Foco',`<button class="more-chip is-focus" type="button">+7 más</button>`)}${fig('Abierto',`<button class="more-chip" type="button" aria-expanded="true">Ver menos${ic('i-up')}</button>`)}
  ${fig('«Ver N más»',`<button class="btn btn-ghost" type="button">Ver 3 más${ic('i-down')}</button>`)}${fig('Foco',`<button class="btn btn-ghost is-focus" type="button">Ver 3 más${ic('i-down')}</button>`)}</div></section>`;
const toast=(msg,act,icon='i-alert')=>`<div class="toast" role="status"><span class="ti" aria-hidden="true">${ic(icon)}</span><p>${msg}</p><button class="btn btn-ghost" type="button" style="color:var(--primary-text)">${act}</button></div>`;
const saveCard=o=>`<section class="card" aria-label="Para ti esta semana">${paraGrp([[VACS.base,o],VACS.medio],{cap:'<b>7 vacantes nuevas</b> que encajan con tu perfil desde el lunes'})}</section>`;
const sheet=()=>`<div class="scrim" aria-hidden="true"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="Cómo se calcula el encaje"><span class="grab" aria-hidden="true"></span>
  <div class="sheet-h"><h4>Cómo se calcula el encaje</h4><button class="btn btn-ghost" type="button">${ic('i-x')}Cerrar</button></div>${howBody()}</div>`;
const smallNews=()=>news({cap:'Desde tu última visita, el lunes 14 · <b>4 en tus postulaciones</b> · <b>7 vacantes para ti</b>',
  todo:todoGrp([E.evalPend,E.msg],{prof:false}),paso:pasoGrp([['Hoy',['resp']],['Lunes 14',['proc']]]),para:paraGrp([VACS.medio,VACS.unk])});
const FRAMES_E=()=>[
  sec('6 · Interacciones · estados de cada control','Todo lo que se toca mide al menos 44 × 44 px; «+N más» se ve de 24 px pero su área táctil llega a 44. Foco: anillo de 2 px del color de marca, separado 2 px.',
    row(col('Claro',pane(stateStrip(),{w:768,label:'Estados de controles, claro'})),col('Oscuro',pane(stateStrip(),{w:768,dark:true,label:'Estados de controles, oscuro'})))),
  sec('Guardar desde «Para ti» · optimista y con error','Al tocar, el ícono se rellena al instante. Si el servidor falla, vuelve a como estaba y un aviso ofrece «Reintentar». Al quitar, el aviso ofrece «Deshacer». En el artboard, el primer guardar de cada marco falla a propósito.',
    row(col('1 · Al tocar: guardada al instante',pane(saveCard({saved:true}),{...P360,label:'Guardar optimista'})),
        col('2 · Falló: vuelve y avisa',pane(saveCard({}),{...P360,label:'Guardar con error',overlay:toast('No pudimos guardar «Analista de Datos Jr».','Reintentar')})),
        col('3 · Quitar: aviso con «Deshacer», escritorio',pane(saveCard({}),{w:768,label:'Quitar de guardadas',overlay:toast('Quitaste «Analista de Datos Jr» de guardadas.','Deshacer','i-bookmark')})))),
  sec('«Cómo se calcula» · ventana en escritorio, hoja en celular','Escritorio: ventana pegada al botón. Celular (menos de 640 px): hoja desde abajo con «Cerrar» de 44 px y fondo atenuado. Escape o «Cerrar» la cierra y el foco vuelve al botón.',
    row(col('Escritorio, claro',`<div data-popopen>${pane(saveCard({}),{w:768,label:'Cómo se calcula, escritorio'})}</div>`),
        col('390, claro',mob(saveCard({}),{label:'Cómo se calcula, hoja 390',overlay:sheet()})),
        col('360 · 115 %, oscuro',mob(saveCard({}),{...P360,dark:true,label:'Cómo se calcula, hoja 360 al 115 %, oscuro',overlay:sheet()})))),
  sec('Orden del foco con teclado','Los números son el orden real del DOM (se calculan en el artboard): encabezado, «Por hacer», «Lo que pasó», «Ver N más», «Para ti» y, por vacante, título, «Agrega tu…», guardar y «+N más».',
    row(col('Escritorio',`<div class="fodemo">${pane(smallNews(),{w:768,label:'Orden del foco, escritorio'})}</div>`),col('360 · texto 115 %',`<div class="fodemo">${pane(smallNews(),{...P360,label:'Orden del foco, 360 al 115 %'})}</div>`)))
];
