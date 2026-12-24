/* ---------- helpers: escaping, icons, plurals, counts, dates, cuts ---------- */
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ic=id=>`<svg class="i" aria-hidden="true"><use href="#${id}"/></svg>`;
let uid=0;const nid=p=>`${p}-${++uid}`;
const plural=(n,one,many)=>`${n>999?'999+':n.toLocaleString('es-MX')} ${n===1?one:many}`;
const pubText=d=>d===0?'Publicada hoy':d===1?'Publicada ayer':d<7?`Publicada hace ${d} días`:d<14?'Publicada hace 1 semana':`Publicada hace ${Math.floor(d/7)} semanas`;
/* visible text cut at n characters; the full text stays for screen readers */
function cut(s,n){if(s.length<=n)return esc(s);return `<span aria-hidden="true">${esc(s.slice(0,n-1).trimEnd())}…</span><span class="sr">${esc(s)}</span>`}

/* ---------- fit: computed with every requirement, never a % ---------- */
const ORDER={no:0,ok:1,unk:2};
const sortReqs=r=>r.map((x,i)=>[x,i]).sort((a,b)=>ORDER[a[0][0]]-ORDER[b[0][0]]||a[1]-b[1]).map(x=>x[0]);
const unkField=l=>/^Inglés/.test(l)?'nivel de inglés':l.toLowerCase();
/* a «?» counts per missing profile field, not per requirement */
const fieldOf=l=>/año/.test(l)?'experiencia':/^(Inglés|Francés|Alemán)/.test(l)?'idiomas':/^(Licenciatura|Técnico|Bachillerato|Maestría)/.test(l)?'estudios':/(Jal\.|Guadalajara|Zapopan|Tlaquepaque|Remoto|León)/.test(l)?'ubicación':'habilidades';
function fitOf(reqs){
  const no=reqs.filter(r=>r[0]==='no'),ok=reqs.filter(r=>r[0]==='ok'),unk=reqs.filter(r=>r[0]==='unk'),n=reqs.length;
  if(!n)return {lvl:-1,sr:'La empresa no publicó requisitos.'};
  const miss=no.length?` ${no.length===1?'Te falta':'Te faltan'}: ${no.map(r=>r[1]).join(', ')}.`:'';
  const fields=[...new Set(unk.map(r=>fieldOf(r[1])))];
  if(unk.length)return {lvl:0,unk,fields,sr:`Encaje sin calcular: ${fields.length===1?`falta tu ${unkField(unk[0][1])}`:`faltan ${fields.length} datos de tu perfil`}. Cumples ${ok.length} de ${n}.${miss}`};
  const lvl=!no.length?3:no.length===1?2:1,w=['','bajo','medio','alto'][lvl];
  return {lvl,sr:lvl===3?`Encaje alto: cumples ${n===1?'el único requisito':`los ${n} requisitos`}.`:`Encaje ${w}: cumples ${ok.length} de ${n} requisitos.${miss}`};
}
const SRK={ok:'Cumples',no:'No cumples',unk:'Sin dato en tu perfil'};
function chip([k,label,note]){
  const g=k==='ok'?ic('i-check'):k==='no'?ic('i-x'):'<span class="q" aria-hidden="true">?</span>';
  const full=note?`${label} · ${note}`:label;
  /* 28 visible characters; a note («tienes 2») is never cut, the label is */
  const vis=note?`<span class="rl">${full.length<=28?esc(label):cut(label,Math.max(12,28-note.length-3))}</span><span class="muted rn">&nbsp;· ${esc(note)}</span>`:`<span class="rl">${cut(label,28)}</span>`;
  return `<li class="req ${k}">${g}<span class="sr">${SRK[k]}: </span><span class="rt">${vis}</span></li>`}
function fitMark(f){
  if(f.lvl===-1)return '';
  if(f.lvl===0)return `<a class="fit fit-unk" href="#perfil">${f.fields.length===1?`Agrega tu ${/^Inglés/.test(f.unk[0][1])?'inglés':fieldOf(f.unk[0][1])}`:`Completa ${f.fields.length} datos`} para ver tu encaje</a>`;
  const c=['','f1','f2','f3'][f.lvl],w=['','Encaje bajo','Encaje medio','Encaje alto'][f.lvl];
  return `<span class="fit ${c}" aria-hidden="true"><span class="bars"><i></i><i></i><i></i></span>${w}</span>`}

