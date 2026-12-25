// Shared behaviour: page changes, decisions, bottom sheets. Each direction supplies paint().
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const root=$('#app'),dlg=$('#dlg'),live=$('#live'),calm=matchMedia('(prefers-reduced-motion:reduce)');
const S=newState(),buzz=n=>{try{navigator.vibrate?.(n)}catch{}};
const tell=t=>{live.textContent='';setTimeout(()=>live.textContent=t,60)};
function go(fn,dir='f'){const run=()=>{fn();paint();$('.scr',activePane())?.scrollTo(0,0);$('h1',activePane())?.focus({preventScroll:true})};
 if(document.startViewTransition&&!calm.matches){document.documentElement.dataset.dir=dir;document.startViewTransition(run).finished.finally(()=>{delete document.documentElement.dataset.dir})}else run()}
let activePane=()=>$('.candp',root)||$('.pane',root);
root.addEventListener('scroll',e=>{if(e.target.classList?.contains('scr'))e.target.parentElement.classList.toggle('scrolled',e.target.scrollTop>(e.target.parentElement.classList.contains('candp')&&!e.target.parentElement.classList.contains('donep')?72:4))},true);

let back=null,shut=()=>{if(!dlg.open)return;dlg.classList.add('out');setTimeout(()=>{dlg.classList.remove('out');dlg.style.transform='';dlg.close();dlg.className='';(back&&document.contains(back)?back:$('.bar button',activePane()))?.focus({preventScroll:true})},calm.matches?0:200)};
function open(html,cls=''){back=document.activeElement;dlg.className=cls;dlg.innerHTML=html;dlg.setAttribute('aria-labelledby','dt');dlg.showModal();$('#dt',dlg).focus()}
dlg.addEventListener('cancel',e=>{e.preventDefault();shut()});dlg.addEventListener('click',e=>{if(e.target===dlg)shut()});
// Drag the sheet down to close it; the grabber follows the finger.
let y0=null;dlg.addEventListener('pointerdown',e=>{if(!e.target.closest('[data-drag],.sh')||e.target.closest('button'))return;y0=e.clientY;dlg.setPointerCapture(e.pointerId)});
dlg.addEventListener('pointermove',e=>{if(y0!==null)dlg.style.transform=`translateY(${Math.max(0,e.clientY-y0)}px)`});
const drop=e=>{if(y0===null)return;const d=e.clientY-y0;y0=null;if(d>110)shut();else{dlg.style.transition='transform .2s';dlg.style.transform='';setTimeout(()=>dlg.style.transition='',200)}};dlg.addEventListener('pointerup',drop);dlg.addEventListener('pointercancel',drop);

const curC=()=>S.list[S.cur];
function save(v,extra={}){const c=curC();S.busy=true;S.err=false;repaintBar();setTimeout(()=>{S.busy=false;S.d[c.id]={v,...extra};buzz(v==='yes'?12:8);repaintBar();afterSave?.(c);tell(v==='yes'?`Te interesa ${c.first}. Puedes cambiar tu respuesta hasta las 10:52.`:`${c.first} no avanza. Puedes cambiar tu respuesta hasta las 10:52.`)},calm.matches?150:520)}
let afterSave=null,repaintBar=()=>{const w=$('.barw',root);if(w){w.innerHTML=bar(S,S.cur);w.querySelector('.btn.pri')?.focus({preventScroll:true})}};
const A={
 open(b){const i=+b.dataset.i,f=S.view==='hub'||S.cur===null||i>S.cur;S.vt=S.view==='hub'?i:null;const same=S.view==='hub';if(same&&innerWidth<1024){paint()}go(()=>{S.vt=null;S.view='cand';S.cur=i},f?'f':'b')},
 hub(){go(()=>{S.vt=S.cur;S.view='hub';if(innerWidth<1024)S.cur=null},'b')},sum(){go(()=>{S.view='done'})},
 tab(b){if(S.tab===b.dataset.t)return;S.tab=b.dataset.t;$('.seg',root).classList.toggle('b',S.tab==='cmp');$$('.seg button',root).forEach(x=>x.setAttribute('aria-selected',x.dataset.t===S.tab));const p=$('.tabp',root);p.innerHTML=S.tab==='cmp'?cmp(S):rows(S);if(!calm.matches)p.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:240,easing:'cubic-bezier(.22,1,.36,1)'})},
 yes(){if(!S.busy)save('yes')},no(){open(noSheet(curC()))},change(){const c=curC();delete S.d[c.id];repaintBar();afterSave?.(c);tell('Elige otra vez')},
 sendno(){const r=$('[name=why]:checked',dlg);if(!r){$('.fe',dlg).hidden=false;$('.ch',dlg).classList.add('bad');$('[name=why]',dlg).focus();return}const why=r.value,t=$('textarea',dlg).value.trim();back=null;shut();save('no',{why,t})},
 ask(){open(askSheet(curC()))},sendask(){const t=$('textarea',dlg).value.trim();if(!t){$('.fe',dlg).hidden=false;$('textarea',dlg).focus();return}S.q[curC().id]=t.replace(/[<>&]/g,'');shut();const p=$('.candp .scr',root)?.scrollTop;setTimeout(()=>{paint();const s=$('.candp .scr',root);if(s)s.scrollTop=p+90;tell(`Pregunta enviada a ${JOB.rn}`)},210)},
 cv(){open(cvSheet(curC()),'cv')},me(){open(meSheet())},close(){shut()},
 sug(b){const t=$('#'+b.dataset.for);t.value=(t.value.trim()?t.value.trim()+' ':'')+b.textContent;t.focus()},
 avd(b){const d=b.dataset.d;S.av=S.av||[];S.av.includes(d)?S.av=S.av.filter(x=>x!==d):S.av.push(d);b.setAttribute('aria-pressed',S.av.includes(d));buzz(6)},
 msg(){const t=$('#fin').value.trim();if(!t){$('#fin').focus();return}S.sent=t.replace(/[<>&]/g,'');const p=$('.donep .scr',root).scrollTop;paint();$('.donep .scr',root).scrollTop=p;tell('Mensaje enviado')}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.getAttribute('aria-busy'))return;A[b.dataset.a]?.(b)});
