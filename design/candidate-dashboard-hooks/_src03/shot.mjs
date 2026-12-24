// Self-checks + screenshots for 03. Usage: node design/candidate-dashboard-hooks/_src03/shot.mjs
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const root=join(here,'..','..','..');
const {chromium}=await import(pathToFileURL(join(root,'frontend/node_modules/.pnpm/playwright@1.62.1/node_modules/playwright/index.mjs')).href);
const file=join(here,'..','03-novedades-casos-limite.html');
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto(pathToFileURL(file).href);await page.waitForTimeout(400);

const report=await page.evaluate(()=>{
  const out={overflow:[],overlap:[],small:[],contrast:[],frames:0};
  const R=e=>e.getBoundingClientRect();
  const hit=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
  const name=e=>(e.className&&e.className.baseVal===undefined?e.className:'')+' «'+(e.textContent||e.getAttribute('aria-label')||'').trim().slice(0,40)+'»';
  const frames=[...document.querySelectorAll('.frame')];out.frames=frames.length;
  for(const f of frames){
    const fl=f.getAttribute('aria-label'),fr=R(f);
    for(const e of f.querySelectorAll('*')){
      if(e.closest('svg,.sr,[hidden]')||!e.offsetParent&&e.tagName!=='LI')continue;
      const r=R(e);if(!r.width)continue;
      if(r.right>fr.right+1||r.left<fr.left-1)out.overflow.push(`${fl}: sale del marco ${name(e)}`);
      const cs=getComputedStyle(e);
      if(e.scrollWidth>e.clientWidth+1&&cs.overflowX!=='visible'&&!/ell|ev-co|cl\b|vtitle|vmeta|place|\brt\b|\brl\b|pane-in|inset|frame|app/.test(e.className)&&e.tagName!=='MAIN')out.overflow.push(`${fl}: desborde interno ${name(e)}`);
    }
    for(const ev of f.querySelectorAll('.ev3')){if(ev.closest('[hidden]'))continue;const t=ev.querySelector('.ev-txt'),a=ev.querySelector('.act');if(t&&a&&hit(R(t),R(a)))out.overlap.push(`${fl}: texto y acción ${name(t)}`)}
    for(const v of f.querySelectorAll('.vrow')){const t=v.querySelector('.vtitle'),fit=v.querySelector('.vfit'),s=v.querySelector('.vside');
      for(const o of [fit,s])if(o&&o.offsetParent&&hit(R(t),R(o))&&R(o).width>2&&o.textContent.trim()+o.innerHTML)out.overlap.push(`${fl}: título y ${o.className} ${name(t)}`);
      for(const c of v.querySelectorAll('.req:not([hidden]),.more-li:not([hidden])')){if(R(c).right>R(v).right+1)out.overflow.push(`${fl}: chip fuera ${name(c)}`)}}
    /* excluded: .vtitle a (its ::after stretches over the whole row) and the 02 sidebar nav (approved shell, unchanged) */
    for(const b of f.querySelectorAll('a[href],button')){if(b.closest('[hidden],.strip')||!b.offsetParent||b.matches('.vtitle a,.side a.nav'))continue;const r=R(b);
      let h=r.height,w=r.width;const af=getComputedStyle(b,'::after');if(af.content!=='none'&&af.position==='absolute'){h+=20;w+=8}
      if(h<43.5||w<43.5)out.small.push(`${fl}: ${Math.round(w)}×${Math.round(h)} ${name(b)}`)}
  }
  // contrast on sample text (canvas resolves oklch/color-mix to sRGB)
  const cv=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  const rgb=c=>{cv.clearRect(0,0,1,1);cv.fillStyle='#000';cv.fillStyle=c;cv.fillRect(0,0,1,1);return [...cv.getImageData(0,0,1,1).data]};
  const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
  const bgOf=e=>{for(let n=e;n;n=n.parentElement){const c=rgb(getComputedStyle(n).backgroundColor);if(c[3]>250)return c}return [255,255,255,255]};
  const seen=new Set();
  for(const sel of ['.ev-quote','.ev-sub','.ev-warn','.cap','.vco','.vmeta','.vfoot','.req.no','.req.unk','.req.ok','.fit-unk','.noreq','.day','.link','.offline','.err p span','.vgone','.more-chip','.toast p','.fo']){
    for(const e of document.querySelectorAll(sel)){const fr=e.closest('.frame');if(!fr||e.closest('[hidden]'))continue;const k=sel+(fr.classList.contains('dark')?' dark':' light');if(seen.has(k))continue;seen.add(k);
      const a=lum(rgb(getComputedStyle(e).color)),b=lum(bgOf(e));const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);out.contrast.push(`${k}: ${ratio.toFixed(2)}`)}}
  return out;
});
console.log('errors:',errors.length?errors:'none');
console.log('frames:',report.frames);
for(const k of ['overflow','overlap','small']){console.log(`${k}: ${report[k].length}`);[...new Set(report[k])].slice(0,40).forEach(x=>console.log('  '+x))}
console.log('contrast:\n  '+report.contrast.join('\n  '));