/* ---------- «Para ti» row ---------- */
function vacRow(v,o={}){
  const id=nid('v'),sid=nid('s'),f=fitOf(v.reqs),saved=!!o.saved;
  const segs=(v.place?`<span class="place">${esc(v.place)}</span>`:'')+[v.mode,v.pay].filter(Boolean).map(x=>`<span class="seg">${esc(x)}</span>`).join('');
  const reqs=sortReqs(v.reqs);
  const saveLbl=saved?`Quitar de guardadas: ${v.t}`:`Guardar ${v.t}`;
  const dis=o.offline?' aria-disabled="true"':'';
  return `<li><article class="vrow${o.closed?' closed':''}" aria-labelledby="${id}" aria-describedby="${sid}">
    <span class="logo" aria-hidden="true">${v.ini}</span>
    <div class="vtitle"><a id="${id}" href="#vacante">${esc(v.t)}</a><p class="vco ell">${esc(v.co)}</p>${segs?`<p class="vmeta">${segs}</p>`:''}</div>
    <p class="vfit">${o.closed?`<span class="vgone">${ic('i-closed')}Ya no recibe postulaciones</span>`:fitMark(f)}</p>
    <div class="vside"><button class="save${o.st?' '+o.st:''}" type="button" aria-pressed="${saved}" aria-label="${esc(saveLbl)}"${dis}${o.offline?' title="Necesitas conexión para guardar"':''} data-save>${ic('i-bookmark')}</button></div>
    <p class="sr" id="${sid}">${esc(f.sr)}</p>
    ${reqs.length?`<ul class="reqs" data-chips${o.open?' data-open="1"':''} aria-label="Requisitos frente a tu perfil">${reqs.map(chip).join('')}<li class="more-li" hidden><button class="more-chip" type="button" aria-expanded="false" data-chipmore>+ más</button></li></ul>`
      :`<p class="noreq">La empresa no publicó requisitos</p>`}
    <p class="vfoot"><span>${pubText(v.pub)} · ${APPS[v.apps]}</span></p>
  </article></li>`}

/* ---------- events: what happened (fixed copy) · vacancy · company + time ---------- */
const EVT={
  resp:{ic:'i-reply',v:1,what:e=>e.days===0?'Te respondieron el mismo día':`Te respondieron en ${plural(e.days,'día','días')}`,a:'Ver postulación'},
  proc:{ic:'i-move',what:()=>'Pasaste a «En proceso»',a:'Ver postulación'},
  msg:{ic:'i-mail',v:1,what:()=>'Mensaje nuevo',a:'Leer mensaje',btn:1},
  closedMsg:{ic:'i-mail',v:1,what:()=>'Cerraron tu postulación',a:'Leer mensaje',btn:1},
  closedNo:{ic:'i-closed',what:()=>'Cerraron tu postulación · sin mensaje',a:'Ver parecidas',pre:'a'},
  eval:{ic:'i-clip',v:1,what:()=>'Evaluación pendiente',a:'Responder'},
  evalExpired:{ic:'i-clock',what:()=>'Venció el plazo de la evaluación',a:'Ver postulación'},
  savedClosed:{ic:'i-bookmark',what:()=>'Cerró una vacante que guardaste',a:'Ver parecidas',pre:'a'}};
function evRow(e,o={}){
  const d=EVT[e.type],isEval=e.type==='eval',unread=e.unread&&!o.read;
  const warn=e.today?`<span class="ev-warn">${ic('i-clock')}vence hoy</span>`:'';
  const second=isEval?`<span class="ev-vac cl cl1 cl1p2">${esc(e.ev)}</span>`:`<span class="ev-vac cl cl1 cl1p2">${esc(e.vac)}</span>`;
  const sub=isEval?`<span class="ev-sub"><span class="ev-co">${esc(e.vac)} · ${esc(e.co)}</span><span class="ev-time">${e.dur}${e.today?'':` · vence ${e.due}`}</span></span>`
    :`<span class="ev-sub"><span class="ev-co">${esc(e.co)}</span><span class="ev-time">${esc(e.when)}</span></span>`;
  const lbl=`${d.a} ${d.pre||'de'} ${e.vac}`;
  const cls=o.solid?'btn btn-primary':'link';
  const act=d.btn&&!o.solid?`<button class="link${o.st?' '+o.st:''}" type="button" style="border:0;background:none" aria-label="${esc(lbl)}">${d.a}</button>`
    :`<a class="${cls}${o.st?' '+o.st:''}" href="#" aria-label="${esc(lbl)}">${d.a}${o.solid?ic('i-arrow'):''}</a>`;
  return `<li class="ev3${unread?' unread':''}"${o.extra?' data-extra hidden':''}><span class="ic${d.v?' v':''}" aria-hidden="true">${ic(d.ic)}</span>
    <p class="ev-txt"><span class="ev-what">${unread?'<span class="sr">Sin leer: </span>':''}${d.what(e)}${warn}</span>${second}${sub}
    ${e.quote?`<span class="ev-quote cl cl1 cl1p2">«${esc(e.quote)}»</span>`:''}${e.changes>1?`<span class="ev-note">Último de ${e.changes} cambios desde el lunes</span>`:''}</p>
    <span class="act">${act}</span></li>`}
