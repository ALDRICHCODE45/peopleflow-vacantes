// Builds the self-contained artboards: node design/delivery-time/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8'), css = file('../../client-approval/_src/base.css') + file('../../process-report/_src/rep.css') + file('time.css'), js = file('data.js') + file('time.js');
const boards = [
  ['01-cuanto-tardas', '01 · Cuánto tardas', 'Cada punto es una vacante entregada; la línea, lo normal de cada mes.', {}, 1512, 1330],
  ['02-comparar', '02 · Comparar a dos personas', 'Las tocas en la lista y aparecen arriba, cada una con su línea.', { who: ['lu', 'ra'] }, 1512, 1330],
  ['03-una-entrega', '03 · Una entrega', 'Tocas un punto y te dice qué pasó con esa vacante. Abajo, agrupadas por nivel.', { dot: 34, tab: 'level' }, 1512, 1400],
  ['04-en-celular', '04 · En celular', 'Lo mismo, hacia abajo.', {}, 390, 844],
  ['05-en-oscuro', '05 · En oscuro', 'La primera, en oscuro.', {}, 1512, 1330, ' dark'],
];
for (const [name, title, , mode, , , theme = ''] of boards) writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title}</title><style>${css}</style></head><body><div id="x"></div><script>const MODE=${JSON.stringify(mode)};${js}</script></body></html>`);
writeFileSync(join(here, '../design.json'), JSON.stringify({ title: 'Cuánto tardas en entregar', brief: 'Cuánto tarda el equipo en entregar una vacante (no hasta la contratación): lo normal, si sube o baja, quién menos y quién más, qué tipo de vacante tarda más, comparación entre reclutadores y fechas.', artboards: boards.map(([n, title, tradeoff, , width, height]) => ({ file: `${n}.html`, title, tradeoff, width, height })) }, null, 2) + '\n');
