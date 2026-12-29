// Builds the self-contained artboards: node design/configurable-processes/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8');
const css = file('../../client-approval/_src/base.css') + file('../../client-portal/_src/portal.css') + file('cp.css'), views = file('../../client-approval/_src/views.js');
const page = (name, title, theme, mode, open = null) => writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${css}</style></head><body><div id="x"></div><div id="tip" role="status"></div><script>${views}{const MODE=${JSON.stringify(mode)},OPEN=${JSON.stringify(open)};${file('cp.js')}}</script></body></html>`);
page('01-las-cuatro-preguntas', 'Plantilla', '', 'column', 'scr');
page('02-si-el-cliente-dice-que-no', 'Plantilla', '', 'column', 'cli');
page('03-el-visto-bueno-de-tu-equipo', 'Bandeja', '', 'boss');
page('04-un-candado', 'Vacante', '', 'lock');
page('05-antes-de-empezar', 'Vacante', '', 'start');
page('06-trust-people', 'Plantilla', '', 'trust');
page('07-en-oscuro', 'Plantilla', ' dark', 'column', 'boss');
