// Choosing who you look like. MODE says which artboard this is.
const P = { check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01"/>', smile: '<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500a4.500 4.500 0 0 0 7 0M9 9.500h.01M15 9.500h.01"/>', out: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>', hist: '<path d="M4 12a8 8 0 1 0 2.500-5.800L4 8.500M4 4v4.500h4.500M12 8v4l3 2"/>', dots: '<path d="M12 5h.01M12 12h.01M12 19h.01"/>', grid: '<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/>', inbox: '<path d="M4 13h4l1.500 3h5L16 13h4M4 13l2.500-8h11L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/>', cal: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', case: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', users: '<circle cx="9" cy="8" r="3.500"/><path d="M3 20a6 6 0 0 1 12 0M16 4.500a3.500 3.500 0 0 1 0 7M18 14.500a6 6 0 0 1 3 5.500"/>', thumb: '<path d="M7 11v9H4v-9ZM7 11l4-8a2.500 2.500 0 0 1 2.500 3L13 9h5a2 2 0 0 1 2 2.300l-1.200 7A2 2 0 0 1 16.800 20H7"/>', help: '<path d="M9 9a3 3 0 1 1 4.600 2.500c-1 .7-1.600 1.200-1.600 2.500M12 18h.01"/>', clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3 2"/>', move: '<path d="M5 12h14M13 6l6 6-6 6"/>', left: '<path d="m15 18-6-6 6-6"/>', shield: '<path d="M12 3 5 6v5c0 4.500 3 8 7 10 4-2 7-5.500 7-10V6Z"/>' };
const I = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`, $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)];
const PEOPLE = { theo: 'Barba, sin cabello', noa: 'Rizos y lentes', ines: 'Cabello ondulado con canas', kai: 'Cabello oscuro con puntas azules', marlo: 'Cabello corto y sonrisa', mira: 'Cabello largo ondulado', aster: 'Cabello rojizo corto', eden: 'Trenzas largas', juno: 'Cabello corto alto', omar: 'Rizos y bigote', lumi: 'Canas recogidas y lentes', rowan: 'Canas y bigote', zuri: 'Trenzas recogidas', mio: 'Coleta y flequillo', pax: 'Cabello a la barbilla', roux: 'Gorro y rizos azules', ren: 'Cabello oscuro corto', sota: 'Cabello oscuro peinado', aoi: 'Cabello largo lacio', sora: 'Cabello alborotado' };
const PETS = { 'ember-fox': 'Zorro', 'moss-capybara': 'Capibara', 'honey-bear': 'Oso', 'moon-cat': 'Gato', 'comet-shiba': 'Perro', 'puddle-penguin': 'Pingüino', 'rain-frog': 'Rana', 'cloud-bunny': 'Conejo', 'cocoa-raccoon': 'Mapache', 'sprout-hedgehog': 'Erizo', 'star-duck': 'Pato', 'bloom-deer': 'Venado', 'shell-otter': 'Nutria', 'dream-alpaca': 'Alpaca', 'pebble-seal': 'Foca', 'acorn-squirrel': 'Ardilla', 'peach-hamster': 'Hámster', 'snow-ferret': 'Hurón', 'dusk-bat': 'Murciélago', 'lantern-moth': 'Polilla' };
const NAMES = { ...PEOPLE, ...PETS }, mix = () => Object.keys(PEOPLE).flatMap((id, i) => [id, Object.keys(PETS)[i]]);
const COLORS = [['#C9BCE8', 'Lila'], ['#A9C4E8', 'Azul'], ['#9FD8C6', 'Menta'], ['#CFDB9F', 'Lima'], ['#EFD08E', 'Amarillo'], ['#F2B08F', 'Durazno'], ['#EBA9B4', 'Rosa'], ['#D3C6B4', 'Arena']];
const TEAM = { olga: { n: 'Olga Dueña', i: 'OD', r: 'Dueña', f: 'ines', c: 6 }, diana: { n: 'Diana Robles', i: 'DR', r: 'Reclutadora', f: 'cloud-bunny', c: 1 }, ivan: { n: 'Iván Cárdenas', i: 'IC', r: 'Reclutador', f: null, c: 0 } };
const S = { f: MODE === 'pick' ? null : 'noa', c: 2, open: MODE === 'phone', menu: false, pick: MODE === 'phone' ? 'noa' : null, pc: 2, show: 'all', on: true, fresh: false };
if (MODE === 'pick') { S.open = true; S.pick = 'theo'; S.pc = 1; }
const face = (f, c, ini, cl = '') => f ? `<span class="pic fc ${cl}" style="--c:${COLORS[c][0]}" aria-hidden="true"><span class="f-${f}"></span></span>` : `<span class="pic ${cl}" aria-hidden="true">${ini}</span>`;
const sized = (h, s) => h.replace('style="', `style="--s:${s}px;`).replace(/(<span class="pic [^"]*")(?! style)( aria)/, `$1 style="--s:${s}px"$2`);
const me = (s = 40) => sized(face(S.f, S.c, 'RR'), s), of = (k, s = 40) => sized(face(S.on ? TEAM[k].f : null, TEAM[k].c, TEAM[k].i), s), mine = s => S.on ? me(s) : sized(face(null, 0, 'RR'), s);
const tip = t => { const e = $('#tip'); e.textContent = t; e.classList.add('on'); clearTimeout(tip.t); tip.t = setTimeout(() => e.classList.remove('on'), 3200); };

