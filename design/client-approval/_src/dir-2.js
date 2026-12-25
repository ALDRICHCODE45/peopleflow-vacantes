// Direction 2: opens on the first candidate. Segments and a sideways swipe move between them; a swipe never decides.
S.view='cand';S.cur=0;S.more=false;
const one=()=>{const c=curC();return `<section class="pane candp one">${home(S)}<nav class="segs" aria-label="Candidatos">${S.list.map((x,i)=>`<button data-a="open" data-i="${i}" class="${S.d[x.id]?.v||''}" ${i===S.cur?'aria-current="true"':''}><span class="sr">${x.first}${S.d[x.id]?', respondido':''}</span></button>`).join('')}</nav>
<div class="scr"><div class="in"><p class="mu num" style="font-size:14px;margin-bottom:10px">${JOB.title} · ${S.cur+1} de ${S.list.length}</p><div class="hero"><div><h1 tabindex="-1">${c.name}</h1><p>${c.role} en ${c.co}</p></div></div>
<p class="big">${c.note}</p><p class="by"><span class="av s me" aria-hidden="true">${JOB.ri}</span>${JOB.rec}, tu reclutadora</p>
<ul class="four">${c.req.map((r,k)=>`<li><span class="tag ${r[0]}">${I(MARK[r[0]])}${WORD[r[0]]}</span><b>${r[1]}</b><small>${REQ[k]}</small></li>`).join('')}</ul>
<button class="lnk moreb" data-a="more" aria-expanded="${S.more}">${S.more?'Ver menos':'Ver experiencia y CV'}${I('down')}</button><div class="fold ${S.more?'on':''}"><div>${body(c,S).split('<section class="sc"><h2>Experiencia').slice(1).map(x=>'<section class="sc"><h2>Experiencia'+x).join('')}</div></div></div></div><div class="barw">${bar(S,S.cur)}</div></section>`};
function paint(){root.className='app';root.innerHTML=S.view==='done'?done(S):one()}
A.open=b=>{const i=+b.dataset.i,f=i>S.cur;go(()=>{S.view='cand';S.cur=i;S.more=false},f?'f':'b')};
A.more=b=>{S.more=!S.more;b.setAttribute('aria-expanded',S.more);b.innerHTML=(S.more?'Ver menos':'Ver experiencia y CV')+I('down');$('.fold',root).classList.toggle('on',S.more)};
afterSave=()=>{$$('.segs button',root).forEach((b,i)=>b.className=S.d[S.list[i].id]?.v||'')};
let t=null;root.addEventListener('touchstart',e=>{t=e.target.closest('.sg')?null:[e.touches[0].clientX,e.touches[0].clientY]},{passive:true});
root.addEventListener('touchend',e=>{if(!t||S.view!=='cand')return;const dx=e.changedTouches[0].clientX-t[0],dy=e.changedTouches[0].clientY-t[1];t=null;if(Math.abs(dx)<70||Math.abs(dy)>50)return;const i=S.cur+(dx<0?1:-1);if(S.list[i])go(()=>{S.cur=i;S.more=false},dx<0?'f':'b')},{passive:true});
paint();
