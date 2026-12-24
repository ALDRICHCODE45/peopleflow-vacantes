/* ---------- board ---------- */
document.getElementById('board').innerHTML=[...FRAMES_A(),...FRAMES_B(),...FRAMES_C(),...FRAMES_D(),...FRAMES_E()].join('');

/* chips: as many as fit in 1 row (desktop) / 2 rows (phone), max 6, then «+N más» in the last slot */
const isPhone=el=>el.closest('.frame').offsetWidth<640;
function fitChips(ul){
  const chips=[...ul.querySelectorAll('.req')],li=ul.querySelector('.more-li'),btn=li.querySelector('button');
  chips.forEach(c=>c.hidden=false);li.hidden=true;
  const lines=()=>new Set([...chips,li].filter(e=>!e.hidden).map(e=>e.offsetTop)).size;
  if(ul.dataset.open==='1'){li.hidden=false;btn.setAttribute('aria-expanded','true');btn.innerHTML=`Ver menos${ic('i-up')}`;btn.setAttribute('aria-label','Ver menos requisitos');return}
  const rows=isPhone(ul)?2:1;
  if(chips.length<=6&&lines()<=rows)return;
  let vis=Math.min(chips.length,6);li.hidden=false;
  const show=()=>{chips.forEach((c,i)=>c.hidden=i>=vis);btn.textContent=`+${chips.length-vis} más`;btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label',`Ver ${chips.length-vis} requisitos más`)};
  show();while(vis>1&&lines()>rows){vis--;show()}
}
const fitAll=()=>document.querySelectorAll('[data-chips]').forEach(fitChips);

/* «Ver N más» / «Ver menos»: expand in place, focus the first new row; collapse returns focus to the button */
function toggleMore(b,focus=true){
  const host=b.parentNode,extra=[...host.querySelectorAll('[data-extra]')],open=b.getAttribute('aria-expanded')!=='true';
  extra.forEach(x=>x.hidden=!open);
  const all=host.querySelector('[data-all]');if(all)all.hidden=!open;
  b.setAttribute('aria-expanded',String(open));
  const n=b.dataset.n,unit=b.dataset.unit;
  b.innerHTML=open?`Ver menos${ic('i-up')}`:`Ver ${n}${unit?' '+unit:''} más${ic('i-down')}`;
  if(!focus)return;
  if(open){const first=extra.find(x=>x.matches('.ev3'));const t=first&&first.querySelector('a,button');if(t)t.focus()}else b.focus();
}

/* «Cómo se calcula»: popover on desktop, bottom sheet on phone */
let open=null;
function closePop(ret=true){if(!open)return;const [b,p,sh]=open;if(sh)sh.remove();else p.hidden=true;b.setAttribute('aria-expanded','false');if(ret)b.focus();open=null}
function openPop(b){
  const f=b.closest('.frame');
  if(isPhone(b)){const w=document.createElement('div');w.innerHTML=sheet();const els=[...w.children];els.forEach(e=>f.appendChild(e));
    const sh={remove:()=>els.forEach(e=>e.remove())};b.setAttribute('aria-expanded','true');open=[b,null,sh];
    const cl=els[1].querySelector('button');cl.addEventListener('click',()=>closePop());els[0].addEventListener('click',()=>closePop());cl.focus();return}
  const p=document.getElementById(b.getAttribute('aria-controls'));p.hidden=false;b.setAttribute('aria-expanded','true');open=[b,p];p.focus()}

/* save: optimistic; the first save in each frame fails on purpose to show the rollback + toast */
const failed=new WeakSet();
function say(f,html,act){
  f.querySelectorAll('.toast.live').forEach(t=>t.remove());
  const d=document.createElement('div');d.innerHTML=toast(html,act,/Quitaste|Guardaste/.test(html)?'i-bookmark':'i-alert');const t=d.firstElementChild;t.classList.add('live');f.appendChild(t);
  const live=f.querySelector('[data-live]');if(live)live.textContent=t.querySelector('p').textContent;
  setTimeout(()=>t.remove(),6000)}
function toggleSave(b){
  if(b.getAttribute('aria-disabled')==='true'){const f=b.closest('.frame');say(f,'Necesitas conexión para guardar.','Entendido');return}
  const f=b.closest('.frame'),title=b.closest('.vrow').querySelector('.vtitle a').textContent,was=b.getAttribute('aria-pressed')==='true';
  const set=s=>{b.setAttribute('aria-pressed',String(s));b.setAttribute('aria-label',s?`Quitar de guardadas: ${title}`:`Guardar ${title}`)};
  set(!was);
  setTimeout(()=>{
    if(!was&&!failed.has(f)){failed.add(f);set(false);say(f,`No pudimos guardar «${esc(title)}».`,'Reintentar');return}
    say(f,was?`Quitaste «${esc(title)}» de guardadas.`:`Guardaste «${esc(title)}».`,was?'Deshacer':'Ver guardadas')},700)}

document.addEventListener('click',e=>{
  const t=e.target.closest('[data-pop]');
  if(t){if(open&&open[0]===t){closePop();return}closePop(false);openPop(t);return}
  if(open&&open[1]&&!open[1].contains(e.target))closePop(false);
  const th=e.target.closest('[data-theme]');
  if(th){const f=th.closest('.frame');const d=f.classList.toggle('dark');f.classList.toggle('light',!d);th.setAttribute('aria-label',d?'Cambiar a tema claro':'Cambiar a tema oscuro');th.querySelector('use').setAttribute('href',d?'#i-sun':'#i-moon')}
  const m=e.target.closest('[data-evmore]');if(m){toggleMore(m);return}
  const c=e.target.closest('[data-chipmore]');if(c){const ul=c.closest('ul');ul.dataset.open=ul.dataset.open==='1'?'':'1';fitChips(ul);c.focus();return}
  const s=e.target.closest('[data-save]');if(s)toggleSave(s);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePop()});

/* static presets for the screenshots */
fitAll();
document.querySelectorAll('[data-preopen] [data-evmore]').forEach(b=>toggleMore(b,false));
document.querySelectorAll('[data-popopen] [data-pop]').forEach(b=>{const p=document.getElementById(b.getAttribute('aria-controls'));p.hidden=false;b.setAttribute('aria-expanded','true')});
/* focus order demo: number every focusable element in DOM order */
document.querySelectorAll('.fodemo').forEach(d=>{let i=0;d.querySelectorAll('a[href],button:not([hidden])').forEach(el=>{if(el.offsetParent!==null)(el.matches('.vtitle a')?el.parentElement:el).dataset.fo=++i})});
let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(fitAll,150)});
