/* ---------- 03 fixtures · Valeria Mendoza, «hoy» = miércoles 16 dic 2026, última visita: lunes 14 ----------
   Profile: 2 años, Licenciatura en Actuaría, SQL · Python · Excel avanzado, Guadalajara; no English level yet. */
const LONG_CO='Corporativo Internacional de Servicios Logísticos y Aduanales del Pacífico, S.A.P.I. de C.V.';
const LONG_T='Analista Sr. de Inteligencia de Negocios y Planeación Financiera para Operaciones de Comercio Exterior (bilingüe)';
const LONG_PLACE='San Pedro Tlaquepaque, Jalisco, Zona Metropolitana de Guadalajara';
const LONG_EVAL='Evaluación de competencias analíticas, pensamiento crítico y resolución de problemas para puestos de datos';
const LONG_MSG='Hola, Valeria: gracias por tu tiempo en la entrevista del martes. Por ahora decidimos avanzar con otros perfiles más cercanos a lo que buscamos para este puesto, pero nos gustaría conservar tu CV para futuras vacantes del área de análisis.';

/* requirement tuples: [state, label, note?]  state: ok | no | unk */
const R12=[['ok','2 años de experiencia'],['ok','SQL'],['ok','Python'],['no','Power BI'],['ok','Licenciatura'],['ok','Excel avanzado'],
  ['no','Certificación en Gestión de Proyectos (PMP) vigente'],['ok','Guadalajara'],['ok','Estadística'],['no','SAP'],['ok','Tableau'],['ok','Trabajo con áreas de finanzas']];
const VACS={
  long:{t:LONG_T,co:LONG_CO,ini:'CI',place:LONG_PLACE,mode:'Híbrido (3 días en oficina)',pay:'$185,000–220,000 al mes',pub:1,apps:'lt10',reqs:R12},
  base:{t:'Analista de Datos Jr',co:'Logística Pacífico',ini:'LP',place:'Guadalajara, Jal.',mode:'Híbrido',pay:'$22,000–26,000 al mes',pub:2,apps:'lt10',
    reqs:[['ok','2 años de experiencia'],['ok','SQL'],['ok','Python'],['ok','Licenciatura'],['ok','Guadalajara']]},
  medio:{t:'Analista de Inteligencia de Negocios',co:'Fintech Arrecife',ini:'FA',place:'Zapopan, Jal.',mode:'Híbrido',pay:'$28,000–32,000 al mes',pub:1,apps:'lt10',
    reqs:[['ok','1 año de experiencia'],['ok','SQL'],['no','Power BI'],['ok','Licenciatura'],['ok','Zapopan']]},
  unk:{t:'Data Analyst',co:'Grupo Altavista',ini:'GA',place:'Remoto desde México',mode:'',pay:'US$4,000–5,000 al mes',pub:0,apps:'10to24',
    reqs:[['unk','Inglés B2'],['ok','2 años de experiencia'],['ok','SQL'],['ok','Python'],['ok','Remoto desde México']]}};
