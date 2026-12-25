// Builds the self-contained artboards: node design/client-approval/_src/build.mjs
import {readFileSync as r,writeFileSync as w,existsSync as x} from 'node:fs';
import {dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';
const d=dirname(fileURLToPath(import.meta.url)),f=n=>x(join(d,n))?r(join(d,n),'utf8'):'';
const page=(title,css,body,js,cls='')=>`<!doctype html><html lang="es-MX"${cls?` class="${cls}"`:''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${css}</style></head><body>${body}<script>${js}</script></body></html>\n`;
const shell='<main id="app" class="app"></main><dialog id="dlg"></dialog><p id="live" class="sr" role="status"></p>';
const app=(o,t,n)=>w(join(d,'..',o),page(t,f('base.css')+f(`dir-${n}.css`),shell,f('views.js')+f('app.js')+f(`dir-${n}.js`)));
app('01-primero-el-grupo.html','3 candidatos para Coordinador de Logística',1);
app('02-uno-a-la-vez.html','3 candidatos para Coordinador de Logística',2);
app('03-una-sola-lectura.html','3 candidatos para Coordinador de Logística',3);
app('05-en-computadora.html','3 candidatos para Coordinador de Logística',1);
const R=new Set(['send','follow']),V=new Set(['inbox','cal']);
for(const [o,t,n] of [['04-entrada-y-casos-limite.html','Entrada y casos límite','edge'],['06-enviar-al-cliente.html','Enviar al cliente','send'],['07-respuesta-en-el-pipeline.html','La respuesta en el pipeline','follow'],['08-correos.html','Correos','mail'],['09-bandeja.html','Bandeja','inbox'],['10-bandeja-en-celular.html','Bandeja','inbox'],['11-calendario.html','Calendario','cal'],['12-calendario-en-celular.html','Calendario','cal']])
 if(f(n+'.html'))w(join(d,'..',o),page(t,f('base.css')+(R.has(n)?f('rec.css'):'')+(V.has(n)?f('nav.css'):'')+f(n+'.css'),f(n+'.html'),f('views.js')+(R.has(n)?f('rec.js'):'')+(V.has(n)?f('nav.js'):'')+f(n+'.js'),'fixed-light'));
