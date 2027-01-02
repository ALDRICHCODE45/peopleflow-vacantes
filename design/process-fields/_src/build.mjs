// Builds the self-contained artboards: node design/process-fields/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8');
const css = file('../../client-approval/_src/base.css') + file('pf.css');
const boards = [
  ['01-que-pide-una-columna', '01 · Qué pide una columna', 'Toca «Oferta», agrega y quita lo que pide para entrar y para salir. El camino cambia contigo', 1440, 940, { view: 'map' }],
  ['02-crear-un-campo', '02 · Crear un campo', 'Nombre, tipo y listo. Cambia el tipo y mira cómo se va a llenar', 1440, 940, { view: 'map', open: 'new' }],
  ['03-al-mover-a-alguien', '03 · Al mover a alguien', 'La misma ventana del candado, pero aquí mismo llenas lo que falta. Llénalo todo y mira el botón', 1440, 900, { view: 'move' }],
  ['04-en-su-ficha', '04 · En su ficha', 'También se llenan antes, sin esperar a moverlo. Se ve quién lo escribió y cuándo', 1440, 900, { view: 'sheet' }],
  ['05-en-celular', '05 · En celular', 'Con el pulgar: la foto de la INE se toma ahí mismo', 390, 844, { view: 'move', phone: 1 }],
  ['06-en-oscuro', '06 · En oscuro', 'Lo mismo, de noche', 1440, 940, { view: 'map', open: 'new', type: 'file' }, 1],
];
for (const [name, title, , , , mode, dark] of boards) writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${dark ? ' dark' : ''}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${css}</style></head><body><div id="x"></div><script>const MODE=${JSON.stringify(mode)};${file('pf.js')}</script></body></html>`);
writeFileSync(join(here, '..', 'design.json'), JSON.stringify({
  title: 'Campos tuyos en el proceso',
  brief: 'Cada agencia crea los datos y archivos que necesita, y dice en qué columna son obligatorios para entrar o para salir. Nada queda escrito en el código',
  feature: 'odd/tasks/process-locks.md',
  artboards: boards.map(([name, title, tradeoff, width, height]) => ({ file: `${name}.html`, title, tradeoff, width, height })),
}, null, 2) + '\n');
