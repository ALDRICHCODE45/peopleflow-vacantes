// Direction 3: no pages. A sticky index marks where you are and what is still open.
S.view='read';S.cur=0;
const chap=(c,i)=>`<article class="chap" data-c="${i}" aria-label="${c.name}">${body(c,S).replace('<h1 tabindex="-1">','<h2 class="nm" tabindex="-1">').replace('</h1>','</h2>')}<div class="ans"><h3>${S.d[c.id]?'Tu respuesta':`¿Avanzamos con ${c.first}?`}</h3><div class="barw">${bar(S,i)}</div></div></article>`;
const idx=()=>S.list.map((c,i)=>`<button data-a="jump" data-i="${i}" ${i===S.cur?'aria-current="true"':''}>${avatar(c,S)}${c.first}${S.d[c.id]?'<span class="sr">, respondido</span>':''}</button>`).join('');
const foot=()=>nextOpen(S)<0?`<button class="btn pri wide" data-a="sum">Ver mis respuestas</button>`:`<button class="btn out wide" data-a="jump" data-i="${nextOpen(S)}">Te falta responder sobre ${S.list[nextOpen(S)].first}</button>`;
function paint(){root.className='app';root.innerHTML=S.view==='done'?done(S):`<section class="pane readp">${home(S)}<nav class="idx" aria-label="Candidatos">${idx()}</nav><div class="scr"><div class="in letter"><h1 tabindex="-1" style="margin-top:12px">3 candidatos para ${JOB.title}</h1><p>Laura, ya hablé con los tres y pueden entrevistarse esta semana.</p><p>Si tuviera que elegir hoy, iría con Mariana. Abajo te cuento por qué, y qué le falta a cada quien.</p><div class="by"><span class="av s me" aria-hidden="true">${JOB.ri}</span><span>${JOB.rec}<br>${JOB.agency}</span></div>${S.list.map(chap).join('')}<div class="foot">${foot()}</div></div></div></section>`;spy()}
activePane=()=>$('.pane',root);
function spy(){const s=$('.readp .scr',root);if(!s)return;s.addEventListener('scroll',()=>{const t=s.getBoundingClientRect().top+140;let k=0;$$('.chap',s).forEach((c,i)=>{if(c.getBoundingClientRect().top<t)k=i});if(k!==S.on){S.on=k;$$('.idx button',root).forEach((b,i)=>i===k?b.setAttribute('aria-current','true'):b.removeAttribute('aria-current'))}},{passive:true})}
const jump=i=>{const s=$('.scr',root),c=$$('.chap',s)[i];s.scrollTo({top:s.scrollTop+c.getBoundingClientRect().top-s.getBoundingClientRect().top+20,behavior:calm.matches?'auto':'smooth'});$('.nm',c).focus({preventScroll:true})};
A.jump=b=>jump(+b.dataset.i);A.open=b=>{const i=+b.dataset.i;if(S.view==='done'){go(()=>{S.view='read';S.cur=i},'b');requestAnimationFrame(()=>setTimeout(()=>jump(i),60))}else jump(i)};
document.addEventListener('click',e=>{const c=e.target.closest('.chap');if(c)S.cur=+c.dataset.c},true);
repaintBar=()=>{const a=$$('.chap',root)[S.cur],w=$('.barw',a);w.innerHTML=bar(S,S.cur);$('.ans h3',a).textContent=S.d[curC().id]?'Tu respuesta':`¿Avanzamos con ${curC().first}?`};
afterSave=()=>{const on=S.on??0,keep=S.cur;S.cur=on;$('.idx',root).innerHTML=idx();S.cur=keep;$('.foot',root).innerHTML=foot()};
const paintQ=A.sendask;A.sendask=b=>{const i=S.cur,s=$('.scr',root).scrollTop;paintQ(b);setTimeout(()=>{$('.scr',root).scrollTop=s;S.cur=i},230)};
paint();