const list = () => S.show === 'people' ? Object.keys(PEOPLE) : S.show === 'pets' ? Object.keys(PETS) : mix();
const taken = () => Object.values(TEAM).find(t => t.f === S.pick);
const note = () => { const t = taken(); return !S.pick ? 'Te verán con tus iniciales, como hasta ahora.' : t ? `${t.n.split(' ')[0]} ya usa este. ${t.c === S.pc ? 'Con otro color no los confunden.' : 'Con tu color no los confunden.'}` : ''; };
const swatches = () => `<div class="cl ${S.pick ? '' : 'off'}"><span class="lab" id="lc">Color de fondo</span><div class="sw" role="radiogroup" aria-labelledby="lc">${COLORS.map(([c, n], i) => `<button role="radio" data-a="color" data-v="${i}" style="--c:${c}" aria-checked="${S.pc === i}" aria-label="${n}" ${S.pick ? '' : 'disabled'} tabindex="${S.pc === i ? 0 : -1}">${S.pc === i ? I('check') : ''}</button>`).join('')}</div></div>`;
const filters = () => `<div class="fl" role="group" aria-label="Qué se muestra">${[['all', 'Todos'], ['people', 'Personas'], ['pets', 'Animalitos']].map(([k, n]) => `<button class="k" data-a="show" data-v="${k}" aria-pressed="${S.show === k}">${n}</button>`).join('')}<button class="dc" data-a="dice" ${MODE === 'phone' ? 'aria-label="Sorpréndeme"' : ''}>${I('dice')}${MODE === 'phone' ? '' : 'Sorpréndeme'}</button></div>`;
const cell = (f, n) => { const on = S.pick === f; return `<button role="radio" data-a="face" data-v="${f ?? ''}" aria-checked="${on}" aria-label="${n}" title="${n}" tabindex="${on ? 0 : -1}">${f ? face(f, S.pc, '') : face(null, 0, 'RR')}${on ? `<span class="ck">${I('check')}</span>` : ''}</button>`; };
const grid = () => `<div class="fs" role="radiogroup" aria-label="Avatares">${cell(null, 'Mis iniciales')}${list().map(f => cell(f, NAMES[f])).join('')}</div>`;
const changed = () => S.pick !== S.f || S.pick && S.pc !== S.c;
const big = () => face(S.pick, S.pc, 'RR', S.fresh ? 'new' : '');
const picker = () => `<div class="ve" data-a="veil"><div class="dg" role="dialog" aria-modal="true" aria-labelledby="ti"><header><h2 id="ti">Elige tu avatar</h2><button class="ib" data-a="close" aria-label="Cerrar">${I('x')}</button></header>
  <div class="bd"><div class="me0">${big()}<b>Rafa Reclutador</b><span class="ro">Reclutador</span>${swatches()}<p class="nt" role="status">${note()}</p></div><div class="gd">${filters()}${grid()}</div></div>
  <footer><button class="btn out" data-a="close">Cancelar</button><button class="btn pri" data-a="save" ${changed() ? '' : 'disabled'}>Guardar</button></footer></div></div>`;
