// The recruiter's calendar and the form that puts a time to an interview. data-m: form (opens it), week (picks in the week), cal (the calendar alone).
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], dlg = $('#dlg'), sm = () => innerWidth < 1024, MODE = document.documentElement.dataset.m;
Object.assign(P, {
  plus: '<path d="M12 5v14M5 12h14"/>', video: '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 11 7-4v10l-7-4"/>', link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  call: '<path d="M22 16.900v3a2 2 0 0 1-2.200 2 19.800 19.800 0 0 1-8.600-3.100 19.500 19.500 0 0 1-6-6A19.800 19.800 0 0 1 2.100 4.200 2 2 0 0 1 4.100 2h3a2 2 0 0 1 2 1.700c.1 1 .4 1.900.7 2.800a2 2 0 0 1-.5 2.100L8.100 9.900a16 16 0 0 0 6 6l1.300-1.300a2 2 0 0 1 2.100-.4c.9.3 1.800.6 2.800.7a2 2 0 0 1 1.700 2Z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.300 21a2 2 0 0 0 3.400 0"/>',
});
const D = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'], DN = [4, 5, 6, 7, 8], TODAY = 1, NOW = 10.87, H = 80;
const hh = t => `${Math.floor(t)}:${String(Math.round(t % 1 * 60)).padStart(2, '0')}`, day = d => `${D[d].toLowerCase()} ${DN[d]}`, first = n => n.split(' ')[0];
const ACA = 'Distribuidora Cerro Alto', NAL = 'Norte Alimentos', LAURA = { n: 'Laura Méndez', i: 'LM', r: ACA }, ROB = { n: 'Roberto Salinas', i: 'RS', r: NAL };
const who = (p, s, q) => ({ ...p, s, q }), cand = (n, i) => ({ n, i, r: 'Candidato', c: 1 });
const E = [
  { id: 'e1', d: 0, t: 11, l: .75, n: 'Sonia Cavazos', v: JOB.title, how: 'Videollamada', at: 'meet.example/sonia', me: 1, g: [who(cand('Sonia Cavazos', 'SC'), 'ok')], ask: 1 },
  { id: 'e0', d: 0, t: 16, l: .75, n: 'Hugo Villaseñor', v: 'Analista de Compras', how: 'En persona', at: 'Av. Ruiz Cortines 1200, Monterrey', g: [who(cand('Hugo Villaseñor', 'HV'), 'ok'), who(ROB, 'ok')], done: 'Se hizo' },
  { id: 'e2', d: 1, t: 9, l: .75, n: 'Brenda Solís', v: 'Ejecutivo de Ventas', how: 'Videollamada', at: 'meet.example/brenda', me: 1, g: [who(cand('Brenda Solís', 'BS'), 'ok')], ask: 1 },
  { id: 'e3', d: 1, t: 16, l: .75, n: 'Paola Garza', v: 'Ejecutivo de Ventas', how: 'Videollamada', at: 'meet.example/paola', g: [who(cand('Paola Garza', 'PG'), 'ok'), who(ROB, 'un')] },
  { id: 'e4', d: 2, t: 10, l: 1, n: 'Jorge Luis Castañeda', v: JOB.title, how: 'En persona', at: 'Carretera a Laredo km 12, Apodaca', g: [who(cand('Jorge Luis Castañeda', 'JC'), 'no', 'Ese día viajo a Laredo. Puedo el jueves o el viernes por la tarde.'), who(LAURA, 'ok')] },
  { id: 'e5', d: 3, t: 9.5, l: .75, n: 'Raúl Ibarra Montes', v: JOB.title, how: 'Por teléfono', at: '81 1234 5609', me: 1, g: [who(cand('Raúl Ibarra Montes', 'RI'), 'ok')] },
  { id: 'e6', d: 3, t: 12, l: .75, n: 'Iván Robles', v: 'Ejecutivo de Ventas', how: 'Videollamada', at: 'meet.example/ivan', g: [who(cand('Iván Robles', 'IR'), 'ok'), who(ROB, 'ok')] },
];
const PA = [{ c: C[0], can: [3, 4], q: 'Laura puede jueves o viernes' }, { c: C[2], can: [3, 4], q: 'Laura puede jueves o viernes' }];
const Z = { pick: null, done: [], day: TODAY, move: null, born: null, F: null };
const pend = () => PA.filter(p => !Z.done.includes(p.c.id)), ob = id => E.find(e => e.id === id);
const past = e => e.d < TODAY || e.d === TODAY && e.t + e.l < NOW;
const st = e => e.done ? ['done', 'check', e.done] : past(e) ? ['ask', 'help', '¿Cómo fue?'] : e.g.some(g => g.s === 'no') ? ['no', 'x', `${first(e.g.find(g => g.s === 'no').n)} no puede`] : e.g.some(g => g.s === 'un') ? ['un', 'clock', e.g.filter(g => g.s === 'un').length > 1 ? 'Sin confirmar' : `Falta ${first(e.g.find(g => g.s === 'un').n)}`] : ['ok', 'check', 'Confirmada'];
const withWho = e => e.me ? 'contigo' : `con ${first(e.g.find(g => !g.c).n)}`;
const gone = (d, t) => d < TODAY || d === TODAY && t < NOW, clash = (d, t, l, skip) => E.find(e => e.id !== skip && e.d === d && t < e.t + e.l && e.t < t + l);
const free = (d, t, l, skip) => !gone(d, t) && !clash(d, t, l, skip);

