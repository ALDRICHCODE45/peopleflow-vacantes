/* ---------- 4 · numbers · 5 · states ---------- */
const numTable=`<table class="spec" aria-label="Cifras, plurales, fechas y sueldo">
  <thead><tr><th>Dato</th><th>Regla</th><th>Ejemplos</th></tr></thead><tbody>
  <tr><td>Cuentas</td><td>0 → texto vacío · 1 → singular · 2–999 → cifra · más → «999+» y «Ver todas»</td><td>«1 vacante nueva» · «24 vacantes nuevas» · «999+ vacantes nuevas»</td></tr>
  <tr><td>Plurales</td><td>Siempre según la cifra</td><td>1 cambio / 2 cambios · 1 pendiente / 3 pendientes · 1 requisito</td></tr>
  <tr><td>Hora del evento</td><td>hoy · ayer · día de esta semana · fecha · fecha con año; 24 h</td><td>«hoy, 9:40» · «ayer, 18:05» · «lunes 14, 17:20» · «10 dic» · «10 dic 2025»</td></tr>
  <tr><td>Publicada</td><td>hoy · ayer · hace N días · hace N semanas</td><td>«Publicada hace 5 días» · «Publicada hace 2 semanas»</td></tr>
  <tr><td>Vencimiento</td><td>Futuro / pasado, sin alarma</td><td>«vence hoy» · «vence mañana» · «vence el lunes 21» · «venció el lunes 14»</td></tr>
  <tr><td>Sueldo</td><td>Sin sueldo → no aparece; cifras completas; periodo escrito</td><td>«$22,000–26,000 al mes» · «$185,000–220,000 al mes» · «$95 por hora» · «$1,200,000 al año» · «US$4,000–5,000 al mes»</td></tr>
  <tr><td>Postulantes</td><td>Rangos, nunca la cifra</td><td>«menos de 10» · «entre 10 y 24» · «entre 25 y 49» · «50 o más»</td></tr>
  </tbody></table>`;
const fieldTable=`<table class="spec" aria-label="Perfil incompleto, dato por dato">
  <thead><tr><th>Falta</th><th>Qué cambia en «Para ti»</th><th>Pendiente en «Por hacer» (solo el que más vacantes desbloquea)</th></tr></thead><tbody>
  <tr><td>Experiencia</td><td>Los años salen con «?»; sin nivel</td><td>Agrega tu experiencia · verás tu encaje en +31 vacantes</td></tr>
  <tr><td>Habilidades</td><td>Las habilidades salen con «?»; sin nivel</td><td>Agrega tus habilidades · verás tu encaje en +27 vacantes</td></tr>
  <tr><td>Idiomas</td><td>El idioma sale con «?»; sin nivel</td><td>Agrega tu nivel de inglés · verás tu encaje en +12 vacantes</td></tr>
  <tr><td>Estudios</td><td>Los estudios salen con «?»; sin nivel</td><td>Agrega tus estudios · verás tu encaje en +9 vacantes</td></tr>
  <tr><td>Ubicación</td><td>No filtramos por ciudad: remotas y de todo el país</td><td>Agrega tu ciudad · verás vacantes cerca de ti</td></tr>
  <tr><td>Todo (primera visita)</td><td>Todos los requisitos con «?»; «Completa 4 datos para ver tu encaje»</td><td>Completa tu perfil: te faltan 6 datos (botón sólido)</td></tr>
  </tbody></table>`;
