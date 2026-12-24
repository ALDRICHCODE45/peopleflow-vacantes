/* ---------- 3 · every event type, read/unread, order, grouping, «Ver N más» ---------- */
const CAT_DAYS=[['Hoy',['resp','respLong']],['Ayer',['closedNo','savedClosed','closedMsgRead']],['Lunes 14',['evalExpired','proc']]];
function eventsCard(o={}){
  return news({cap:'Desde tu última visita, el lunes 14 · <b>11 en tus postulaciones</b>',
    todo:todoGrp([E.evalToday,E.msg,E.closedMsg,E.evalPend],{prof:false}),
    paso:pasoGrp(CAT_DAYS,{limit:4}),
    para:paraGrp([[VACS.base,{closed:true,saved:true}],VACS.medio],{cap:'<b>7 vacantes nuevas</b> que encajan con tu perfil desde el lunes'})})}
const evTable=`<table class="spec" aria-label="Cada evento, dónde va y qué acción lleva">
  <thead><tr><th>Evento</th><th>Primera línea (nunca se corta)</th><th>Dónde va</th><th>Acción</th></tr></thead><tbody>
  <tr><td>Respuesta</td><td>Te respondieron en 2 días / el mismo día</td><td>Lo que pasó</td><td>Ver postulación</td></tr>
  <tr><td>Paso a proceso</td><td>Pasaste a «En proceso» (si llegó con la respuesta, una sola fila)</td><td>Lo que pasó</td><td>Ver postulación</td></tr>
  <tr><td>Mensaje sin leer</td><td>● Mensaje nuevo + vista previa</td><td>Por hacer</td><td>Leer mensaje</td></tr>
  <tr><td>Cerrada con mensaje</td><td>● Cerraron tu postulación + vista previa</td><td>Por hacer; leído → Lo que pasó sin punto</td><td>Leer mensaje</td></tr>
  <tr><td>Cerrada sin mensaje</td><td>Cerraron tu postulación · sin mensaje</td><td>Lo que pasó</td><td>Ver parecidas</td></tr>
  <tr><td>Evaluación pendiente</td><td>Evaluación pendiente · vence el lunes 21</td><td>Por hacer (por vencimiento)</td><td>Responder</td></tr>
  <tr><td>Vence hoy</td><td>Evaluación pendiente <b>vence hoy</b> (reloj, color de aviso)</td><td>Por hacer, primera</td><td>Responder (sólido)</td></tr>
  <tr><td>Vencida</td><td>Venció el plazo de la evaluación</td><td>Lo que pasó</td><td>Ver postulación</td></tr>
  <tr><td>Completada</td><td>— (la hiciste tú)</td><td>Sale de Por hacer; no es novedad</td><td>—</td></tr>
  <tr><td>Guardada que se cerró</td><td>Cerró una vacante que guardaste</td><td>Lo que pasó; en Para ti, «Ya no recibe postulaciones»</td><td>Ver parecidas</td></tr>
  <tr><td>Varios cambios en una postulación</td><td>Solo el último + «Último de 3 cambios desde el lunes»</td><td>Donde toque el último</td><td>La del último</td></tr>
  </tbody></table>`;
const FRAMES_C=()=>[
  sec('3 · Todos los eventos · escritorio 1440, claro',
    '«Por hacer»: la evaluación que vence hoy va primero y lleva el único botón sólido; luego mensajes sin leer (punto y texto en 600); se ven 3 y el resto con «Ver 1 pendiente más». «Lo que pasó»: por día, lo más reciente arriba, 4 visibles y «Ver 3 más». En «Para ti», una vacante guardada que se cerró mientras estaba en la lista.',
    desk(eventsCard(),{label:'Eventos, escritorio claro'})),
  sec('Todos los eventos · escritorio 1440, oscuro, con «Ver más» abiertos','Al abrir, el foco pasa al primer elemento nuevo y el botón cambia a «Ver menos»; al cerrar, el foco vuelve al botón.',
    `<div data-preopen>${desk(eventsCard(),{dark:true,label:'Eventos abiertos, escritorio oscuro'})}</div>`),
  sec('Todos los eventos · celular','La acción baja a su propia fila; la primera de «Por hacer» ocupa todo el ancho.',
    row(col('390, claro',mob(eventsCard(),{label:'Eventos, 390'})),
        col('360 · texto 115 %',mob(eventsCard(),{...P360,label:'Eventos, 360 al 115 %'})),
        col('360 · 115 %, oscuro, abiertos',`<div data-preopen>${mob(eventsCard(),{...P360,dark:true,label:'Eventos abiertos, 360 al 115 %, oscuro'})}</div>`))),
  sec('Eventos · tabla','',evTable)
];