/* ---------- the calendar ---------- */
const pa = () => pend().length ? `<ul class="pa">${pend().map(p => `<li><button data-a="pick" data-id="${p.c.id}" aria-pressed="${Z.pick === p.c.id}"><span class="av" aria-hidden="true">${p.c.ini}</span><span><b>${p.c.name}</b><small>${JOB.title}</small></span><span class="say2">${I('check')}${p.q}</span></button></li>`).join('')}</ul>` : '<p class="mu" style="font-size:14px;padding:0 4px">Nadie espera horario. Cuando un cliente apruebe a alguien, aparece aquí.</p>';
const month = () => { const a = [...'LMMJVSD'].map(x => `<span>${x}</span>`); [28, 29, 30, 31].forEach(n => a.push(`<i class="o">${n}</i>`)); for (let n = 1; n <= 31; n++) { const w = n >= 4 && n <= 8; a.push(`<i class="${w ? 'w' : ''} ${n === 4 ? 'a' : ''} ${n === 8 ? 'z' : ''} ${n === 5 ? 't' : ''} ${[4, 5, 6, 7, 12, 14].includes(n) ? 'd' : ''}">${n}</i>`); } return `<div class="mo" role="img" aria-label="Enero de 2027, semana del 4 al 8">${a.join('')}</div>`; };
const chip = e => { const [k, i, t] = st(e); return `<span class="st1 W-${k}">${k === 'ask' ? '' : I(i)}${t}</span>`; };
const evt = e => { const [k, , t] = st(e); return `<button class="evt ${k === 'ok' ? '' : k} ${past(e) && k !== 'ask' ? 'past' : ''} ${Z.born === e.id ? 'born' : ''}" data-a="ev" data-id="${e.id}" style="top:${(e.t - 8) * H + 1}px;height:${e.l * H - 3}px" aria-label="${e.n}, ${day(e.d)}, ${hh(e.t)}, ${withWho(e)}. ${t}"><b>${e.n}</b><span>${hh(e.t)} · ${withWho(e)}</span>${chip(e)}</button>`; };
const rows = () => Math.min(16, Math.max(11, ...E.map(e => Math.ceil(e.t + e.l) - 8)));
function week() {
  const p = PA.find(x => x.c.id === Z.pick), m = ob(Z.move);
  return `<header><h2>4 al 8 de enero</h2><button class="ib" aria-label="Semana anterior">${I('left')}</button><button class="mb2">Hoy</button><button class="ib" aria-label="Semana siguiente">${I('right')}</button><button class="mb2 p" data-a="new" style="margin-left:8px">${I('plus')}Agendar entrevista</button></header>
<div class="pk" role="status"><span>${p ? `Toca la hora que quieras para <b>${p.c.first}</b>. ${p.q}.` : m ? `Toca la hora nueva para <b>${m.n}</b>. Todavía no le avisamos a nadie.` : ''}</span><button class="mb2" data-a="write">${I('clock')}Escribir la hora</button><button class="mb2" data-a="stop">Cancelar</button></div>
<div class="hd5"><div></div>${D.map((x, i) => `<div class="${i === TODAY ? 'now' : ''}">${i === TODAY ? 'Hoy, ' + x.toLowerCase() : x}<b>${DN[i]}</b></div>`).join('')}</div>
<div class="gd" tabindex="0" role="region" aria-label="Horario de la semana"><div style="height:${rows() * H}px"><div class="hr">${Array.from({ length: rows() }, (_, k) => `<span style="top:${k * H}px">${8 + k}:00</span>`).join('')}</div>${D.map((x, i) => { const can = m ? i >= TODAY : p?.can.includes(i); return `<div class="dy ${i === TODAY ? 'now' : ''} ${can ? 'can' : ''} ${i < TODAY ? 'past' : ''}" data-d="${i}">${i === TODAY ? `<div class="nl" style="top:${(NOW - 8) * H}px"></div>` : ''}${E.filter(e => e.d === i).map(evt).join('')}</div>`; }).join('')}</div></div>`;
}
function agenda() {
  const d = Z.day, it = [...E.filter(e => e.d === d).map(e => ({ t: e.t, h: `<li><time>${hh(e.t)}</time><button class="cdx" data-a="ev" data-id="${e.id}"><b>${e.n}</b><small>${e.how}, ${withWho(e)}</small><span class="tag W-${st(e)[0]}">${st(e)[0] === 'ask' ? '' : I(st(e)[1])}${st(e)[2]}</span></button></li>` })), ...(d === TODAY ? [{ t: NOW, h: `<li><span class="nw">Ahora, ${hh(NOW)}</span></li>` }] : [])].sort((a, b) => a.t - b.t);
  return `<section class="ag" aria-label="Agenda"><header><h1>Calendario</h1><button class="ib" data-a="new" aria-label="Agendar entrevista">${I('plus')}</button></header><nav class="stp" aria-label="Días">${D.map((x, i) => `<button data-a="day" data-d="${i}" ${i === d ? 'aria-current="date"' : ''} aria-label="${day(i)}">${x.slice(0, 3)}<b>${DN[i]}</b>${E.some(e => e.d === i) ? '<i></i>' : ''}</button>`).join('')}</nav><div class="sc2">${pend().length ? `<h2>Por agendar</h2>${pa()}` : ''}<h2>${d === TODAY ? 'Hoy' : D[d]}, ${DN[d]} de enero</h2>${it.length > (d === TODAY ? 1 : 0) ? `<ul class="dl">${it.map(x => x.h).join('')}</ul>` : '<p class="mu" style="padding:0 4px">No tienes entrevistas este día.</p>'}</div></section>`;
}
const legend = () => `<div class="legend">${[['ok', 'Confirmada'], ['un', 'Falta alguien'], ['no', 'No puede'], ['ask', '¿Cómo fue?']].map(([k, t]) => `<span class="W-${k}"><i></i>${t}</span>`).join('')}</div>`;
function paint() {
  const y = $('.gd')?.scrollTop, a = $('.sc2')?.scrollTop;
  $('#cx').className = Z.pick && !Z.F || Z.move ? 'picking' : '';
  $('#cx').innerHTML = `${rail('Calendario', 5)}<aside class="sd"><h1>Calendario</h1>${month()}<h2>Por agendar<em>${pend().length || ''}</em></h2>${pa()}${legend()}</aside><main class="wk">${week()}</main>${agenda()}`;
  const g = $('.gd'); g.scrollTop = y ?? 32; if (a) $('.sc2').scrollTop = a;
  $('.hd5').style.setProperty('--sbw', g.offsetWidth - g.clientWidth + 'px'); Z.born = null;
}

