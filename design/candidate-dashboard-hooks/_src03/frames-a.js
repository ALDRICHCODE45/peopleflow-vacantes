/* ---------- shared group builders ---------- */
const profTodo=(what,sub,icon='i-lang')=>`<li class="ev3"><span class="ic v" aria-hidden="true">${ic(icon)}</span><p class="ev-txt"><span class="ev-what">${what}</span><span class="ev-sub plain">${sub}</span></p><span class="act"><a class="link" href="#perfil" aria-label="Completar: ${esc(what)}">Completar</a></span></li>`;
/* «Por hacer»: 3 visible, first one solid; the rest behind «Ver N pendientes más» */
function todoGrp(evs,{prof=true,limit=3}={}){
  const rows=evs.map((e,i)=>evRow(e,{solid:i===0,extra:i>=limit}));
  if(prof)rows.push(profTodo('Agrega tu nivel de inglés','Verás tu encaje en +12 vacantes · 9 de 10 datos completos').replace('<li class="ev3"',rows.length>=limit?'<li class="ev3" data-extra hidden':'<li class="ev3"'));
  const n=rows.length,more=n-limit;
  return grp('Por hacer',plural(n,'pendiente','pendientes'),`<ul class="flist">${rows.join('')}</ul>${more>0?`<button class="btn btn-ghost btn-more-todo" type="button" aria-expanded="false" data-evmore data-n="${more}" data-unit="${more===1?'pendiente':'pendientes'}">Ver ${more} ${more===1?'pendiente':'pendientes'} más${ic('i-down')}</button>`:''}`,{cls:'todo'})}
const pasoGrp=(groups,o={})=>{const n=o.total||groups.reduce((s,g)=>s+g[1].length,0);return grp('Lo que pasó con tus postulaciones',plural(n,'cambio','cambios'),dayList(groups,o))};

/* ---------- 1 · long text ---------- */
function longCard(){
  return news({cap:'Desde tu última visita, el lunes 14 · <b>5 en tus postulaciones</b> · <b>7 vacantes para ti</b>',
    todo:todoGrp([E.evalLong,E.msgLong]),
    paso:pasoGrp([['Hoy',['respLong']],['Lunes 14',['proc']]]),
    para:paraGrp([VACS.long,VACS.base])});
}
const FRAMES_A=()=>[
  sec('1 · Textos largos · escritorio 1440, claro',
    'Empresa de 88 caracteres, título de 113, ubicación de 66, evaluación y mensaje largos. Lo que pasó nunca se corta; los nombres sí, con el texto completo en la página para el lector de pantalla y entero en el destino. Ninguna acción se mueve ni se tapa.',
    desk(longCard(),{label:'Textos largos, escritorio claro'})),
  sec('Textos largos · escritorio 1440, oscuro','',desk(longCard(),{dark:true,label:'Textos largos, escritorio oscuro'})),
  sec('Textos largos · celular','Título hasta 3 líneas, vacante y mensaje hasta 2, empresa en 1. Las acciones bajan a su propia fila. A 360 el texto está al 115 % (solo crece la letra).',
    row(col('390, claro',mob(longCard(),{label:'Textos largos, 390 claro'})),
        col('360 · texto 115 %, claro',mob(longCard(),{...P360,label:'Textos largos, 360 al 115 %, claro'})),
        col('360 · texto 115 %, oscuro',mob(longCard(),{...P360,dark:true,label:'Textos largos, 360 al 115 %, oscuro'}))))
];
