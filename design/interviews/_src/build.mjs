// Builds the self-contained artboards: node design/interviews/_src/build.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => existsSync(join(here, name)) ? readFileSync(join(here, name), 'utf8') : '', old = name => file(`../../client-approval/_src/${name}`);
const page = (name, title, css, body, js, attrs = '') => writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" ${attrs}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${css}</style></head><body>${body}<script>${js}</script></body></html>\n`);
const shell = '<div id="cx"></div><div id="tip"></div><dialog id="dlg" aria-labelledby="dt"></dialog>';
for (const [name, mode] of [['01-agendar', 'form'], ['02-agendar-desde-la-semana', 'week'], ['03-calendario', 'cal'], ['04-agendar-en-celular', 'form'], ['05-calendario-en-celular', 'cal']])
  page(name, 'Calendario', old('base.css') + old('nav.css') + old('cal.css') + file('iv.css'), shell, old('views.js') + old('nav.js') + `{${file('iv.js')}}`, `class="fixed-light" data-m="${mode}"`);
for (const [name, title, part] of [['06-correos', 'Correos de la entrevista', 'mail'], ['07-lo-que-ve-el-candidato', 'Lo que ve el candidato', 'guest'], ['08-lo-que-ve-el-cliente', 'Lo que ve el cliente', 'client']])
  if (file('out.js')) page(name, title, old('base.css') + old('mail.css') + file('out.css'), `<main id="ms"></main>`, old('views.js') + `{${file('out.js')}}`, `class="fixed-light" data-p="${part}"`);
// The approved inbox (design/recruiter-inbox, 01), with the three matters that an interview brings.
const inbox = file('../../recruiter-inbox/_src/inbox.js'), extra = file('inbox-interviews.js');
if (extra) {
  const [items, kinds, bodies, feet] = extra.split('//--');
  const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`not in inbox.js: ${a}`); return s.replace(a, () => b); };
  let js = swap(inbox, 'const N = [', `const N = [${items}`);
  js = swap(js, "const KIND = [", `const KIND = [${kinds}`);
  js = swap(js, "const IC = {", "const IC = { iv_how: 'cal', iv_no: 'x', iv_soon: 'cal',");
  js = swap(js, 'const S = {', "const S = { cal: '<rect x=\"3\" y=\"4\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M16 2v4M8 2v4M3 10h18\"/>', video: '<rect x=\"2\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"m15 11 7-4v10l-7-4\"/>',");
  js = swap(js, 'const B = {', `const B = {${bodies}`);
  js = swap(js, "n.st === 'done' && !n.h && !n.p", "n.st === 'done' && !n.h && !n.p && !n.k.startsWith('iv_')");
  js = swap(js, '    to_move: act(', `${feet}    to_move: act(`);
  js = swap(js, 'const A = {', "const A = {\n  later(b) { drop(b, ['Mañana', 'El viernes', 'El lunes', 'Elegir día'].map(x => `<button role=\"menuitem\" data-a=\"later2\">${x}</button>`).join('')); },\n  later2(b) { const t = b.textContent.toLowerCase(); close(); tip(t === 'elegir día' ? 'Se abre el calendario' : `Te preguntamos por Brenda ${t}`); },");
  js = swap(js, "['snooze', 'pick', 'pickc', 'sheet']", "['snooze', 'pick', 'pickc', 'sheet', 'later']");
  js = swap(js, "sel: sm() ? null : 'q1'", "sel: sm() ? null : 'i1'");
  js = swap(js, "['inbox', 'Bandeja'], ['case'", "['inbox', 'Bandeja'], ['cal', 'Calendario'], ['case'");
  page('09-en-la-bandeja', 'Bandeja', old('base.css') + old('nav.css') + file('../../recruiter-inbox/_src/inbox.css') + file('inbox-interviews.css'), '<div id="x"></div><div id="tip"></div><p id="live" class="sr" role="status"></p>', js, 'class="fixed-light l1" data-l="1"');
}