/* ---------- the form ---------- */
const WAYS = [['Videollamada', 'video', 'link', 'Pega el enlace de Meet, Zoom o Teams'], ['En persona', 'pin', 'pin', 'Calle, número y ciudad'], ['Por teléfono', 'call', 'call', 'Número al que se marca']];
const LEN = [[.5, '30 min'], [.75, '45 min'], [1, '1 hora'], [1.5, '1 h 30'], [2, '2 horas']];
const freeLen = F => F.lx || !LEN.some(([l]) => l === F.l), lasts = l => { const h = Math.floor(l + 1e-6), m = Math.round((l - h) * 60); return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min'; };
const newF = (p, d, t) => ({ p, d: d ?? p.can[0], t: t ?? null, l: .75, g: { LM: 1, MC: 0, DR: 0 }, w: 0, at: ['', 'Carretera a Laredo km 12, Apodaca', p.c.tel], msg: '', err: '', x: false, lx: false, px: false, more: [], move: null });
const moveF = e => ({ ...newF({ c: { id: e.id, ini: e.g[0].i, first: first(e.n), name: e.n, tel: '' }, can: [] }, Math.max(e.d, TODAY), gone(e.d, e.t) ? null : e.t), l: e.l, w: WAYS.findIndex(w => w[0] === e.how), move: e.id });
const any = F => F.x || F.t && F.t % .5;
const invited = F => [F.p.c.first, ...(F.g.LM ? ['Laura'] : []), ...(F.g.MC ? ['Mira'] : []), ...F.more.map(m => first(m.n))];
const list = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} y ${a.at(-1)}` : a[0];
const warn = F => { const c = F.t && clash(F.d, F.t, F.l, F.move); return c ? `${I('alert')}Se encima con ${c.n}, de ${hh(c.t)} a ${hh(c.t + c.l)}. Puedes agendarla igual.` : F.t && F.t + F.l > 19 ? `${I('alert')}Es fuera de horario de oficina. Puedes agendarla igual.` : ''; };
const ends = F => F.t && F.l ? `Termina a las ${hh(F.t + F.l)}` : '';
const when = F => F.t ? `${D[F.d]} ${DN[F.d]}, de ${hh(F.t)} a ${hh(F.t + F.l)}` : '';
const told = F => { if (F.move) return `Le avisamos del cambio a ${names(ob(F.move))} y les pedimos que confirmen otra vez.`; const a = invited(F), many = a.length > 1; return `${list(a)} ${many ? 'reciben' : 'recibe'} la invitación por correo. ${many ? 'Les' : 'Le'} recordamos un día y media hora antes.`; };
const hours = F => Array.from({ length: 18 }, (_, k) => 9 + k / 2).filter(t => t + Math.min(F.l, 1) <= 18).map(t => { const ok = free(F.d, t, F.l, F.move); return `<button type="button" data-a="fh" data-t="${t}" aria-pressed="${F.t === t && !F.x}" ${ok ? '' : 'disabled aria-label="' + hh(t) + ', ocupado"'}>${hh(t)}</button>`; }).join('') + `<button type="button" class="ot" data-a="fx" aria-pressed="${!!any(F)}" aria-expanded="${!!any(F)}">Otra hora</button>`;
const fits = F => { F.err = ''; if (F.t && !any(F) && !free(F.d, F.t, F.l, F.move)) { F.err = `A las ${hh(F.t)} ya no cabe. Elige otra hora.`; F.t = null; } };
const last = F => Math.min(24, Math.max(18, Math.ceil((F.t ?? 0) + F.l), ...E.filter(e => e.d === F.d).map(e => Math.ceil(e.t + e.l))));
const track = F => `<h3>${D[F.d]} ${DN[F.d]}<small>${E.filter(e => e.d === F.d).length ? 'Lo que ya tienes ese día' : 'Ese día no tienes entrevistas'}</small></h3><div class="ty"><div style="height:${(last(F) - 8) * 56}px">${Array.from({ length: last(F) - 7 }, (_, k) => `<time style="top:${k * 56}px">${8 + k}:00</time>`).join('')}${E.filter(e => e.d === F.d && e.id !== F.move).map(e => `<p style="top:${(e.t - 8) * 56 + 1}px;height:${e.l * 56 - 2}px"><b>${e.n}</b></p>`).join('')}${F.t ? `<p class="nw1" style="top:${(F.t - 8) * 56 + 1}px;height:${F.l * 56 - 2}px"><b>${F.p.c.first}</b>${F.l > .5 ? `${hh(F.t)} a ${hh(F.t + F.l)}` : ''}</p>` : ''}</div></div>`;
const formBody = F => `${F.move ? '' : `<fieldset class="fs"><legend>Quién más entra</legend><div class="wh">${[['LM', 'Laura Méndez'], ['MC', 'Mira Cantú'], ['DR', 'Tú']].map(([k, n]) => `<label><input type="checkbox" data-g="${k}" ${F.g[k] ? 'checked' : ''}>${I('check')}${n}</label>`).join('')}${F.more.map((m, i) => `<button type="button" class="pc" data-a="pdel" data-i="${i}" aria-label="Quitar a ${m.n}">${m.n}${I('x')}</button>`).join('')}<button type="button" class="po" data-a="px" aria-expanded="${F.px}">${I('plus')}Otra persona</button></div>${extra(F)}</fieldset>`}
<fieldset class="fs"><legend>Cuándo<small id="wh">${when(F)}</small></legend><div class="dd">${[1, 2, 3, 4].map(d => `<button type="button" data-a="fd" data-d="${d}" aria-pressed="${F.d === d}" aria-label="${day(d)}${F.p.can.includes(d) ? ', Laura puede' : ''}">${d === TODAY ? 'Hoy' : D[d].slice(0, 3)}<b>${DN[d]}</b>${F.p.can.includes(d) ? '<small>Laura puede</small>' : ''}</button>`).join('')}<button type="button" data-a="other">Otro día<b>${I('cal')}</b></button></div>
<div class="hh" role="group" aria-label="Hora de inicio">${hours(F)}</div>${any(F) ? `<label class="fi tm">${I('clock')}<span>Empieza a las</span><input id="tm" type="time" step="60" value="${F.t ? hh(F.t).padStart(5, '0') : ''}"></label>` : ''}<p class="fw" id="cw" role="status">${warn(F)}</p>${F.err ? `<p class="fe" role="alert">${I('alert')}${F.err}</p>` : ''}</fieldset>
<fieldset class="fs"><legend>Cuánto dura</legend><div class="wh">${LEN.map(([l, t]) => `<label><input type="radio" name="l" value="${l}" ${F.l === l && !F.lx ? 'checked' : ''}>${I('check')}${t}</label>`).join('')}<label><input type="radio" name="l" value="x" ${freeLen(F) ? 'checked' : ''}>${I('check')}Otra duración</label></div>${freeLen(F) ? `<div class="fi tm du">${I('clock')}<label><input id="lh" type="number" inputmode="numeric" min="0" max="12" value="${Math.floor(F.l + 1e-6)}"><span>horas</span></label><label><input id="lm" type="number" inputmode="numeric" min="0" max="59" step="5" value="${Math.round(F.l % 1 * 60)}"><span>minutos</span></label><output id="le">${ends(F)}</output></div>` : ''}${F.lerr ? `<p class="fe" role="alert">${I('alert')}${F.lerr}</p>` : ''}</fieldset>
<fieldset class="fs"><legend>Cómo</legend><div class="wh">${WAYS.map(([t, i], k) => `<label><input type="radio" name="w" value="${k}" ${F.w === k ? 'checked' : ''}>${I(i).replace('class="i ', 'style="display:block;stroke-width:2;width:17px;height:17px" class="i ')}${t}</label>`).join('')}</div><label class="fi">${I(WAYS[F.w][2])}<span class="sr">${WAYS[F.w][3]}</span><input id="at" value="${F.at[F.w]}" placeholder="${WAYS[F.w][3]}" autocomplete="off"></label>${F.w === 0 && !F.at[0] ? '<p class="fn">¿Todavía no lo tienes? Agéndala igual: te lo pedimos antes de la entrevista.</p>' : F.w === 1 ? '<p class="fn">Es la dirección de Distribuidora Cerro Alto. Puedes cambiarla.</p>' : ''}</fieldset>
<div class="fs" style="margin:0"><label class="lg2" for="ms">Algo que deban saber<small style="font-weight:500;color:var(--mu)">Opcional</small></label><textarea id="ms" placeholder="Pregunta por Laura en recepción y lleva una identificación">${F.msg}</textarea></div>`;
const form = F => `<div class="gr"></div><div class="sh"><span class="av" aria-hidden="true">${F.p.c.ini}</span><div><h2 id="dt" tabindex="-1">${F.move ? 'Cambiar la entrevista de' : 'Entrevista de'} ${F.p.c.first}</h2><p class="mu" style="font-size:14.5px">${F.move ? ob(F.move).v : `${JOB.title} · ${JOB.client}`}</p></div><button class="ib" data-a="close" aria-label="Cerrar">${I('x')}</button></div><div class="fg"><div class="fl">${formBody(F)}</div><aside class="fd" aria-label="Tu día">${track(F)}</aside></div><div class="sf"><p>${told(F)}</p><button class="btn pri" data-a="book">${F.move ? 'Cambiar y avisarles' : 'Agendar y avisarles'}</button></div>`;
function openForm(F) { Z.F = F; dlg.className = 'fm'; dlg.innerHTML = form(F); if (!dlg.open) dlg.showModal(); $('.ty').scrollTop = 30; $('#dt').focus({ preventScroll: true }); }
function again(focus) { const F = Z.F, y = $('.fl').scrollTop, y2 = $('.fg').scrollTop, x = $('.dd').scrollLeft; $('.fl').innerHTML = formBody(F); $('.fd').innerHTML = track(F); $('.sf p').textContent = `${told(F)}`; $('.fl').scrollTop = y; $('.fg').scrollTop = y2; $('.dd').scrollLeft = x; $('.ty').scrollTop = Math.max(30, ((F.t ?? 9) - 10) * 56); if (focus) $(focus)?.focus({ preventScroll: true }); }

/* ---------- one interview ---------- */
const SAID = { ok: ['ok', 'check', 'Confirmó'], un: ['un', 'clock', 'Sin responder'], no: ['no', 'x', 'No puede'] };
const guests = e => `<ul class="gs">${e.g.map(g => { const [k, i, t] = past(e) ? ['done', 'check', ''] : SAID[g.s]; return `<li><span class="av" aria-hidden="true">${g.i}</span><div><b>${g.n}</b><small>${g.r}</small></div>${t ? `<em class="W-${k}">${I(i)}${t}</em>` : ''}</li>`; }).join('')}${e.me ? '<li><span class="av me" aria-hidden="true">DR</span><div><b>Tú</b><small>Altavista Talento</small></div></li>' : ''}</ul>`;
const no = e => e.g.find(g => g.s === 'no');
function info(e) {
  const w = WAYS.find(x => x[0] === e.how), gone = past(e), n = no(e), un = e.g.filter(g => g.s === 'un');
  const body = `${n && !gone ? `<div class="wy">«${n.q}»<small>${n.n}, hoy a las 9:40</small></div>` : ''}${gone && !e.done ? `<div class="how">${[['yes', 'check', 'Se hizo', 'Decides después, sin prisa'], ['no', 'x', 'No llegó', 'Dices quién y, si quieres, la vuelves a agendar'], ['', 'cal', 'Se cambió de fecha', 'Le ponemos la fecha nueva']].map(([c, i, t, s]) => `<button data-a="out" data-k="${t}"><span class="ck ${c}" ${c ? '' : 'style="--t:var(--p)"'}>${I(i)}</span><span><b>${t}</b><small>${s}</small></span></button>`).join('')}</div><h3 class="lb">Quién entró</h3>` : ''}${guests(e)}<div style="margin-top:8px"><div class="wr2">${I('case')}<span>${e.v}</span></div><div class="wr2">${I(w[1])}<span>${e.how}<small>${e.at || 'Falta el enlace'}</small></span>${gone ? '' : `<button class="mb2" data-a="copy">${e.how === 'Por teléfono' ? 'Llamar' : 'Copiar'}</button>`}</div></div>`;
  const foot = gone ? '' : `<div class="rw">${n ? `<button class="btn bd3" data-a="cancel">Cancelarla</button><button class="btn pri" data-a="re">Buscar otra hora</button>` : `<button class="btn bd3" data-a="cancel">Cancelarla</button><button class="btn ${un.length ? 'out' : 'pri'}" data-a="re">Cambiar hora</button>${un.length ? `<button class="btn pri" data-a="nudge">Recordarle</button>` : ''}`}</div>`;
  return sheet('dt', e.n, `${D[e.d]} ${DN[e.d]} de enero, de ${hh(e.t)} a ${hh(e.t + e.l)}`, body, foot);
}
const open = h => { dlg.className = ''; dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); $('#dt').focus(); }, shut = () => { dlg.classList.add('out'); setTimeout(() => { dlg.classList.remove('out'); dlg.close(); }, 170); };
let tt, undo = null;
const tip = (t, b, ms = 8000) => { $('#tip').innerHTML = `<div class="tip" role="status"><span>${t}</span>${b || ''}</div>`; clearTimeout(tt); if (ms) tt = setTimeout(() => { $('#tip').innerHTML = ''; }, ms); };
const extra = F => F.px ? `<div class="pxs"><label class="fi">${I('user')}<span class="sr">Nombre</span><input id="pn" placeholder="Nombre" autocomplete="off"></label><label class="fi">${I('mail')}<span class="sr">Correo</span><input id="pm" type="email" placeholder="Correo" autocomplete="off"></label><button type="button" class="mb2" data-a="padd">Agregar</button></div>${F.perr ? `<p class="fe" role="alert">${I('alert')}${F.perr}</p>` : ''}` : '';
const names = e => list(e.g.map(g => first(g.n)));
const A = {
  pick(b) { const p = PA.find(x => x.c.id === b.dataset.id); Z.move = null; if (MODE !== 'week' || sm()) { Z.pick = p.c.id; openForm(newF(p)); return; } Z.pick = Z.pick === p.c.id ? null : p.c.id; paint();  },
  new() { const p = pend()[0]; if (p) { Z.pick = p.c.id; openForm(newF(p)); } else tip('En la app, primero eliges al candidato'); },
  stop() { Z.pick = Z.move = null; paint(); },
  slot(b) { const d = +b.dataset.d, t = +b.dataset.t; if (gone(d, t)) return; if (Z.move) { const e = ob(Z.move); Z.move = null; ask(e, d, t); return; } openForm(newF(PA.find(x => x.c.id === Z.pick), d, t)); },
  fd(b) { const F = Z.F; F.d = +b.dataset.d; fits(F); again(`.dd [data-d="${F.d}"]`); },
  px() { Z.F.px = !Z.F.px; Z.F.perr = ''; again(Z.F.px ? '#pn' : '[data-a=px]'); },
  padd() { const F = Z.F, n = $('#pn').value.trim().replace(/[<>"&]/g, ''), m = $('#pm').value.trim(); if (!n || !/^\S+@\S+\.\S+$/.test(m)) { F.perr = n ? 'Revisa el correo: ahí le llega la invitación.' : 'Escribe su nombre.'; const keep = [n, m.replace(/[<>"&]/g, '')]; again(); $('#pn').value = keep[0]; $('#pm').value = keep[1]; $(n ? '#pm' : '#pn').focus(); return; } F.more.push({ n, i: n.split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase(), r: m.replace(/[<>"&]/g, '') }); F.px = false; F.perr = ''; again('[data-a=px]'); },
  pdel(b) { Z.F.more.splice(+b.dataset.i, 1); again('[data-a=px]'); },
  fx() { Z.F.x = true; Z.F.err = ''; again('#tm'); },
  write() { const e = ob(Z.move), p = PA.find(x => x.c.id === Z.pick); Z.move = null; openForm(e ? moveF(e) : newF(p)); },
  fh(b) { Z.F.t = +b.dataset.t; Z.F.x = false; Z.F.err = ''; again(`.hh [data-t="${Z.F.t}"]`); },
  other() { tip('Abre el mes completo para elegir cualquier fecha'); },
  book() {
    const F = Z.F, c = F.p.c;
    if (!F.t || gone(F.d, F.t)) { F.err = F.t ? 'Esa hora ya pasó.' : 'Elige a qué hora empieza.'; again(any(F) ? '#tm' : '.hh button:not(:disabled)'); return; }
    if (F.l < 5 / 60) { F.lerr = 'Escribe cuánto dura.'; again('#lm'); return; }
    if (F.move) { const e = ob(F.move); Z.F = null; Z.day = F.d; shut(); Object.assign(e, { d: F.d, t: F.t, l: F.l, how: WAYS[F.w][0], at: F.at[F.w] || e.at }); e.g.forEach(g => { g.s = 'un'; }); Z.born = e.id; setTimeout(() => { paint(); tip(`${e.n}: ${day(F.d)} a las ${hh(F.t)}. Les pedimos que confirmen otra vez.`); }, 180); return; }
    const id = 'n' + c.id;
    E.push({ id, d: F.d, t: F.t, l: F.l, n: c.name, v: JOB.title, how: WAYS[F.w][0], at: F.at[F.w], me: F.g.DR, g: [who(cand(c.name, c.ini), 'un'), ...(F.g.LM ? [who(LAURA, 'un')] : []), ...(F.g.MC ? [who({ n: 'Mira Cantú', i: 'MC', r: ACA }, 'un')] : []), ...F.more.map(m => who(m, 'un'))] });
    if (!F.g.LM && !F.g.MC && !F.more.length) ob(id).me = 1;
    Z.done.push(c.id); Z.born = id; Z.pick = null; Z.day = F.d; Z.F = null; shut();
    setTimeout(() => { paint(); tip(`${c.first}, ${day(F.d)} a las ${hh(F.t)}. Los correos salen en 1 minuto.`, '<button data-a="undo">Deshacer</button>'); }, 180);
    undo = () => { E.splice(E.findIndex(e => e.id === id), 1); Z.done = Z.done.filter(x => x !== c.id); };
  },
  undo() { undo?.(); undo = null; $('#tip').innerHTML = ''; paint(); },
  day(b) { Z.day = +b.dataset.d; paint(); $('.sc2').scrollTop = 0; $(`.stp [data-d="${Z.day}"]`).focus(); },
  ev(b) { const e = ob(b.dataset.id); Z.sel = e.id; open(info(e)); },
  close() { shut(); Z.F = null; if (MODE !== 'week') Z.pick = null; setTimeout(paint, 180); },
  copy() { tip('Copiado'); },
  nudge() { const e = ob(Z.sel); shut(); tip(`Le recordamos a ${first(e.g.find(g => g.s === 'un').n)} que confirme.`); },
  re() { const e = ob(Z.sel), n = no(e); shut(); if (sm()) { setTimeout(() => openForm(moveF(e)), 190); return; } Z.pick = null; Z.move = e.id; setTimeout(() => { paint(); if (n) tip(`${first(n.n)} puede el jueves o el viernes por la tarde.`); }, 180); },
  cancel() { const e = ob(Z.sel); open(sheet('dt', `¿Cancelar la entrevista de ${first(e.n)}?`, `Le avisamos por correo a ${names(e)}. ${first(e.n)} sigue en el proceso.`, '<label class="lb" for="cm" style="margin-top:0">Un mensaje para ellos</label><textarea id="cm" placeholder="Opcional"></textarea>', '<div class="rw"><button class="btn out" data-a="close">Dejarla igual</button><button class="btn pri" data-a="kill">Cancelar y avisar</button></div>')); },
  kill() { const e = ob(Z.sel), at = E.indexOf(e); E.splice(at, 1); shut(); setTimeout(() => { paint(); tip(`Cancelaste la entrevista de ${first(e.n)}.`, '<button data-a="undo">Deshacer</button>'); }, 180); undo = () => E.splice(at, 0, e); },
  out(b) { const e = ob(Z.sel), k = b.dataset.k; if (k === 'Se cambió de fecha') { shut(); if (sm()) { setTimeout(() => openForm(moveF(e)), 190); return; } Z.move = e.id; setTimeout(paint, 180); return; } e.done = k; shut(); setTimeout(() => { paint(); tip(k === 'Se hizo' ? `Anotado. ${first(e.n)} sigue en su etapa hasta que tú decidas.` : `Anotado: ${first(e.n)} no llegó.`, `<button data-a="undo">Deshacer</button>`); }, 180); undo = () => { delete e.done; }; },
  yes() { const [e, d, t] = Z.ask; Z.ask = null; $('#tip').innerHTML = ''; e.g.forEach(g => { g.s = 'un'; }); paint(); tip(`${e.n}: ${day(d)} a las ${hh(t)}. Les pedimos que confirmen otra vez.`); },
  no() { const [e, , , o] = Z.ask; Object.assign(e, o); Z.ask = null; $('#tip').innerHTML = ''; paint(); },
};
// Moving an interview tells other people, so it asks once, with who gets told.
function ask(e, d, t) { const o = { d: e.d, t: e.t }; if (d === o.d && t === o.t) { paint(); return; } Object.assign(e, { d, t }); Z.ask = [e, d, t, o]; Z.born = e.id; paint(); const c = clash(d, t, e.l, e.id); tip(`¿Mover a ${first(e.n)} al ${day(d)}, ${hh(t)}? ${c ? `Se encima con ${first(c.n)}. ` : ''}Le avisamos a ${names(e)}.`, '<button data-a="no">Dejarla igual</button><button class="btn pri" data-a="yes">Mover y avisar</button>', 0); }
const drag = { moved: false };
document.addEventListener('click', e => { if (drag.moved) { drag.moved = false; e.stopPropagation(); return; } const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a]?.(b); else if (e.target === dlg) A.close(); }, true);
document.addEventListener('change', ({ target: t }) => { const F = Z.F; if (!F) return; if (t.dataset.g) { F.g[t.dataset.g] = +t.checked; again(`[data-g="${t.dataset.g}"]`); } if (t.name === 'l' && t.value === 'x') { F.lx = true; again('#lh'); $('#lh').select(); return; } if (t.name === 'l') { F.l = +t.value; F.lx = false; F.lerr = ''; fits(F); again(`[name=l][value="${t.value}"]`); } if (t.name === 'w') { F.w = +t.value; again(`[name=w][value="${t.value}"]`); } });
document.addEventListener('input', ({ target: t }) => { const F = Z.F; if (F && (t.id === 'lh' || t.id === 'lm')) { F.l = Math.min(12, Math.max(0, +$('#lh').value || 0) + Math.min(59, Math.max(0, +$('#lm').value || 0)) / 60); F.lerr = ''; $('#wh').textContent = when(F); $('#cw').innerHTML = warn(F); $('#le').textContent = ends(F); $('.fd').innerHTML = track(F); $('.ty').scrollTop = Math.max(30, ((F.t ?? 9) - 10) * 56); return; } if (F && t.id === 'tm') { const [h, m] = t.value.split(':').map(Number); F.t = t.value ? h + m / 60 : null; F.x = true; $('#wh').textContent = when(F); $('#cw').innerHTML = warn(F); $('.fd').innerHTML = track(F); $('.ty').scrollTop = Math.max(30, ((F.t ?? 9) - 10) * 56); $('.fe')?.remove(); return; } if (F && t.id === 'at') F.at[F.w] = t.value.replace(/["<>]/g, ''); if (F && t.id === 'ms') F.msg = t.value.replace(/[<>]/g, ''); });
dlg.addEventListener('cancel', e => { e.preventDefault(); A.close(); });
document.addEventListener('keydown', ({ key: pressed }) => { if (pressed === 'Escape' && !dlg.open && (Z.pick || Z.move)) A.stop(); });
document.addEventListener('pointerdown', ev => {
  const b = ev.target.closest('.evt'); if (!b || sm() || Z.pick || Z.move || Z.ask || ev.button) return;
  const e = ob(b.dataset.id); if (past(e)) return;
  const r = b.getBoundingClientRect(), x0 = ev.clientX, y0 = ev.clientY; let go = false, to = null;
  const mv = m => { if (!go && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; go = true; b.classList.add('mv'); b.style.transform = `translate(${m.clientX - x0}px,${m.clientY - y0}px)`; const c = $$('.dy').find(k => { const q = k.getBoundingClientRect(); return m.clientX >= q.left && m.clientX < q.right; }); if (!c) return; const t = Math.round(((r.top + m.clientY - y0 - c.getBoundingClientRect().top) / H + 8) * 4) / 4; to = [+c.dataset.d, Math.max(8, Math.min(18 - e.l, t))]; b.querySelector('span').textContent = `${D[to[0]]}, ${hh(to[1])}`; };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!go) return; drag.moved = true; setTimeout(() => { drag.moved = false; }, 50); if (to && !gone(...to)) ask(e, ...to); else { paint(); tip('Esa hora ya pasó'); } };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
// While picking, a block follows the pointer in steps of 15 minutes: any time, not a list of boxes.
const spot = ev => { const c = ev.target.closest?.('.dy.can'); if (!c || ev.target.closest('[data-a]') && !ev.target.closest('.gh1')) return null; const l = Z.move ? ob(Z.move).l : .75, t = Math.max(8, Math.min(19 - l, Math.floor(((ev.clientY - c.getBoundingClientRect().top) / H + 8) * 4) / 4)); return { c, d: +c.dataset.d, t, l }; };
document.addEventListener('pointermove', ev => { if (!Z.pick && !Z.move || Z.F || sm()) return; const s = spot(ev), g = $('.gh1'); if (!s) { g?.remove(); return; } const el = g && g.parentNode === s.c ? g : (g?.remove(), s.c.insertAdjacentHTML('beforeend', '<button class="gh1" data-a="slot"></button>'), $('.gh1', s.c)); const past1 = gone(s.d, s.t), c = clash(s.d, s.t, s.l, Z.move); el.className = `gh1 ${past1 ? 'bad' : c ? 'wrn' : ''}`; Object.assign(el.dataset, { d: s.d, t: s.t }); el.style.cssText = `top:${(s.t - 8) * H + 1}px;height:${s.l * H - 3}px`; el.innerHTML = `<b>${hh(s.t)} a ${hh(s.t + s.l)}</b>${past1 ? 'Ya pasó' : c ? `Se encima con ${first(c.n)}` : ''}`; });
let wasSmall = sm(); addEventListener('resize', () => { if (wasSmall !== sm()) { wasSmall = sm(); paint(); } });
if (MODE === 'week' && !sm()) Z.pick = 'a';
paint();
if (MODE === 'form') { Z.pick = 'a'; openForm(newF(PA[1], 3, 10.5)); }