const unk=v=>({...v,reqs:v.reqs.map(r=>['unk',r[1]])});
const skLine=(w,h=12)=>`<span class="sk" style="height:${h}px;width:${w}"></span>`;
const skEv=`<div class="skrow"><span class="sk" style="width:36px;height:36px;border-radius:12px"></span><span style="display:flex;flex-direction:column;gap:6px">${skLine('45%')}${skLine('70%',10)}</span>${skLine('80px')}</div>`;
const skVac=`<div class="skrow" style="grid-template-columns:44px minmax(0,1fr) 44px"><span class="sk" style="width:44px;height:44px;border-radius:14px"></span><span style="display:flex;flex-direction:column;gap:8px">${skLine('60%',14)}${skLine('40%',10)}<span style="display:flex;gap:6px">${skLine('110px',22)}${skLine('64px',22)}${skLine('90px',22)}</span></span>${skLine('24px',24)}</div>`;
const firstCard=()=>news({title:'Novedades de tu búsqueda',cap:'Tu primera visita',
  todo:grp('Por hacer','1 pendiente',`<ul class="flist">${profTodo('Completa tu perfil: te faltan 6 datos','Experiencia, habilidades, idiomas y 3 más · con ellos verás tu encaje','i-user').replace('<a class="link"','<a class="btn btn-primary"').replace('>Completar</a>',`>Completar perfil${ic('i-arrow')}</a>`)}</ul>`,{cls:'todo'}),
  paso:grp('Lo que pasó con tus postulaciones','',`<div class="empty"><span class="ei" aria-hidden="true">${ic('i-inbox')}</span><h4>Aún no te postulas</h4><p>Cuando lo hagas, aquí verás quién respondió, los cambios de estado y los mensajes de las empresas.</p></div>`),
  para:paraGrp([unk(VACS.base),unk(VACS.medio)],{cap:'<b>24 vacantes nuevas</b> esta semana · las más recientes',ver:'Ver las 24'})});
const quietCard=()=>news({cap:'Tu última visita fue el lunes 14',paso:`<div class="empty"><span class="ei" aria-hidden="true">${ic('i-clock')}</span><h4>Sin novedades desde el lunes</h4><p>3 postulaciones esperan respuesta; la más antigua la enviaste hace 6 días. Siguen abiertas 18 vacantes que encajan contigo, 6 con encaje alto.</p><div class="acts"><a class="link" href="#postulaciones">Ver postulaciones${ic('i-arrow')}</a><a class="link" href="#vacantes">Ver las 18 vacantes</a></div></div>`});
const loadCard=()=>news({cap:'Desde tu última visita, el lunes 14<span class="sr"> · Cargando novedades</span>',
  todo:grp('Por hacer','',`<div aria-hidden="true">${skEv}</div>`,{busy:1}),paso:grp('Lo que pasó con tus postulaciones','',`<div aria-hidden="true">${skEv+skEv}</div>`,{busy:1}),
  para:grp('Para ti esta semana','',`<div aria-hidden="true">${skVac+skVac}</div>`,{busy:1})});
const failCard=()=>news({cap:'Desde tu última visita, el lunes 14 · <b>4 en tus postulaciones</b>',
  todo:todoGrp([E.evalPend,E.msg]),paso:pasoGrp([['Hoy',['resp']],['Lunes 14',['proc']]]),
  para:grp('Para ti esta semana','',`<div class="err" role="alert"><span class="ei" aria-hidden="true">${ic('i-alert')}</span><p><b>No pudimos cargar tus vacantes para ti.</b><span>Lo demás de tus novedades está al día.</span></p><button class="btn btn-outline" type="button">${ic('i-retry')}Reintentar</button></div>`)});
const offCard=()=>news({offline:1,cap:'Desde tu última visita, el lunes 14 · <b>4 en tus postulaciones</b> · <b>7 vacantes para ti</b>',
  todo:todoGrp([E.evalPend,E.msg]),paso:pasoGrp([['Hoy',['resp']],['Lunes 14',['proc']]]),
  para:paraGrp([[VACS.base,{offline:1}],[VACS.medio,{offline:1,saved:1}]])});