const sheet = () => `<div class="vp" data-a="veil"><div class="sh1" role="dialog" aria-modal="true" aria-labelledby="ti"><header><h2 id="ti">Elige tu avatar</h2><button class="ib" data-a="close" aria-label="Cerrar">${I('x')}</button></header>
  <div class="wh">${big()}<div><b>Rafa Reclutador</b><small>${note() || 'Así te ve tu equipo.'}</small></div></div>${swatches().replace('<span class="lab" id="lc">', '<span class="sr" id="lc">')}${filters()}${grid()}
  <footer><button class="btn pri wide" data-a="save" ${changed() ? '' : 'disabled'}>Guardar</button></footer></div></div>`;

const nav = () => `<nav class="sd" aria-label="PeopleFlow"><span class="lo">people<em>flow</em></span>${[['grid', 'Dashboard'], ['inbox', 'Bandeja'], ['cal', 'Calendario'], ['case', 'Vacantes'], ['users', 'Base de talento'], ['shield', 'Equipo']].map(([i, n]) => `<a href="#x" ${n === 'Equipo' ? 'aria-current="page"' : ''}>${I(i)}${n}</a>`).join('')}
  <button class="acc" data-a="menu" aria-expanded="${S.menu}" aria-haspopup="menu">${me(38)}<span><b>Rafa Reclutador</b><small>rafa@altavista.mx</small></span>${I('dots')}</button></nav>`;
const menu = () => `<div class="mn" role="menu"><button role="menuitem" data-a="open">${I('smile')}Elegir avatar</button><button role="menuitem">${I('hist')}Mi historial de vacantes</button><hr><button role="menuitem">${I('out')}Cerrar sesión</button></div>`;
const team = () => `<ul class="tm">${[['olga'], [null], ['diana'], ['ivan']].map(([k]) => k ? `<li>${of(k, 44)}<span><b>${TEAM[k].n}</b><small>${k}@altavista.mx</small></span><span class="rl">${TEAM[k].r}</span></li>` : `<li>${me(44)}<span><b>Rafa Reclutador</b><small>rafa@altavista.mx</small></span><span class="rl">Reclutador · Tú</span></li>`).join('')}</ul>`;
const app = () => `<div class="w0">${nav()}<main class="ct"><h1>Equipo</h1><p class="sub">Quiénes trabajan en Altavista Talento.</p>${team()}</main></div>${S.menu ? menu() : ''}${S.open ? picker() : ''}`;
const phone = () => `<div class="ph"><div class="tb"><b>Equipo</b><button class="ib" data-a="open" aria-label="Elegir avatar">${me(34)}</button></div><div class="cu">${team()}</div></div>${S.open ? sheet() : ''}`;

