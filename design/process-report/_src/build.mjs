// Builds the self-contained artboards: node design/process-report/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8'), css = file('../../client-approval/_src/base.css') + file('rep.css'), js = file('data.js') + file('rep.js');
const boards = [
  ['01-tu-proceso', '01 · Tu proceso', 'El río de personas por tus columnas, con lo que configuraste y su cifra. Toca cualquier columna.', {}, 1512, 1180],
  ['02-la-columna-de-tu-cliente', '02 · La columna de tu cliente', 'Una columna con visto bueno, qué pasa con el no y su automatización.', { pick: 'send' }, 1512, 1180],
  ['03-como-tabla', '03 · Como tabla', 'Lo mismo en números, con los pasos de cada columna.', { view: 'table', open: ['int'] }, 1512, 980],
  ['04-todos-tus-procesos', '04 · Todos tus procesos', 'Cuando cada vacante usa un proceso distinto.', { screen: 'all', open: ['Entrevista'] }, 1512, 1060],
  ['05-las-personas', '05 · Las personas', 'Quién estuvo en una columna, cuánto tiempo y a dónde fue.', { screen: 'people' }, 1512, 860],
  ['06-en-metricas', '06 · En Métricas', 'Dónde vive: lo demás se queda igual que hoy.', { screen: 'home' }, 1512, 1220],
  ['07-en-celular', '07 · En celular', 'El río cae y cada columna se abre en su lugar.', {}, 390, 844],
  ['08-en-oscuro', '08 · En oscuro', 'La primera, en oscuro.', {}, 1512, 1180, ' dark'],
];
for (const [name, title, , mode, , , theme = ''] of boards) writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title}</title><style>${css}</style></head><body><div id="x"></div><script>const MODE=${JSON.stringify(mode)};${js}</script></body></html>`);
writeFileSync(join(here, '../design.json'), JSON.stringify({ title: 'El reporte de tu proceso', brief: 'Todo lo que la empresa configura en su proceso se representa en las analíticas, con sus propios nombres, sin perder nada de lo que hay hoy.', feature: 'odd/tasks/configurable-processes.md', artboards: boards.map(([n, title, tradeoff, , width, height]) => ({ file: `${n}.html`, title, tradeoff, width, height })) }, null, 2) + '\n');