const MANY_KEYS=['resp','proc','closedNo','savedClosed','evalExpired','closedMsgRead'];
/* one row per application (only its latest change), so every row is a different vacancy */
const POOL=['Analista de Inventarios','Analista de Riesgos Jr','Analista de Costos','Analista de Calidad de Datos','Analista de Datos Sr','Analista de Cobranza','Analista de Compras','Auxiliar Contable','Analista de Nómina','Analista de Precios','Analista de Tesorería','Analista de Crédito','Analista de Logística','Analista de Facturación','Analista de Mercado','Analista de Operaciones','Analista de Ventas','Analista de Reportes','Analista de Procesos','Analista de Auditoría','Analista de Presupuestos','Analista de Cuentas por Pagar','Analista de Planeación','Analista de Producto'];
let pi=0;const manyGroups=[['Hoy',6],['Ayer',8],['Lunes 14',10]].map(([d,n],j)=>[d,Array.from({length:n},(_,i)=>(e=>({...e,vac:POOL[pi++],changes:0,when:e.type==='evalExpired'?`venció el ${d==='Hoy'?'hoy':d.toLowerCase()}`:`${d.toLowerCase()}, ${18-i}:${String((i*7)%60).padStart(2,'0')}`}))(E[MANY_KEYS[(i+j)%6]]))]);
const manyCard=()=>news({cap:'Desde tu última visita, el lunes 14 · <b>57 en tus postulaciones</b> · <b>999+ vacantes para ti</b>',
  todo:todoGrp([E.evalToday,E.evalPend,E.msg,E.closedMsg]),paso:pasoGrp(manyGroups,{limit:4,total:52}),
  para:paraGrp([VACS.base,VACS.medio],{cap:'<b>999+ vacantes nuevas</b> que encajan con tu perfil desde el lunes',ver:'Ver todas'})});
const pair=(c1,d,c2,m)=>`<p class="cap-out" style="margin:0 40px 10px">${c1}</p>${d}${row(col(c2,m))}`;
const FRAMES_D=()=>[
  sec('4 · Cifras, plurales, fechas y sueldo','Los sueldos por hora, anual, en dólares, muy grande y sin publicar se ven en la sección 2; «999+» en la sección 5 («50 o más»).',numTable),
  sec('5 · Estados · primera visita con perfil incompleto','Sin última visita, el título cambia. Todos los requisitos salen con «?» y una sola invitación dice qué completar.',
    pair('1440, claro',desk(firstCard(),{label:'Primera visita, escritorio'}),'360 · texto 115 %',mob(firstCard(),{...P360,label:'Primera visita, 360 al 115 %'}))),
  sec('Perfil incompleto, dato por dato','',fieldTable),
  sec('Estados · sin novedades','Si los tres grupos están vacíos, la tarjeta se resume en una sola línea con lo que sigue abierto.',
    pair('1440, claro',desk(quietCard(),{label:'Sin novedades, escritorio'}),'360 · texto 115 %, oscuro',mob(quietCard(),{...P360,dark:true,label:'Sin novedades, 360 al 115 %, oscuro'}))),
  sec('Estados · cargando','Esqueletos con la altura de las filas reales; el encabezado ya tiene texto. Con movimiento reducido no pulsan.',
    pair('1440, claro',desk(loadCard(),{label:'Cargando, escritorio'}),'360 · texto 115 %',mob(loadCard(),{...P360,label:'Cargando, 360 al 115 %'}))),
  sec('Estados · falla un bloque','Solo «Para ti» falla: su grupo dice qué pasó y ofrece «Reintentar»; lo demás se ve normal.',
    pair('1440, oscuro',desk(failCard(),{dark:true,label:'Falla un bloque, escritorio oscuro'}),'360 · texto 115 %',mob(failCard(),{...P360,label:'Falla un bloque, 360 al 115 %'}))),
  sec('Estados · sin conexión','Se ve lo último que cargamos; guardar queda en pausa con el motivo escrito.',
    pair('1440, claro',desk(offCard(),{label:'Sin conexión, escritorio'}),'360 · texto 115 %',mob(offCard(),{...P360,label:'Sin conexión, 360 al 115 %'}))),
  sec('Estados · 50 o más','52 cambios: se ven 4; «Ver 20 más» los abre ahí mismo y, ya abiertos, el enlace lleva a Postulaciones. Debajo, abierto.',
    pair('1440, claro',desk(manyCard(),{label:'Muchas novedades, escritorio'}),'360 · 115 %, abierto',`<div data-preopen>${mob(manyCard(),{...P360,label:'Muchas novedades abiertas, 360 al 115 %'})}</div>`))
];
