const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], sm = () => innerWidth < 768;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, ROOT = document.documentElement, LAY = ROOT.dataset.l;
const S = {
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1Z"/>',
  hour: '<path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', check: '<path d="m5 12 5 5L20 7"/>', msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
  go: '<path d="M5 12h14M12 5l7 7-7 7"/>', mail: '<path d="M22 10V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M22 7l-10 6L2 7M19 14v4M19 21.5v.01"/>',
  warn: '<path d="M12 9v4M12 17v.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  down: '<path d="M17 14V2M9 18.1 10 14H4.2a2 2 0 0 1-1.9-2.6l2.3-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.8a2 2 0 0 0-1.8 1.1L12 22a3.1 3.1 0 0 1-3-3.9Z"/>',
  find: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', side: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>', chev: '<path d="m6 9 6 6 6-6"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>', filt: '<path d="M3 6h18M7 12h10M10 18h4"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', send: '<path d="m22 2-7 20-4-9-9-4ZM22 2 11 13"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>', dash: '<path d="M6 12h12"/>', undo: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6"/>',
  grid: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  case: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>', users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 14a7 7 0 0 1 4 7"/>',
  bldg: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M9 7h.01M15 7h.01M9 12h.01M15 12h.01M10 22v-4h4v4"/>', bars: '<path d="M4 20V10M12 20V4M20 20v-7"/>',
};
const I = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${S[n]}</svg>`;

/* Only what the inbox already knows today (docs/contracts/recruiter-inbox-v1.md): no interviews, no team notes. */
const CA = 'Distribuidora Cerro Alto', NA = 'Norte Alimentos', VL = 'Coordinador de Logística', VV = 'Ejecutivo de Ventas', VC = 'Analista de Compras';
const P = {
  ana: { n: 'Ana Sofía Beltrán', i: 'AB', r: 'Analista Sr. de Logística', s: 'Screening OK', pay: '$38,000 al mes · Neto', y: '7 años', q: [['yes', '5 años en logística'], ['yes', 'Manejo de un WMS'], ['no', 'Equipo grande a su cargo'], ['yes', 'Inglés intermedio']] },
  jor: { n: 'Jorge Luis Castañeda', i: 'JC', r: 'Jefe de Tráfico', s: 'Screening OK', pay: '$45,000 al mes · Bruto', y: '11 años', q: [['yes', '5 años en logística'], ['part', 'Manejo de un WMS'], ['yes', 'Equipo grande a su cargo'], ['yes', 'Inglés intermedio']] },
  pao: { n: 'Paola Garza Villarreal', i: 'PG', r: 'Ejecutiva de Cuentas', s: 'Screening OK', pay: 'No la compartió', y: '4 años', q: [['yes', '3 años en ventas'], ['no', 'Experiencia en autoservicio'], ['yes', 'Licencia de manejo']] },
  iva: { n: 'Iván Robles Treviño', i: 'IR', r: 'Vendedor Sr.', s: 'Screening OK', pay: '$28,000 al mes · Neto', y: '6 años', q: [['yes', '3 años en ventas'], ['yes', 'Experiencia en autoservicio'], ['part', 'Licencia de manejo']] },
  dan: { n: 'Daniel Peña Ortiz', i: 'DP', r: 'Supervisor de Rutas', s: 'Screening', pay: '$34,000 al mes · Neto', y: '5 años', q: [['yes', '5 años en logística'], ['part', 'Manejo de un WMS'], ['no', 'Inglés intermedio']] },
};
const KIND = [['question', 'Preguntas del cliente', 'msg', ['question']], ['decide', 'Te toca decidir', 'go', ['to_move', 'declined']], ['fail', 'Envíos por revisar', 'mail', ['undelivered', 'overdue']], ['stalled', 'Detenidos', 'clock', ['stalled']]];
const IC = { question: 'msg', to_move: 'go', declined: 'down', undelivered: 'mail', overdue: 'warn', waiting: 'hour', stalled: 'clock' };
const N = [
  { id: 'o1', k: 'overdue', w: 'Roberto Salinas', i: 'RS', h2: 'Roberto no ha respondido', t: 'No ha respondido por 3 candidatos', s: 'Esperas su respuesta por Hugo, Karla y Sonia.', v: VC, c: NA, d: 'Venció ayer', l: 1 },
  { id: 's1', k: 'stalled', w: 'Daniel Peña', i: 'DP', h2: 'Daniel lleva 8 días hábiles en Screening', t: 'Lleva 8 días hábiles en Screening', s: 'Nadie lo ha movido desde el 22 de diciembre.', v: VL, c: CA, d: '8 días', l: 1, p: 'dan' },
  { id: 'q1', k: 'question', w: 'Laura Méndez', i: 'LM', h2: 'Laura pregunta por Ana Sofía', t: 'Pregunta por Ana Sofía', s: 'Me gusta su perfil. ¿Puede viajar a Saltillo y Reynosa? Serían dos veces al mes, y a veces hay que quedarse una noche.', v: VL, c: CA, d: '10:39', g: 'Hoy', p: 'ana', h: [['me', 'Daniela Ríos', 'Hoy, 10:20', 'Es quien más puede crecer contigo. Domina los datos y los sistemas; le falta haber dirigido un equipo grande.'], ['LM', 'Laura Méndez', 'Hoy, 10:39', 'Me gusta su perfil. ¿Puede viajar a Saltillo y Reynosa? Serían dos veces al mes, y a veces hay que quedarse una noche. Si no puede, prefiero saberlo antes de entrevistarla.']] },
  { id: 'm1', k: 'to_move', w: 'Laura Méndez', i: 'LM', h2: 'Te toca mover a Jorge Luis', t: 'Aprobó a Jorge Luis. Te toca moverlo', s: 'Me interesa. Puedo el jueves o el viernes por la mañana.', v: VL, c: CA, d: '9:12', g: 'Hoy', p: 'jor' },
  { id: 'd1', k: 'declined', w: 'Roberto Salinas', i: 'RS', h2: 'Roberto prefiere no avanzar con Paola', t: 'Prefiere no avanzar con Paola', s: 'Necesito a alguien que ya haya vendido en autoservicio.', v: VV, c: NA, d: '8:50', g: 'Hoy', p: 'pao' },
  { id: 'q2', k: 'question', w: 'Roberto Salinas', i: 'RS', h2: 'Roberto pregunta por Iván', t: 'Pregunta por Iván', s: '¿Tiene coche propio o necesitaría uno de la empresa?', v: VV, c: NA, d: 'Ayer', g: 'Ayer', p: 'iva', h: [['me', 'Daniela Ríos', 'Ayer, 12:05', 'Iván vendió seis años en cadenas de autoservicio del norte. Conoce a los compradores.'], ['RS', 'Roberto Salinas', 'Ayer, 17:31', '¿Tiene coche propio o necesitaría uno de la empresa?']] },
  { id: 'u1', k: 'undelivered', w: 'Mira Cantú', i: 'MC', h2: 'A Mira no le llegó tu envío', t: 'No le llegó tu envío', s: 'El correo mira@cerroalto.mx rebotó. Confirma su dirección.', v: VL, c: CA, d: 'Ayer', g: 'Ayer' },
  { id: 'w1', st: 'wait', k: 'waiting', w: 'Laura Méndez', i: 'LM', h2: 'Laura ya vio a Sonia y a Héctor', t: 'Ya vio a Sonia y a Héctor', s: 'Todavía no responde.', v: VL, c: CA, d: 'Hasta el jueves' },
  { id: 'w2', st: 'wait', k: 'waiting', w: 'Roberto Salinas', i: 'RS', h2: 'Roberto no ha abierto tu envío', t: 'No ha abierto tu envío', s: 'Le recordamos mañana a las 9:00.', v: VC, c: NA, d: 'Hasta el viernes' },
  { id: 'z1', st: 'snz', k: 'stalled', w: 'Óscar Treviño', i: 'OT', h2: 'Óscar lleva 9 días hábiles en Screening', t: 'Lleva 9 días hábiles en Screening', s: 'Lo pospusiste el viernes.', v: VL, c: CA, d: 'Vuelve el 11 de enero' },
  { id: 'h1', st: 'done', k: 'question', w: 'Laura Méndez', i: 'LM', h2: 'Laura ya tiene respuesta sobre Mariana', t: 'Ya tiene respuesta sobre Mariana', s: 'Contestó Daniela.', v: VL, c: CA, d: 'Ayer' },
  { id: 'h2', st: 'done', k: 'to_move', w: 'Roberto Salinas', i: 'RS', h2: 'Roberto aprobó a Karla', t: 'Aprobó a Karla', s: 'Pasó en automático a Entrevista.', v: VC, c: NA, d: 'Viernes' },
];
N.forEach(n => { n.st ??= 'todo'; });
const VS = [['todo', 'Por hacer', 'inbox'], ['wait', 'Esperando', 'hour'], ['snz', 'Pospuestos', 'clock'], ['done', 'Hechos', 'check']];
const Y = { v: 'todo', k: null, c: null, q: '', late: false, sel: sm() ? null : 'q1', pg: 'l', dr: {}, done: null };
let last, timer;

const count = (v, k, c) => N.filter(n => n.st === v && (!k || KIND.find(x => x[0] === k)[3].includes(n.k)) && (!c || n.c === c)).length;
const inV = n => n.st === Y.v && (!Y.k || KIND.find(x => x[0] === Y.k)[3].includes(n.k)) && (!Y.c || n.c === Y.c) && (!Y.late || n.l) && (!Y.q || [n.w, n.t, n.s, n.v, n.c, P[n.p]?.n].join(' ').toLowerCase().includes(Y.q.toLowerCase()));
const cur = () => N.find(n => n.id === Y.sel), viewName = () => VS.find(v => v[0] === Y.v)[1], kindName = () => KIND.find(x => x[0] === Y.k)?.[1], ini = c => c === CA ? 'CA' : 'NA', given = n => n.w.split(' ')[0];
const nav = (a, v, icon, label, n, on) => `<button class="n" data-a="${a}" data-v="${v}" ${on ? 'aria-current="true"' : ''}>${icon}<span>${label}</span>${n ? `<em>${n}</em>` : ''}</button>`;
const kinds = () => `<h2>Por tipo</h2>${KIND.map(([k, l, i]) => nav('kind', k, I(i), l, count('todo', k, Y.c), Y.k === k)).join('')}<h2>Clientes</h2>${[CA, NA].map(c => nav('cli', c, `<i class="co">${ini(c)}</i>`, c.replace('Distribuidora ', ''), count(Y.v, Y.k, c), Y.c === c)).join('')}`;
const menu = () => VS.map(([k, l, i]) => nav('view', k, I(i), l, k === 'done' ? 0 : count(k, null, Y.c), Y.v === k && !Y.k)).join('') + kinds();

const row = n => `<div class="rw K-${n.k}" data-r="${n.id}"><button data-a="sel" data-id="${n.id}" ${Y.sel === n.id ? 'aria-current="true"' : ''}><span class="fa" aria-hidden="true">${n.i}<u>${I(n.st === 'done' ? 'check' : IC[n.k])}</u></span><span style="min-width:0"><span class="l"><b>${n.w}${n.k === 'stalled' ? '' : ` <i>· ${n.c.replace('Distribuidora ', '')}</i>`}</b><time class="${n.l && n.st === 'todo' ? 'late' : ''}">${n.d}</time></span><strong>${n.t}</strong><p>${n.s}</p><small>${n.v}</small></span></button></div>`;
const rows = () => {
  const L = N.filter(inV);
  if (!L.length) return `<div class="none"><span class="ck yes">${I('check')}</span><b style="font-size:16px">${Y.q ? 'No encontramos eso' : Y.v === 'todo' ? 'No te falta nada aquí' : 'Nada por aquí'}</b><p>${Y.q ? 'Prueba con el nombre de la persona, del cliente o de la vacante.' : 'Lo que dependa de ti aparece solo. No tienes que anotarlo.'}</p></div>`;
  if (Y.v !== 'todo') return L.map(row).join('');
  return [['Se están atrasando', L.filter(n => n.l), 1], ['Hoy', L.filter(n => n.g === 'Hoy')], ['Ayer', L.filter(n => n.g === 'Ayer')]].filter(g => g[1].length).map(([t, l, w]) => `<h3 class="${w ? 'late' : ''}">${t}</h3>${l.map(row).join('')}`).join('');
};
const head = () => LAY === '2' ? `<header class="hd"><button class="pick" data-a="pick" aria-haspopup="menu">${viewName()}<em>${count(Y.v)}</em>${I('chev')}</button><label class="sw">Solo atrasados<input type="checkbox" id="lt" ${Y.late ? 'checked' : ''}><s></s></label></header>`
  : LAY === '3' ? `<header class="hd"><b>Bandeja</b><button class="sq" data-a="pickc" aria-label="Filtrar por cliente" title="Filtrar por cliente">${I('filt')}</button></header>`
  : `<header class="hd">${ROOT.classList.contains('slim') ? `<button class="sq" style="margin-left:-10px" data-a="slim" aria-label="Mostrar vistas y clientes" title="Mostrar vistas y clientes">${I('side')}</button>` : ''}<b>${kindName() ?? viewName()}<small>${N.filter(inV).length || ''}</small></b></header>`;
const pills = (cls, zero) => `<div class="${cls}" role="group" aria-label="Vistas">${VS.map(([k, l]) => { const n = k === 'done' || zero && k !== 'todo' ? 0 : count(k); return `<button data-a="view" data-v="${k}" ${Y.v === k ? 'aria-current="true"' : ''}>${l}${n ? ` <em style="font-style:normal">${n}</em>` : ''}</button>`; }).join('')}</div>`;
const list = () => `<section class="ls2" aria-label="Pendientes"><div class="mt"><b>Bandeja</b><button class="sq" data-a="sheet" aria-label="Filtrar por tipo o cliente">${I('filt')}</button></div>${head()}<label class="find">${I('find')}<span class="sr">Buscar en la bandeja</span><input id="fq" type="search" placeholder="Buscar persona, cliente o vacante" value="${Y.q}"></label>${pills('chips')}${LAY === '3' ? pills('tabs', 1) : ''}${Y.k || Y.c ? `<div class="on"><span>${[sm() || LAY !== '1' ? kindName() : '', Y.c].filter(Boolean).join(' · ') || 'Solo este tipo'}</span><button data-a="clear">Quitar filtro</button></div>` : ''}<div class="sl">${rows()}</div></section>`;

const person = p => LAY === '3' ? '' : `<div class="pr"><span class="av me" aria-hidden="true">${p.i}</span><div><b>${p.n}</b><p>${p.r} · ${p.s}</p></div><button class="b">Ver ficha</button></div>`;
const said = m => `<article class="mg ${m[0] === 'me' ? 'me' : ''}"><span class="av ${m[0] === 'me' ? 'me' : ''}" aria-hidden="true">${m[0] === 'me' ? 'DR' : m[0]}</span><div><h4>${m[1]}<span>${m[2]}</span></h4><div class="tx">${m[3]}</div></div></article>`;
const hist = L => `<ul class="hs">${L.map(([i, t, d]) => `<li>${I(i)}<b>${t}</b><span>${d}</span></li>`).join('')}</ul>`;
const who = (i, n, t) => `<div class="pr"><span class="av" aria-hidden="true">${i}</span><div><b>${n}</b><p>${t}</p></div><button class="b">${I('phone')}Llamar</button></div>`;
const B = {
  question: n => `${person(P[n.p])}<p class="ev2">Se lo enviaste a ${given(n)}</p>${n.h.map(said).join('')}`,
  to_move: n => `${person(P[n.p])}${said([n.i, n.w, 'Hoy, 9:12', n.s])}${hist([['send', 'Se lo enviaste a Laura', 'Ayer, 18:40'], ['eye', 'Laura abrió el envío', 'Hoy, 9:04'], ['check', 'Le interesa', 'Hoy, 9:12']])}`,
  declined: n => `${person(P[n.p])}${said([n.i, n.w, 'Hoy, 8:50', n.s])}<p class="mu" style="font-size:14px">Motivo que marcó: le falta experiencia.</p>`,
  overdue: () => `<p class="say2">Le pediste respuesta para ayer y ya le recordamos dos veces.</p>${who('RS', 'Roberto Salinas', 'Abrió el envío el viernes · 81 2045 7781')}<div class="grp">${[['HV', 'Hugo Villaseñor', 'Comprador Jr.'], ['KQ', 'Karla Quintanilla', 'Analista de Compras'], ['SC', 'Sonia Cavazos', 'Coordinadora de Compras']].map(c => `<div class="pr"><span class="av me" aria-hidden="true">${c[0]}</span><div><b>${c[1]}</b><p>${c[2]}</p></div></div>`).join('')}</div>`,
  undelivered: () => `<p class="say2">El correo de Mira rebotó, así que no ha visto a los candidatos. Laura sí lo recibió.</p>${who('MC', 'Mira Cantú', 'mira@cerroalto.mx · 81 1290 4410')}`,
  stalled: n => `${person(P[n.p] ?? { i: n.i, n: n.w, r: 'Supervisor de Patio', s: 'Screening' })}<p class="say2">${n.st === 'snz' ? 'Lo pospusiste el viernes. Vuelve solo a «Por hacer» el 11 de enero.' : 'Está en Screening desde el 22 de diciembre y no se ha movido. ¿Qué pasó?'}</p>`,
  waiting: n => `<p class="say2">${n.id === 'w1' ? 'Laura abrió el envío hoy a las 8:15 y tiene hasta el jueves.' : 'Roberto no ha abierto el correo. Le recordamos mañana a las 9:00.'}</p>${hist([['send', 'Lo enviaste', 'Ayer, 17:05'], ...(n.id === 'w1' ? [['eye', 'Laura lo abrió', 'Hoy, 8:15']] : [])])}`,
};
const nextOne = () => N.filter(inV).find(n => n.id !== Y.sel);
const act = (text, said2, cls = '', icon = '') => `<button class="b ${cls}" data-a="fin" data-m="${said2}">${icon ? I(icon) : ''}${text}</button>`;
function foot(n) {
  if (Y.done === n.id) return `<div class="ft"><div class="ok2"><span class="ck yes">${I('check')}</span><div>${last.msg}<small>Salió de tus pendientes</small></div><button class="b g" data-a="undo">Deshacer</button>${nextOne() ? `<button class="b p" data-a="next">Siguiente${I('go')}</button>` : ''}</div></div>`;
  if (n.st === 'done') return '';
  if (n.st === 'snz') return `<div class="ft"><div class="act2"><button class="b" data-a="bring">${I('undo')}Traerlo ahora</button></div></div>`;
  const f = given(n);
  if (n.k === 'question') return `<div class="ft"><form class="wr"><label class="sr" for="tx">Respuesta para ${f}</label><textarea id="tx" placeholder="Respóndele a ${f}">${Y.dr[n.id] ?? ''}</textarea><div><p>Le llega por correo y queda en su portal</p><button class="b p">${I('send')}Enviar</button></div></form></div>`;
  return `<div class="ft"><div class="act2">${{
    to_move: act('Descartar', 'Jorge Luis quedó fuera', 'd') + act('Mover a Entrevista', 'Jorge Luis pasó a Entrevista', 'p', 'go'),
    declined: act('Mantener en el proceso', 'Paola sigue en el proceso') + act('Descartar', 'Paola quedó fuera', 'p'),
    overdue: act('Recordarle ahora', 'Le recordaste a Roberto', 'p', 'send'), undelivered: act('Corregir su correo', 'Corregiste el correo de Mira', 'p'),
    stalled: act('Descartar', 'Daniel quedó fuera', 'd') + act('Mover a Screening OK', 'Daniel pasó a Screening OK', 'p', 'go'), waiting: `<button class="b" data-a="tip" data-m="Le recordaste a ${f}">${I('send')}Recordarle ahora</button>`,
  }[n.k]}</div></div>`;
}
function detail() {
  const n = cur();
  if (!n) return '<main class="dt"><div class="none"><p>Elige un pendiente para verlo aquí.</p></div></main>';
  return `<main class="dt"><header><button class="sq bk" data-a="back" aria-label="Volver a la bandeja">${I('back')}</button><div><h2 tabindex="-1">${n.h2}</h2><p>${n.v} · ${n.c}</p></div>${n.st === 'todo' && Y.done !== n.id ? `<button class="b" data-a="snooze" aria-label="Posponer">${I('clock')}<span>Posponer</span></button>` : ''}</header><div class="bd2"><div>${n.st === 'done' && !n.h && !n.p ? `<p class="say2">${n.s}</p>` : B[n.k](n)}</div></div>${foot(n)}</main>`;
}
function side() {
  const n = cur(), p = P[n?.p];
  if (!n) return '';
  if (!p) return `<aside class="cx" aria-label="La vacante"><h2 style="margin:0">${n.v}</h2><p>${n.c}</p><h3>En esta vacante</h3><dl><div><dt>En proceso</dt><dd>12 candidatos</dd></div><div><dt>Con el cliente</dt><dd>3</dd></div><div><dt>Entrega</dt><dd>8 de enero</dd></div></dl><button class="b" style="margin-top:20px">Abrir el pipeline</button></aside>`;
  return `<aside class="cx" aria-label="El candidato"><span class="av me" aria-hidden="true">${p.i}</span><h2>${p.n}</h2><p>${p.r}</p><h3>De un vistazo</h3><dl><div><dt>Etapa</dt><dd>${p.s}</dd></div><div><dt>Experiencia</dt><dd>${p.y}</dd></div><div><dt>Espera ganar</dt><dd>${p.pay}</dd></div></dl><h3>Lo que pide la vacante</h3><ul>${p.q.map(([m, t]) => `<li class="${m}">${I(m === 'yes' ? 'check' : m === 'part' ? 'dash' : 'x')}<span>${t}<span class="sr">: ${m === 'yes' ? 'cumple' : m === 'part' ? 'por confirmar' : 'no cumple'}</span></span></li>`).join('')}</ul><button class="b" style="margin-top:22px">Ver su ficha</button><button class="b">${I('file')}Ver su CV</button></aside>`;
}
const RL = [['grid', 'Dashboard'], ['inbox', 'Bandeja'], ['case', 'Vacantes'], ['users', 'Base de talento'], ['bldg', 'Clientes'], ['bars', 'Métricas']];
const rail = () => `<nav class="rail" aria-label="PeopleFlow"><b style="font-size:20px;letter-spacing:-.06em;height:44px;display:flex;align-items:center">p<span style="color:var(--pt)">f</span></b>${RL.map(([i, l]) => `<button class="ib" aria-label="${l}" title="${l}" ${l === 'Bandeja' ? 'aria-current="page"' : ''}>${I(i)}${i === 'inbox' && count('todo') ? `<em>${count('todo')}</em>` : ''}</button>`).join('')}<span class="av s me" aria-hidden="true">DR</span></nav>`;

function paint() {
  const y = $('.sl')?.scrollTop ?? 0, typing = document.activeElement?.id === 'fq' && $('#fq').selectionStart;
  $('#x').className = 'pg-' + Y.pg;
  $('#x').innerHTML = rail() + (LAY === '1' ? `<nav class="vw" aria-label="Vistas, tipos y clientes"><div><header><h1>Bandeja</h1><button class="sq" data-a="slim" aria-label="Ocultar vistas y clientes" title="Ocultar vistas y clientes">${I('side')}</button></header>${menu()}</div></nav>` : '') + list() + detail() + (LAY === '3' ? side() : '');
  $('.sl').scrollTop = y;
  if (typing !== false) { $('#fq').focus(); $('#fq').setSelectionRange(typing, typing); }
}
const tip = (t, undo) => { $('#tip').innerHTML = `<div class="tip2" role="status">${t}${undo ? '<button data-a="undo">Deshacer</button>' : '<span style="width:8px"></span>'}</div>`; clearTimeout(timer); timer = setTimeout(() => { $('#tip').innerHTML = ''; }, 5000); };
const first = () => { Y.sel = sm() ? null : N.find(inV)?.id; Y.done = null; Y.pg = 'l'; };
function leave(st, msg, stay) {
  const n = cur(), r = $(`[data-r="${n.id}"]`);
  last = { id: n.id, st: n.st, h: n.h && [...n.h], msg, v: Y.v };
  const go = () => { n.st = st; if (stay) Y.done = n.id; else { first(); tip(msg, true); } paint(); $('#live').textContent = msg; };
  if (r && !calm && !sm()) { r.classList.add('bye'); setTimeout(go, 240); } else go();
}
const close = () => { $('.mn')?.remove(); $('.sheet')?.remove(); };
function drop(b, html, right) {
  close();
  const q = b.getBoundingClientRect(), m = document.createElement('div');
  m.className = 'mn'; m.setAttribute('role', 'menu'); m.style.top = q.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - 252, right ? q.right - 240 : q.left)) + 'px'; m.innerHTML = html;
  document.body.append(m); $('button', m).focus();
}
const A = {
  view(b) { Object.assign(Y, { v: b.dataset.v, k: null }); first(); paint(); },
  kind(b) { Object.assign(Y, { v: 'todo', k: Y.k === b.dataset.v ? null : b.dataset.v }); first(); paint(); },
  cli(b) { Y.c = Y.c === b.dataset.v ? null : b.dataset.v; first(); paint(); },
  clear() { Y.k = Y.c = null; first(); paint(); },
  slim() { ROOT.classList.toggle('slim'); paint(); },
  sel(b) { Y.sel = b.dataset.id; Y.done = null; Y.pg = 'd'; paint(); (sm() ? $('.dt h2') : $(`[data-id="${Y.sel}"]`)).focus({ preventScroll: true }); const c = $('.bd2'); c.scrollTop = c.scrollHeight; },
  back() { const i = Y.sel; Object.assign(Y, { pg: 'l', sel: null, done: null }); paint(); $(`[data-id="${i}"]`)?.focus(); },
  next() { const n = nextOne(); Object.assign(Y, { done: null, sel: n.id, pg: 'd' }); paint(); $('.dt h2').focus(); },
  fin(b) { leave('done', b.dataset.m, true); }, tip(b) { tip(b.dataset.m); }, bring() { leave('todo', 'Volvió a «Por hacer»'); },
  snooze(b) { drop(b, [['Más tarde', '15:00'], ['Mañana', '9:00'], ['El lunes', '9:00'], ['Elegir día', '']].map(x => `<button role="menuitem" data-a="zz">${x[0]}<em>${x[1]}</em></button>`).join(''), true); },
  zz(b) { const t = b.firstChild.textContent.toLowerCase(); leave('snz', t === 'elegir día' ? 'Pospuesto' : `Vuelve ${t}`); },
  pick(b) { drop(b, VS.map(([k, l, i]) => `<button role="menuitem" data-a="view" data-v="${k}" ${Y.v === k ? 'aria-current="true"' : ''}>${I(i)}${l}<em>${k === 'done' ? '' : count(k)}</em></button>`).join('')); },
  pickc(b) { drop(b, [CA, NA].map(c => `<button role="menuitem" data-a="cli" data-v="${c}" ${Y.c === c ? 'aria-current="true"' : ''}><i class="co">${ini(c)}</i>${c}<em>${count(Y.v, null, c)}</em></button>`).join(''), true); },
  sheet() { close(); const s = document.createElement('div'); s.className = 'sheet'; s.innerHTML = `<div role="dialog" aria-label="Filtrar">${kinds()}</div>`; s.addEventListener('click', e => { if (e.target === s) close(); }); document.body.append(s); $('button', s).focus(); },
  undo() { const n = N.find(x => x.id === last.id); n.st = last.st; if (last.h) n.h = last.h; Object.assign(Y, { v: last.v, sel: n.id, done: null }); if (sm()) Y.pg = 'd'; $('#tip').innerHTML = ''; paint(); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!e.target.closest('.mn,.sheet') && !['snooze', 'pick', 'pickc', 'sheet'].includes(b?.dataset.a)) close();
  if (!b) return;
  A[b.dataset.a](b);
  if (['view', 'kind', 'cli', 'zz'].includes(b.dataset.a)) close();
});
document.addEventListener('input', ({ target: t }) => {
  if (t.id === 'fq') { Y.q = t.value; paint(); }
  if (t.id === 'tx') Y.dr[Y.sel] = t.value;
  if (t.id === 'lt') { Y.late = t.checked; first(); paint(); $('#lt').focus(); }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#tx').value.trim().replace(/[<>&]/g, '');
  if (!v) return $('#tx').focus();
  const n = cur(), before = [...n.h];
  n.h.push(['me', 'Daniela Ríos', 'Ahora', v]); Y.dr[n.id] = '';
  leave('done', `Le respondiste a ${given(n)}`, true); last.h = before;
  setTimeout(() => { const c = $('.bd2'); c.scrollTop = c.scrollHeight; }, 300);
});
document.addEventListener('keydown', e => {
  const { key: pressed, target: t } = e;
  if (pressed === 'Escape') close();
  if (pressed === 'Enter' && (e.metaKey || e.ctrlKey) && t.id === 'tx') t.form.requestSubmit();
  if ((pressed === 'ArrowDown' || pressed === 'ArrowUp') && t.closest('.rw,.mn')) {
    const L = $$(t.closest('.mn') ? '.mn button' : '.rw>button'), to = L[L.indexOf(t.closest('button')) + (pressed === 'ArrowDown' ? 1 : -1)];
    if (to) { e.preventDefault(); to.focus(); }
  }
});
paint();