/* chip-count ladder: 0 · 1 · 3 · 6 · 12, plus long chip text */
const LADDER=[
  {n:'0 requisitos',v:{t:'Auxiliar de Datos (prácticas profesionales)',co:'Universidad del Valle de Atemajac',ini:'UV',place:'Zapopan, Jal.',mode:'Presencial',pay:'',pub:3,apps:'lt10',reqs:[]}},
  {n:'1 requisito',v:{t:'Capturista de Datos',co:'Comercializadora Tapatía',ini:'CT',place:'Guadalajara, Jal.',mode:'Presencial',pay:'$95 por hora',pub:0,apps:'25to49',reqs:[['ok','Excel avanzado']]}},
  {n:'3 requisitos',v:{t:'Analista de Reportes',co:'Laboratorios del Bajío',ini:'LB',place:'León, Gto.',mode:'Remoto',pay:'$1,200,000 al año',pub:5,apps:'50plus',reqs:[['ok','SQL'],['no','3 años de experiencia','tienes 2'],['ok','Licenciatura']]}},
  {n:'6 requisitos',v:{t:'Analista de Riesgos de Crédito',co:'Fintech Arrecife',ini:'FA',place:'Zapopan, Jal.',mode:'Híbrido',pay:'$30,000 al mes',pub:8,apps:'10to24',
    reqs:[['ok','2 años de experiencia'],['ok','SQL'],['no','R'],['ok','Licenciatura'],['unk','Inglés B1'],['ok','Zapopan']]}},
  {n:'12 requisitos',v:{t:'Analista de Planeación Financiera',co:'Grupo Altavista',ini:'GA',place:'Guadalajara, Jal.',mode:'Híbrido',pay:'$38,000–45,000 al mes',pub:14,apps:'lt10',reqs:R12}},
  {n:'Chip de más de 28 caracteres',v:{t:'Coordinador(a) de Proyectos de Datos',co:'Constructora Sierra Madre',ini:'SM',place:'Guadalajara, Jal.',mode:'Presencial',pay:'$42,000 al mes',pub:2,apps:'lt10',
    reqs:[['no','Certificación en Gestión de Proyectos (PMP) vigente'],['no','5 años de experiencia','tienes 2'],['ok','Licenciatura en Actuaría, Economía o afín']]}}];

/* events: type, vacancy, company, when (already formatted by the rules), extras */
const E={
  resp:{type:'resp',days:2,vac:'Analista de Inventarios',co:'Logística Pacífico',when:'hoy, 9:40',changes:2},
  respLong:{type:'resp',days:0,vac:LONG_T,co:LONG_CO,when:'hoy, 8:15'},
  proc:{type:'proc',vac:'Analista de Riesgos Jr',co:'Fintech Arrecife',when:'lunes 14, 17:20'},
  msg:{type:'msg',vac:'Auxiliar de Análisis Comercial',co:'Comercializadora Tapatía',when:'ayer, 18:05',quote:'¿Podrías confirmar tu disponibilidad para una llamada el viernes por la mañana?',unread:true},
  msgLong:{type:'msg',vac:LONG_T,co:LONG_CO,when:'hoy, 11:02',quote:LONG_MSG,unread:true},
  closedMsg:{type:'closedMsg',vac:'Analista de Cobranza',co:'Inmobiliaria Puerta Norte',when:'ayer, 12:30',quote:LONG_MSG,unread:true},
  closedMsgRead:{type:'closedMsg',vac:'Analista de Cobranza',co:'Inmobiliaria Puerta Norte',when:'ayer, 12:30',quote:LONG_MSG},
  closedNo:{type:'closedNo',vac:'Analista de Costos',co:'Constructora Sierra Madre',when:'ayer, 10:00'},
  evalToday:{type:'eval',vac:'Analista de Datos',co:'Grupo Altavista',ev:'Prueba de razonamiento numérico',dur:'~10 min',due:'hoy',today:true},
  evalLong:{type:'eval',vac:LONG_T,co:LONG_CO,ev:LONG_EVAL,dur:'~25 min',due:'el lunes 21'},
  evalPend:{type:'eval',vac:'Analista de Riesgos Jr',co:'Fintech Arrecife',ev:'Cuestionario de estilo de trabajo',dur:'~12 min',due:'el lunes 21'},
  evalExpired:{type:'evalExpired',vac:'Analista de Datos Sr',co:'Laboratorios del Bajío',when:'venció el lunes 14'},
  savedClosed:{type:'savedClosed',vac:'Analista de Calidad de Datos',co:'Laboratorios del Bajío',when:'ayer, 9:00'}};

/* «Lo que pasó» history for the long-list cases (52 changes) */
const MANY_DAYS=[['Hoy',['respLong','resp','proc']],['Ayer',['closedNo','savedClosed','closedMsgRead']],['Lunes 14',['evalExpired','proc','resp']]];
const APPS={lt10:'menos de 10 postulantes','10to24':'entre 10 y 24 postulantes','25to49':'entre 25 y 49 postulantes','50plus':'50 o más postulantes'};
