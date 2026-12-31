// Builds the self-contained artboards: node design/vacancy-config/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8');
const css = file('../../client-approval/_src/base.css') + file('vc.css');
const page = (name, mode, theme = '') => writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Configuración de la vacante</title><style>${css}</style></head><body><div id="x"></div><div id="tip" role="status"></div><script>const MODE=${JSON.stringify(mode)};${file('vc.js')}</script></body></html>`);
page('01-proceso', { sec: 'pro' });
page('02-antes-de-guardar', { sec: 'pro', start: 'review' });
page('03-entrega-y-plazas', { sec: 'ent' });
page('04-evaluacion', { sec: 'eva' });
page('05-personas', { sec: 'per' });
page('06-en-celular', { sec: null });
page('07-proceso-en-celular', { sec: 'pro', keep: 1 });
page('08-en-oscuro', { sec: 'pro', start: 'scr' }, ' dark');
