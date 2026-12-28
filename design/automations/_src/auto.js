// What automations add to the map: the bolt on the line between two columns, and a notice when somebody arrives.
P.zap ??= '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>';
/** When somebody passes: only what the column can know by itself. Never a score, never a «no». */
const WHEN = {
  q: { t: 'Contesta lo que buscas', s: 'Sus respuestas son las que marcaste como deseadas', say: 'Contesta lo que buscas', ok: c => c.k === 'new' && T.q.length },
  ck: { t: 'Palomeas todo lo obligatorio', s: 'En cuanto marcas el último criterio de tu checklist', say: 'Checklist completa', ok: c => c.ck },
  ps: { t: 'Termina la prueba', s: 'Al terminarla, sin importar el resultado: ese lo lees tú', say: 'Termina la prueba', ok: c => c.ps },
  cli: { t: 'Tu cliente dice que sí', s: 'Diez minutos después, por si cambia de opinión', say: 'Dice que sí', ok: c => c.why === 'cli' },
  ent: { t: 'La entrevista se hizo', s: 'Cuando contestas en tu bandeja que sí ocurrió', say: 'Ya se entrevistó', ok: c => c.why === 'ent' },
};
const options = c => Object.entries(WHEN).filter(([, w]) => w.ok(c));
const rule = c => { const g = c.why === 'cli' && c.go === undefined ? (T.cl.auto ? { w: 'cli', m: 'solo' } : null) : c.go; return g && WHEN[g.w].ok(c) ? g : null; };
const goSay = (c, to) => { const g = rule(c), w = { q: 'Si contesta lo que buscas', ck: 'Al palomear todo lo obligatorio', ps: 'Al terminar la prueba', cli: 'Renata', ent: 'Al contestar que sí se hizo' }[g.w]; return g.m === 'solo' ? (g.w === 'cli' ? `Renata avanza sola a «${to.n}». Lo puedes deshacer` : `${w}, avanza sola a «${to.n}»`) : `${g.w === 'cli' ? 'En tu bandeja' : `${w}, en tu bandeja`} te propone pasarla a «${to.n}»`; };
/** Taking away what a rule waits for takes the rule away too, and says it. */
const tidyGo = () => { for (const [i, c] of T.cols.entries()) if (c.go && (!WHEN[c.go.w].ok(c) || T.cols[i + 1]?.k === 'pl')) { delete c.go; tip(`«${c.n}» ya no avanza solo: le falta lo que esperaba`); } };
const addGo = c => { put = null; const to = T.cols[at(c.id) + 1]; if (to.k === 'pl') { draw(); return tip('Contratar siempre lo confirmas tú: ninguna regla llega hasta aquí'); } const can = options(c); if (!can.length) { draw(); return tip(`En «${c.n}» todavía no hay qué esperar. Agrégale una checklist o una prueba`); } if (!rule(c)) c.go = { w: can[0][0], m: 'prop' }; pick('go', c.id); };
const bolt = (a, b, x, y, hot) => { const g = rule(a), solo = g.m === 'solo', t = `${WHEN[g.w].t}: ${solo ? 'pasa solo' : 'te lo propone'}`; node('z' + b.id, x, y, `gp au ${solo ? '' : 'pr1'} ${hot ? 'lit' : ''}`, I('zap'), { 'data-a': 'pick', 'data-v': `go,${a.id}`, 'aria-label': `De ${a.n} a ${b.n}. ${t}`, title: t }); const l = node('w' + b.id, x, y - (G.small ? 32 : 36), `gl ${solo ? '' : 'pr1'}`, WHEN[g.w].say, { tag: 'span', 'aria-hidden': 'true' }); l.style.width = Math.max(64, G.pitch - G.t + 4) + 'px'; };
const goRow = c => { const g = c && rule(c); return `<button class="gr" data-a="golink">${I('zap')}<span><b>${g ? g.m === 'solo' ? 'Avanza solo' : 'Te propone avanzar' : 'No avanza solo'}</b><small>${g ? 'Se puede deshacer' : 'Te avisa, y tú lo mueves'}</small></span>${I('right')}</button>`; };
const goChip = c => { const g = rule(c); return g ? `<button class="sa row au ${g.m === 'solo' ? '' : 'pr1'}" data-a="pick" data-v="go,${c.id}"><i>${I('zap')}</i><span>${WHEN[g.w].t}: ${g.m === 'solo' ? 'pasa solo' : 'te lo propone'}</span></button>` : c.k === 'in' ? `<span class="sa row au me1"><i>${I('user')}</i><span>Contratar lo confirmas tú</span></span>` : ''; };
const RULES = {
  go: c => { const g = rule(c) ?? { w: options(c)[0]?.[0], m: 'solo' }, to = T.cols[at(c.id) + 1], missing = [!c.ck && !['new', 'pl'].includes(c.k) && 'la checklist', !c.ps && 'una prueba'].filter(Boolean); return { ic: 'zap', t: 'Avanza solo', s: `De «${c.n}» a «${to.n}»`, h: `
<h3>Cuando</h3><div class="ws" role="radiogroup" aria-label="Cuándo avanza">${options(c).map(([k, w]) => `<button role="radio" aria-checked="${g.w === k}" data-a="gow" data-v="${k}"><i></i><span><b>${w.t}</b><small>${w.s}</small></span></button>`).join('')}</div>
${missing.length ? `<p class="mu pp0">Con ${missing.join(' o ')} en esta columna tendrías más opciones.</p>` : ''}
<h3>Entonces</h3><div class="ws two" role="radiogroup" aria-label="Qué hace">${[['solo', 'zap', 'Pasa solo', 'Lo ves en su historial y lo puedes deshacer'], ['prop', 'inbox', 'Te lo propone', 'Aparece en tu bandeja y tú decides']].map(([k, ic, t, s]) => `<button role="radio" aria-checked="${g.m === k}" data-a="gom" data-v="${k}">${I(ic)}<span><b>${t}</b><small>${s}</small></span></button>`).join('')}</div>
<div class="nv">${I('shield')}<p>Quien no cumple se queda en «${c.n}». PeopleFlow nunca descarta ni contrata a nadie.</p></div>`, f: '<button class="t-b g dn0" data-a="goff">Quitar</button>' }; },
  av: c => ({ ic: 'bell', t: 'Avisar', s: `Cuando alguien llega a «${c.n}»`, h: `<h3>A quién</h3><div class="wy">${['La responsable', 'Todo el equipo', 'Rafa Reclutador'].map(n => `<button aria-pressed="${c.av.who === n}" data-a="avw" data-v="${n}">${n}</button>`).join('')}</div><label class="lb0">Qué le toca hacer<textarea data-t="avs" rows="3" maxlength="120">${c.av.say}</textarea></label><p class="mu pp0">Le llega a sus notificaciones y a su bandeja. Si llegan varios juntos, es un solo aviso.</p>`, f: '<button class="t-b g dn0" data-a="avoff">Quitar de esta columna</button>' }),
};
const ACTS = {
  gow: b => { const c = col(sel.id); c.go = { m: rule(c)?.m ?? 'solo', w: b.dataset.v }; redraw(); $(`[data-a="gow"][data-v="${b.dataset.v}"]`)?.focus(); },
  gom: b => { const c = col(sel.id); c.go = { w: rule(c)?.w ?? options(c)[0][0], m: b.dataset.v }; redraw(); $(`[data-a="gom"][data-v="${b.dataset.v}"]`)?.focus(); },
  goff: () => { const c = col(sel.id); if (c.why === 'cli') c.go = null; else delete c.go; sel = null; panel(); draw(); tip(`«${c.n}» ya no avanza solo`); },
  golink: () => { const c = col(sel.id); if (!rule(c)) c.go = { w: 'cli', m: 'prop' }; pick('go', c.id); },
  avw: b => { col(sel.id).av.who = b.dataset.v; redraw(); }, avoff: () => { delete col(sel.id).av; sel = null; panel(); draw(); },
};
const givenAv = { who: 'La responsable', say: 'Dale seguimiento' };
document.addEventListener('input', e => { if (e.target.dataset?.t === 'avs') { col(sel.id).av.say = e.target.value; bar(); } });