const row = (pic, icon, t, s) => `<div class="rw"><span class="in0">${pic}<span class="tp">${I(icon)}</span></span><div><p>${t}</p><small>${s}</small></div></div>`;
const card = (ini, n, r, w) => `<div class="kd"><div class="tt"><span class="pic ini" aria-hidden="true">${ini}</span><div><b>${n}</b><small>${r}</small></div></div><div class="wt">${w}</div></div>`;
const seen = () => `<main class="sn"><div class="hd"><div><h1>Dónde se ve</h1><p class="sub">Donde hoy hay dos letras o un icono, aparece quién fue. Los candidatos siempre llevan sus iniciales.</p></div><div class="ab" role="group" aria-label="Comparar"><button data-a="on" data-v="" aria-pressed="${!S.on}">Hoy</button><button data-a="on" data-v="1" aria-pressed="${S.on}">Con avatares</button></div></div>
  <div class="gr0"><section><h2>La campana</h2><div class="bx">${row(of('olga'), 'help', '<b>Olga pregunta por Mariana Torres</b>', 'Jefe de Almacén · hace un momento')}${row(mine(40), 'thumb', '<b>Rafa te pide el visto bueno de Diego Salinas</b>', 'Jefe de Almacén · hace 5 min')}${row(of('diana'), 'move', '<b>Diana movió a Paola Garza a Screening</b>', 'Analista de Datos · hace 20 min')}${row(of('ivan'), 'move', '<b>Iván recuperó a Eva Ruiz</b>', 'Analista de Datos · ayer')}</div></section>
  <section><h2>Las preguntas</h2><div class="bx p"><div class="tlk">${of('olga', 34)}<div class="tl r"><small>Olga · hoy, 10:20 a.m.</small>¿Ha llevado un almacén con WMS? ¿Y cuántas personas tuvo a cargo?</div></div><div class="tlk">${mine(34)}<div class="tl"><small>Rafa · hoy, 10:42 a.m.</small>Sí, tres años con WMS y 24 personas.</div></div></div>
  <h2 style="margin-top:22px">El equipo de una vacante</h2><div class="bx p"><div style="display:flex;align-items:center;gap:14px"><span class="st0">${of('olga', 40)}${mine(40)}${of('diana', 40)}${of('ivan', 40)}</span><span style="font-size:14.5px;line-height:1.4"><b style="font-weight:600">Olga, Rafa y 2 más</b></span></div></div></section>
  <section><h2>El tablero</h2><div class="bx p" style="background:var(--q)">${card('MT', 'Mariana Torres', 'Supervisora de almacén', `${of('olga', 24)}Espera a Olga`)}${card('DS', 'Diego Salinas', 'Coordinador de inventarios', `${mine(24)}Lo lleva Rafa`)}</div><p class="nv">${I('check')}<span>Mariana y Diego son candidatos: solo iniciales, para que nadie decida por una cara.</span></p></section></div></main>`;

function draw(focus) {
  const keep = $('.fs')?.scrollTop ?? 0;
  $('#x').innerHTML = MODE === 'seen' ? seen() : MODE === 'phone' ? phone() : app();
  if ($('.fs')) $('.fs').scrollTop = keep;
  if (focus) $(focus)?.focus({ preventScroll: true });
}
function choose(f) { S.pick = f; S.fresh = true; draw(`.fs [aria-checked=true]`); S.fresh = false; $('.fs [aria-checked=true]')?.scrollIntoView({ block: 'nearest' }); }
document.addEventListener('click', event => {
  const b = event.target.closest('[data-a]'); if (!b) { if (S.menu) { S.menu = false; draw(); } return; }
  const { a, v } = b.dataset;
  if (a === 'veil' && event.target !== b) return;
  if (a === 'menu') { S.menu = !S.menu; draw(S.menu ? '.mn button' : '.acc'); }
  if (a === 'open') { Object.assign(S, { menu: false, open: true, pick: S.f, pc: S.c, show: 'all' }); draw('.fs [aria-checked=true]'); }
  if (a === 'close' || a === 'veil') { S.open = false; draw('.acc'); }
  if (a === 'show') { S.show = v; draw(`[data-a=show][data-v=${v}]`); $('.fs').scrollTop = 0; }
  if (a === 'color') { S.pc = +v; draw(`.sw [data-v="${v}"]`); }
  if (a === 'face') choose(v || null);
  if (a === 'dice') { const free = list().filter(f => f !== S.pick && !Object.values(TEAM).some(t => t.f === f)); S.pc = Math.floor(Math.random() * COLORS.length); choose(free[Math.floor(Math.random() * free.length)]); $('[data-a=dice]').focus({ preventScroll: true }); }
  if (a === 'save') { S.f = S.pick; S.c = S.pc; S.open = false; draw('.acc'); tip(S.f ? 'Listo. Así te ve ahora tu equipo' : 'Listo. Volviste a tus iniciales'); }
  if (a === 'on') { S.on = !!v; draw(`[data-a=on][data-v="${v}"]`); }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (S.open || S.menu)) { S.open = S.menu = false; draw('.acc'); }
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 0, ArrowUp: 0 }[event.key], box = event.target.closest?.('[role=radiogroup]'); if (step === undefined || !box) return;
  event.preventDefault(); const items = all('[role=radio]', box), cols = box.classList.contains('fs') ? (MODE === 'phone' ? 4 : 6) : 4, move = step || (event.key === 'ArrowDown' ? cols : -cols), to = items[items.indexOf(event.target) + move]; to?.click();
});
draw();
