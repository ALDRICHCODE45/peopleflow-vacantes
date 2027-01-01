// Builds the self-contained artboards: node design/roomy-process/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8');
const css = file('../../client-approval/_src/base.css') + file('../../vacancy-config/_src/vc.css') + file('rp.css');
const page = (name, mode, theme = '') => writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Un proceso largo</title><style>${css}</style></head><body><div id="x"></div><div id="tip" role="status"></div><script>const MODE=${JSON.stringify(mode)};${file('rp.js')}</script></body></html>`);
page('01-el-mapa-con-espacio', { view: 'map' });
page('02-pasos-en-una-columna', { view: 'map', pick: 'ref' });
page('03-en-el-tablero', { view: 'board' });
page('04-en-celular', { view: 'map' });
page('05-el-tablero-en-celular', { view: 'board' });
page('06-en-oscuro', { view: 'map' }, ' dark');