if(process.argv.includes('--interact')){
  const r=await page.evaluate(async()=>{
    const out=[];const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const f=document.querySelector('[aria-label="Requisitos, escritorio claro"]');
    const sv=f.querySelector('[data-save]');sv.click();out.push('save optimistic: '+sv.getAttribute('aria-pressed'));
    await wait(800);out.push('after fail: '+sv.getAttribute('aria-pressed')+' · toast: '+(f.querySelector('.toast.live p')||{}).textContent+' · live: '+f.querySelector('[data-live]').textContent);
    sv.click();await wait(800);out.push('retry: '+sv.getAttribute('aria-pressed')+' · '+sv.getAttribute('aria-label')+' · '+(f.querySelector('.toast.live p')||{}).textContent);
    const mc=f.querySelector('.more-li:not([hidden]) [data-chipmore]');const t0=mc.textContent;mc.click();out.push(`chips: «${t0}» → «${mc.textContent}» expanded=${mc.getAttribute('aria-expanded')} focus=${document.activeElement===mc} hidden=${mc.closest('ul').querySelectorAll('.req[hidden]').length}`);
    mc.click();out.push(`chips back: «${mc.textContent}» focus=${document.activeElement===mc}`);
    const ev=document.querySelector('[aria-label="Eventos, escritorio claro"] .grp:nth-of-type(2) [data-evmore]')||document.querySelectorAll('[aria-label="Eventos, escritorio claro"] [data-evmore]')[1];
    ev.click();out.push(`ver más: «${ev.textContent}» focus on «${document.activeElement.textContent}»`);ev.click();out.push(`ver menos → focus on button: ${document.activeElement===ev}`);
    const ph=document.querySelector('[aria-label="Eventos, 390"] [data-pop]');ph.click();const sh=ph.closest('.frame').querySelector('.sheet');out.push('phone sheet open: '+!!sh+' focus: '+document.activeElement.textContent.trim());
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));out.push('after Esc sheet: '+!!ph.closest('.frame').querySelector('.sheet')+' focus back: '+(document.activeElement===ph));
    const dp=document.querySelector('[aria-label="Eventos, escritorio claro"] [data-pop]');dp.click();const pop=document.getElementById(dp.getAttribute('aria-controls'));out.push('desktop popover: '+!pop.hidden+' expanded='+dp.getAttribute('aria-expanded'));
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));out.push('after Esc popover hidden: '+pop.hidden+' focus back: '+(document.activeElement===dp));
    const off=document.querySelector('[aria-label="Sin conexión, escritorio"] [data-save]');off.click();out.push('offline save: '+off.getAttribute('aria-pressed')+' · '+(off.closest('.frame').querySelector('.toast.live p')||{}).textContent);
    return out});
  console.log('interact:\n  '+r.join('\n  '));
}
if(!process.argv.includes('--no-shots')){
  const secs=await page.$$('body > section, #board > section');
  let i=0;for(const s of secs){i++;await s.screenshot({path:join(here,'..','audit',`03-${String(i).padStart(2,'0')}.png`)})}
  console.log('screenshots:',i);
}
await browser.close();
