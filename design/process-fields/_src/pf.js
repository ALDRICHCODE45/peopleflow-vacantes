const P={user:'<path d="M2 21a8 8 0 0 1 13.3-6"/><circle cx="10" cy="8" r="5"/><path d="M19 16v6M22 19h-6"/>',scan:'<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',thumb:'<path d="M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 2 2.6l-2.4 8A2 2 0 0 1 17.500 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.800a2 2 0 0 0 1.800-1.100L12 2a3.100 3.100 0 0 1 3 3.900Z"/>',hand:'<path d="m11 17 2 2a1 1 0 1 0 3-3M14 14l2.500 2.500a1 1 0 1 0 3-3l-3.900-3.900a3 3 0 0 0-4.200 0l-.9.9a1 1 0 1 1-3-3l2.800-2.800a5.800 5.800 0 0 1 7-.9l.5.3a2 2 0 0 0 1.400.2L21 4M21 3l1 11h-2M3 3 2 14l6.500 6.500a1 1 0 1 0 3-3M3 4h8"/>',cup:'<path d="M6 9H4.500a2.500 2.500 0 0 1 0-5H6M18 9h1.500a2.500 2.500 0 0 0 0-5H18M4 22h16M10 14.700V17c0 .6-.5 1-1 1.200C7.900 18.800 7 20.200 7 22M14 14.700V17c0 .6.5 1 1 1.200 1.100.6 2 2 2 3.800M18 2H6v7a6 6 0 0 0 12 0Z"/>',
lock:'<circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>',unlock:'<circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 9.330-2.500"/>',text:'<path d="M17 6.100H3M21 12.100H3M15.100 18H3"/>',num:'<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',money:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',date:'<path d="M8 2v4M16 2v4M3 10h18"/><rect x="3" y="4" width="18" height="18" rx="2"/>',yes:'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',list:'<path d="M3 17l2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/>',link:'<path d="M10 13a5 5 0 0 0 7.500.5l3-3a5 5 0 0 0-7-7l-1.700 1.700M14 11a5 5 0 0 0-7.500-.5l-3 3a5 5 0 0 0 7 7l1.700-1.700"/>',file:'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4"/>',
plus:'<path d="M5 12h14M12 5v14"/>',x:'<path d="M18 6 6 18M6 6l12 12"/>',back:'<path d="m12 19-7-7 7-7M19 12H5"/>',chev:'<path d="m9 18 6-6-6-6"/>',check:'<path d="M20 6 9 17l-5-5"/>',cam:'<path d="M14.500 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',pen:'<path d="M12 20h9M16.400 3.600a2.100 2.100 0 1 1 3 3L7.400 18.600a2 2 0 0 1-.9.5l-2.900.8a.5.5 0 0 1-.6-.6l.8-2.900a2 2 0 0 1 .5-.9z"/>',eye:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'};
const I=(n,c='')=>`<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`,$=q=>document.querySelector(q),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const TYPES=[['text','Texto'],['num','Número'],['money','Dinero'],['date','Fecha'],['yes','Sí o no'],['list','Opciones'],['file','Archivo'],['link','Enlace']],FMT=['PDF','Word','Imagen'];
const typeName=f=>f.type==='file'?f.fmt.join(', ').replace(/, ([^,]*)$/,' o $1'):f.type==='money'?`Dinero, ${f.cur}`:f.type==='list'?`${f.opts.length} opciones`:TYPES.find(t=>t[0]===f.type)[1];
const COLS=[['new','Nuevos','user'],['scr','Screening','scan'],['cli','Visto bueno del cliente','thumb'],['ofe','Oferta','hand'],['pla','Placement','cup']];
const KNOWN={int:['La entrevista ya se hizo','date'],chk:['Lo obligatorio de la checklist','list'],cliok:['Tu cliente dijo que sí','thumb']};
const S={fields:{sue:{name:'Sueldo final acordado',type:'money',cur:'MXN'},fec:{name:'Fecha de ingreso',type:'date'},vi:{name:'Notas del reclutador',type:'text'},ine:{name:'INE del candidato',type:'file',fmt:['PDF','Imagen']},car:{name:'Carta oferta firmada',type:'file',fmt:['PDF']}},
 asks:{new:{in:[],out:[]},scr:{in:[],out:['int','vi']},cli:{in:[],out:['cliok']},ofe:{in:['ine','sue','fec'],out:['car']},pla:{in:[],out:[]}},col:'ofe',view:null,side:'out',last:null,draft:null,vals:{},why:null};
const SUG=[['Sueldo final acordado','money'],['Fecha de ingreso','date'],['Notas del reclutador','text'],['INE del candidato','file'],['Comprobante de estudios','file'],['Disponibilidad para viajar','yes']];
const named=k=>S.fields[k]?[S.fields[k].name,S.fields[k].type,typeName(S.fields[k])]:[KNOWN[k][0],KNOWN[k][1],'PeopleFlow lo sabe solo'];
const blank=(type='money',name='')=>({name,type,cur:'MXN',fmt:['PDF','Imagen'],opts:['Inmediata','En 15 días','En un mes'],share:false});

/* How a field is filled, the same everywhere. */
function control(f,k,live){const v=S.vals[k]??'',on=live?`data-v="${k}"`:'tabindex="-1"';
 if(f.type==='money')return`<div class="mny"><i>$</i><input class="inp num" inputmode="decimal" aria-label="${esc(f.name)}" placeholder="28,000" value="${esc(v)}" ${on}><em>${f.cur}</em></div>`;
 if(f.type==='date')return`<input class="inp" type="date" aria-label="${esc(f.name)}" value="${esc(v)}" ${on}>`;
 if(f.type==='num')return`<input class="inp num" inputmode="numeric" aria-label="${esc(f.name)}" placeholder="0" value="${esc(v)}" ${on}>`;
 if(f.type==='link')return`<input class="inp" type="url" inputmode="url" aria-label="${esc(f.name)}" placeholder="https://" value="${esc(v)}" ${on}>`;
 if(f.type==='text')return`<textarea class="inp" rows="3" aria-label="${esc(f.name)}" placeholder="Escríbelo con tus palabras" ${on}>${esc(v)}</textarea>`;
 if(f.type==='yes'||f.type==='list')return`<div class="chips">${(f.type==='yes'?['Sí','No']:f.opts.filter(Boolean)).map(o=>`<button class="chip" aria-pressed="${v===o}" ${live?`data-pick="${k}" data-o="${esc(o)}"`:'tabindex="-1"'}>${esc(o)}</button>`).join('')}</div>`;
 const cam=MODE.phone&&f.fmt.includes('Imagen');return v?`<div class="up has">${I('file')}<span>${esc(v)}<small>1.2 MB</small></span><button class="ib" aria-label="Quitar" data-del="${k}">${I('x','m')}</button></div>`:`<button class="up" ${live?`data-up="${k}"`:'tabindex="-1"'}>${I(cam?'cam':'file')}<span>${cam?'Tomar foto o elegir archivo':'Elige o arrastra el archivo'}<small>${typeName(f)}, hasta 10 MB</small></span></button>`}

/* The path and its panel */
function map(){const a=c=>S.asks[c].in.length+S.asks[c].out.length;
 return`<div class="stage"><section class="map" aria-label="El proceso"><header><h1>Mandos medios</h1><p>Toca una columna para decir qué pide.</p></header><div class="path">${COLS.map(([k,n,ic])=>`<div class="st"><button aria-pressed="${S.col===k}" aria-label="${n}" data-col="${k}">${I(ic)}</button><b>${n}</b><div class="asks">${S.asks[k].in.length?`<span>${I('lock')}${S.asks[k].in.length} para entrar</span>`:''}${S.asks[k].out.length?`<span>${I('lock')}${S.asks[k].out.length} para salir</span>`:''}</div></div>`).join('')}</div></section><aside class="pnl" aria-label="Lo que estás cambiando">${S.view==='new'?make():S.view==='pick'?pick():column()}</aside></div>`}
const colName=()=>COLS.find(c=>c[0]===S.col);
function rows(side){const list=S.asks[S.col][side];return list.length?`<div class="box">${list.map(k=>{const[n,ic,d]=named(k);return`<div class="row ${S.last===side+k?'new':''}">${I(ic)}<div><b>${esc(n)}</b><small>${esc(d)}</small></div><button class="ib" aria-label="Dejar de pedir ${esc(n)}" data-drop="${side}:${k}">${I('x','m')}</button></div>`}).join('')}</div>`:''}
function column(){const[k,n,ic]=colName(),first=k==='new',last=k==='pla',add=s=>`<button class="b add" data-add="${s}">${I('plus','m')}Pedir ${S.asks[k][s].length?'otra cosa':'algo'}</button>`;
 return`<header><span class="ic">${I(ic)}</span><div><h2>${n}</h2><p>${first?'Siempre va primero':last?'Quien llega aquí cubre una plaza':'Se renombra y se mueve'}</p></div><button class="ib" aria-label="Cerrar">${I('x')}</button></header><div class="bdy">
 ${first?`<section class="grp"><h3>Para entrar</h3><p class="emp">Aquí llega quien se postula. Lo que quieras saber desde el principio va en las preguntas.</p></section>`:`<section class="grp"><h3>Para entrar</h3>${rows('in')}${add('in')}</section>`}
 ${last?'':`<section class="grp"><h3>Para salir</h3>${rows('out')}${add('out')}</section>`}
 <p class="hint">Sin esto nadie pasa. Quien lleva la vacante se lo puede saltar escribiendo por qué, y queda en el historial.</p></div>`}
const side=()=>S.side==='in'?`Para entrar a «${colName()[1]}»`:`Para salir de «${colName()[1]}»`;
function pick(){const used=[...S.asks[S.col].in,...S.asks[S.col].out],mine=Object.keys(S.fields).filter(k=>!used.includes(k)),sug=SUG.filter(([n])=>!Object.values(S.fields).some(f=>f.name===n)),known=Object.keys(KNOWN).filter(k=>!used.includes(k)&&(k!=='cliok'||S.col==='cli'));
 const row=(k,n,ic,d)=>`<button class="row" data-ask="${k}">${I(ic)}<div><b>${esc(n)}</b><small>${esc(d)}</small></div>${I('plus','m')}</button>`;
 return`<header class="deep"><button class="ib" aria-label="Volver a ${colName()[1]}" data-go="col">${I('back')}</button><div><h2>¿Qué quieres pedir?</h2><p>${side()}</p></div><button class="ib" aria-label="Cerrar" data-go="col">${I('x')}</button></header><div class="bdy">
 <button class="b pri" data-new="">${I('plus','m')}Crear un campo</button>
 ${mine.length?`<section class="grp"><h3>Campos que ya creaste</h3><div class="box">${mine.map(k=>row(k,...named(k))).join('')}</div></section>`:''}
 ${sug.length?`<section class="grp"><h3>Ideas para empezar</h3><div class="chips">${sug.map(([n,t])=>`<button class="chip" data-new="${t}" data-n="${n}">${I(t)}${n}</button>`).join('')}</div></section>`:''}
 ${S.side==='out'&&known.length?`<section class="grp"><h3>Lo que PeopleFlow sabe solo</h3><div class="box">${known.map(k=>row(k,...named(k))).join('')}</div></section>`:''}</div>`}
function make(){const f=S.draft;return`<header class="deep"><button class="ib" aria-label="Volver" data-go="pick">${I('back')}</button><div><h2>Un campo nuevo</h2><p>${side()}</p></div><button class="ib" aria-label="Cerrar" data-go="col">${I('x')}</button></header><div class="bdy">
 <label class="f">Cómo se llama<input class="inp" id="nm" maxlength="60" placeholder="Sueldo final acordado" value="${esc(f.name)}"></label>
 <section class="grp"><h3 id="tp" style="color:inherit;font-size:15px">Qué se escribe ahí</h3><div class="types" role="radiogroup" aria-labelledby="tp">${TYPES.map(([t,n])=>`<button role="radio" aria-checked="${f.type===t}" data-t="${t}">${I(t)}${n}</button>`).join('')}</div></section>
 ${f.type==='money'?`<section class="grp"><h3>Moneda</h3><div class="chips">${['MXN','USD'].map(c=>`<button class="chip" aria-pressed="${f.cur===c}" data-cur="${c}">${c}</button>`).join('')}</div></section>`:''}
 ${f.type==='file'?`<section class="grp"><h3>Qué acepta</h3><div class="chips">${FMT.map(x=>`<button class="chip" aria-pressed="${f.fmt.includes(x)}" data-fmt="${x}">${f.fmt.includes(x)?I('check'):''}${x}</button>`).join('')}</div></section>`:''}
 ${f.type==='list'?`<section class="grp"><h3>Opciones</h3>${f.opts.map((o,i)=>`<input class="inp" aria-label="Opción ${i+1}" value="${esc(o)}" data-opt="${i}">`).join('')}<button class="b add" data-more>${I('plus','m')}Otra opción</button></section>`:''}
 <div class="tg"><div><b id="sh">Tu cliente también lo ve</b><small>Apagado, solo lo ve tu equipo</small></div><button class="sw" role="switch" aria-checked="${f.share}" aria-labelledby="sh" data-share></button></div>
 <div class="see"><p>Así se llena</p><label class="f" id="pv"><span>${esc(f.name||'Sueldo final acordado')}</span></label>${control({...f,name:f.name||'Ejemplo'},'_',false)}</div></div>
 <footer><button class="b out" data-go="pick">Cancelar</button><button class="b pri" data-save ${f.name.trim()?'':'disabled'}>Crear y pedirlo</button></footer>`}

/* Moving somebody */
const NEED=['ine','sue','fec'],left=()=>NEED.filter(k=>!S.vals[k]).length;
function move(){const n=left(),ok=n===0;return`<div class="back">${board()}</div><div class="dim"><div class="win" role="alertdialog" aria-labelledby="wt"><header><span class="lk ${ok?'ok':''}" id="lk">${I(ok?'check':'lock')}</span><div><h2 id="wt">${title(n)}</h2><p id="ws">${sub(n)}</p></div></header>
 <div class="lst">${S.why===null?`<div class="need">${NEED.map(k=>{const f=S.fields[k];return`<div class="nd ${S.vals[k]?'ok':''}" data-k="${k}"><div class="h">${I(S.vals[k]?'check':'lock')}${f.name}</div>${control(f,k,true)}</div>`}).join('')}</div>`:`<label class="f">Por qué Mariana pasa así<textarea class="inp" id="wy">${esc(S.why)}</textarea><small>Queda en su historial, con tu nombre.</small></label>`}</div>
 <footer>${S.why===null?`<button class="b out" id="sk" data-skip ${ok?'hidden':''}>Pasar de todos modos</button><button class="b pri" id="go" data-go2>${go(n)}</button>`:`<button class="b out" data-noskip>Volver</button><button class="b pri" data-go2 ${S.why.trim()?'':'disabled'} id="gw">Pasar a «Oferta»</button>`}</footer></div></div>`}
const go=n=>n===0?'Pasar a «Oferta»':n<NEED.length?'Guardar y dejar aquí':'Dejar aquí',title=n=>S.why!==null?'¿Pasar a Mariana Torres de todos modos?':n?`A Mariana Torres le falta${n>1?`n ${n} cosas`:' 1 cosa'} para pasar`:'Mariana Torres ya tiene todo',sub=n=>S.why!==null?'Se va a «Oferta» sin lo que pide para entrar.':n?'Lo pide «Oferta» para entrar. Llénalo aquí.':'Puede pasar a «Oferta».';
function touch(k){const n=left(),nd=$(`[data-k="${k}"]`);if(nd){const ok=!!S.vals[k];nd.classList.toggle('ok',ok);nd.querySelector('.h .i').outerHTML=I(ok?'check':'lock')}$('#wt').textContent=title(n);$('#ws').textContent=sub(n);$('#lk').className='lk '+(n?'':'ok');$('#lk').innerHTML=I(n?'lock':'check');$('#sk').hidden=!n;$('#go').textContent=go(n)}
const board=()=>`<div class="board">${[['Screening','Andrés Morales','Sofía Cruz'],['Visto bueno del cliente','Mariana Torres'],['Oferta','Óscar Jiménez'],['Placement']].map(([c,...p])=>`<div class="col"><b>${c}</b>${p.map(x=>`<div class="cdx"><b>${x}</b><small>Hoy</small></div>`).join('')}</div>`).join('')}</div>`;

/* Their sheet */
const WHO={vi:'Rafa, ayer',ine:'Rafa, hoy'};let ed=null;
const shown=(f,v)=>f.type==='money'?`$${v} ${f.cur}`:f.type==='date'?new Date(v+'T12:00').toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'}):v;
function sheet(){const keys=['vi','ine','sue','fec'];return`<div class="back">${board()}</div><div class="dim" style="display:block"><aside class="sht" aria-label="Ficha de Mariana Torres"><div class="hd"><span class="av">MT</span><div style="flex:1"><h2>Mariana Torres</h2><p class="mu">Visto bueno del cliente</p></div><button class="ib" aria-label="Cerrar">${I('x')}</button></div><div class="tabs"><span class="on">Resumen</span><span>Respuestas</span><span>Checklist</span><span>Cliente</span><span>Historial</span></div>
 <div class="bdy"><section class="grp" style="gap:2px"><h2>Datos del proceso</h2><p class="hint" style="margin-bottom:8px">Solo los ve tu equipo.</p>${keys.map(k=>{const f=S.fields[k],v=S.vals[k];if(ed===k)return`<div class="dat ed"><span>${I(f.type)}${f.name}</span>${control(f,k,true)}<div class="ac"><button class="b out" data-stop>Cancelar</button><button class="b pri" data-keep="${k}">Guardar</button></div></div>`;
 return`<div class="dat"><span>${I(f.type)}${f.name}</span><div>${v?`<b>${esc(shown(f,v))}</b><small>${WHO[k]??'Tú, ahora'}</small>`:`<span class="no">${I('lock')}Lo pide «Oferta»</span>`}</div><button class="b out" data-ed="${k}">${v?I('pen','s')+'Cambiar':'Llenar'}</button></div>`}).join('')}</section>
 <section class="grp" style="gap:2px"><h2 style="margin-bottom:8px">Contacto</h2><div class="dat" style="grid-template-columns:200px 1fr"><span>${I('text')}Correo</span><b>mariana@ejemplo.mx</b></div></section></div></aside></div>`}

const say=(t,d)=>{document.querySelector('.done')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="done" role="status">${I('yes')}<div>${t}<small>${d}</small></div></div>`);setTimeout(()=>document.querySelector('.done')?.remove(),4200)};
const draw=()=>{$('#x').innerHTML=MODE.view==='map'?map():MODE.view==='move'?move():sheet();S.last=null};
const redraw=q=>{const s=$('.pnl .bdy')?.scrollTop;draw();if(q)$(q)?.focus();const b=$('.pnl .bdy');if(b&&s)b.scrollTop=s};
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
 if(d.col){S.col=d.col;S.view=null;redraw(`[data-col="${d.col}"]`)}
 else if(d.add){S.side=d.add;S.view='pick';redraw('[data-go="col"]')}
 else if(d.go){S.view=d.go==='pick'?'pick':null;redraw(d.go==='pick'?'[data-go="col"]':`[data-add="${S.side}"]`)}
 else if(d.drop){const[s,k]=d.drop.split(':');S.asks[S.col][s]=S.asks[S.col][s].filter(x=>x!==k);redraw(`[data-add="${s}"]`)}
 else if(d.ask){S.asks[S.col][S.side].push(d.ask);S.last=S.side+d.ask;S.view=null;redraw(`[data-add="${S.side}"]`)}
 else if('new'in d){S.draft=blank(d.new||'text',d.n??'');S.view='new';redraw('#nm')}
 else if(d.t){S.draft.type=d.t;redraw(`[data-t="${d.t}"]`)}
 else if(d.cur){S.draft.cur=d.cur;redraw(`[data-cur="${d.cur}"]`)}
 else if(d.fmt){const f=S.draft.fmt,n=f.includes(d.fmt)?f.filter(x=>x!==d.fmt):FMT.filter(x=>x===d.fmt||f.includes(x));if(n.length)S.draft.fmt=n;redraw(`[data-fmt="${d.fmt}"]`)}
 else if('more'in d){S.draft.opts.push('');redraw(`[data-opt="${S.draft.opts.length-1}"]`)}
 else if('share'in d){S.draft.share=!S.draft.share;redraw('[data-share]')}
 else if('save'in d){const k='f'+Date.now();S.fields[k]={...S.draft,name:S.draft.name.trim()};S.asks[S.col][S.side].push(k);S.last=S.side+k;S.view=null;redraw(`[data-add="${S.side}"]`);say(`«${esc(S.fields[k].name)}» ya se pide`,side())}
 else if(d.pick){S.vals[d.pick]=d.o;draw()}
 else if(d.up){S.vals[d.up]='INE_Mariana_Torres.jpg';if(MODE.view==='move'){draw();touch(d.up)}else draw()}
 else if(d.del){delete S.vals[d.del];draw()}
 else if('skip'in d){S.why='';draw();$('#wy').focus()}
 else if('noskip'in d){S.why=null;draw()}
 else if('go2'in d){const n=left();if(S.why===null&&n)say(n<NEED.length?'Guardado':'Sin cambios','Mariana se queda en «Visto bueno del cliente»');else say('Mariana pasó a «Oferta»',S.why?'Con tu motivo en su historial':'Con todo lo que pedía')}
 else if(d.ed){ed=d.ed;draw();$('[data-v]')?.focus()}
 else if('stop'in d){ed=null;draw()}
 else if(d.keep){ed=null;draw();say('Guardado',S.fields[d.keep].name)}
});
document.addEventListener('input',e=>{const t=e.target,d=t.dataset;
 if(t.id==='nm'){S.draft.name=t.value;$('#pv span').textContent=t.value||'Sueldo final acordado';$('[data-save]').disabled=!t.value.trim()}
 else if(t.id==='wy'){S.why=t.value;$('#gw').disabled=!t.value.trim()}
 else if(d.opt){S.draft.opts[d.opt]=t.value}
 else if(d.v){let v=t.value;if(S.fields[d.v].type==='money'){v=v.replace(/[^\d.]/g,'').replace(/\B(?=(\d{3})+(?!\d))/g,',');t.value=v}S.vals[d.v]=v;if(MODE.view==='move')touch(d.v)}});
if(MODE.view==='sheet')S.vals={vi:'Buena actitud. Llevó un almacén con SAP. Le preocupa la distancia.',ine:'INE_Mariana_Torres.jpg'};
if(MODE.open){S.view='new';S.side='in';S.draft=blank(MODE.type??'money',MODE.type==='file'?'INE del candidato':'');if(MODE.type==='file')S.draft.fmt=['PDF','Imagen']}
draw();