/* day groups; rows after `limit` start hidden behind «Ver N más» (expands up to 20; then a link) */
function dayList(groups,{limit=4,total}={}){
  let n=0,hidden=0;const all=groups.reduce((s,g)=>s+g[1].length,0);total=total||all;
  const html=groups.map(([day,keys])=>{let shown=0;const rows=keys.map(k=>{n++;const ex=n>limit;if(ex)hidden++;else shown++;return evRow(typeof k==='string'?E[k]:k,{extra:ex,read:true})}).join('');
    return `<li${shown?'':' data-extra hidden'}><p class="day">${day}</p><ul aria-label="${day}">${rows}</ul></li>`}).join('');
  const more=total-limit;
  return `<ol class="flist">${html}</ol>${hidden?`<button class="btn btn-ghost more-ev less" type="button" aria-expanded="false" data-evmore data-n="${Math.min(more,20)}">Ver ${Math.min(more,20)} más${ic('i-down')}</button>`:''}${total>24?`<a class="link allink" href="#postulaciones" data-all hidden>Ver los ${total} en Postulaciones${ic('i-arrow')}</a>`:''}`}

/* ---------- the «Novedades» card ---------- */
function grp(title,count,body,o={}){return `<div class="grp${o.cls?' '+o.cls:''}"${o.busy?' aria-busy="true"':''}><div class="grp-h"><h4>${title}</h4>${count?`<span class="cap">${count}</span>`:''}</div>${body}</div>`}
function news(o){
  const todo=o.todo===undefined?'':o.todo;
  return `<section class="card news" aria-labelledby="${nid('nw')}">
    ${o.offline?`<p class="offline" role="status">${ic('i-offline')}<span>Sin conexión. Ves lo que cargamos a las 9:40.</span></p>`:''}
    <div class="head"><div><h3 id="nw-${uid}">${o.title||'Novedades desde el lunes'}</h3><p class="cap">${o.cap||'Desde tu última visita, el lunes 14'}</p></div>
      <div class="head-act"><a class="btn btn-ghost" href="#postulaciones">Postulaciones${ic('i-arrow')}</a></div></div>
    ${todo}${o.paso||''}${o.para||''}</section>`}
function paraHead(capHtml,verN){
  const b=nid('how');
  return `<div class="head"><div><h4>Para ti esta semana</h4><p class="cap">${capHtml}</p></div>
    <div class="head-act"><button class="btn btn-ghost" type="button" aria-expanded="false" aria-controls="${b}" data-pop>${ic('i-help')}Cómo se calcula</button>${verN?`<a class="btn btn-ghost" href="#vacantes">${verN}${ic('i-arrow')}</a>`:''}</div></div>${howPop(b)}`}
function howBody(){return `<p>Comparamos tu perfil con lo que publicó la empresa: idiomas, años de experiencia, estudios, habilidades y ubicación.</p>
    <dl>${[[3,'Alto','Cumples todo lo publicado'],[2,'Medio','Te falta un requisito'],[1,'Bajo','Te faltan dos o más']].map(([l,w,d])=>`<dt class="fit f${l}" style="height:auto;padding:0"><span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>${w}</dt><dd>${d}</dd>`).join('')}</dl>
    <p>Los requisitos orientan: el sistema no descarta tu postulación por no cumplirlos, y la empresa no ve tu encaje.</p>`}
function howPop(id,open){return `<div class="pop${open?' static':''}" id="${id}" role="dialog" aria-label="Cómo se calcula el encaje" tabindex="-1"${open?'':' hidden'}><h4>Cómo se calcula el encaje</h4>${howBody()}</div>`}
function paraGrp(vacs,o={}){return `<div class="grp" style="position:relative">${paraHead(o.cap||'<b>7 vacantes nuevas</b> que encajan con tu perfil desde el lunes',o.ver===undefined?'Ver las 7':o.ver)}${o.pre||''}<ol class="vlist" aria-label="Ordenadas por encaje">${vacs.map(v=>Array.isArray(v)?vacRow(v[0],v[1]):vacRow(v)).join('')}</ol></div>`}
