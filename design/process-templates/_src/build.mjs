// Builds the self-contained artboards: node design/process-templates/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8');
const base = file('../../client-approval/_src/base.css') + file('pt.css'), views = file('../../client-approval/_src/views.js'), app = file('pt.js');
for (const [name, title, mode] of [['01-el-proceso-como-un-camino', 'Plantilla', 'path'], ['02-por-apartados', 'Plantilla', 'parts'], ['03-tus-plantillas', 'Plantillas', 'list'], ['04-una-vacante-nueva', 'Nueva vacante', 'new'], ['05-la-de-un-cliente', 'Clientes', 'client'], ['06-guardar-desde-una-vacante', 'Configuración', 'save'], ['07-plantilla-en-celular', 'Plantilla', 'path'], ['08-plantillas-en-celular', 'Plantillas', 'list']])
  writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light" data-m="${mode}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${base}</style></head><body><div id="x"></div><div id="tip" role="status"></div><dialog id="dlg" class="m0"></dialog><script>${views}{${app}}</script></body></html>`);

// The living map: the direction the user asked for on 2026-12-27.
const live = file('../../client-approval/_src/base.css') + file('pt.css') + file('live.css');
for (const [name, theme] of [['09-el-mapa-de-tu-proceso', ''], ['10-el-mapa-en-oscuro', ' dark'], ['11-el-mapa-en-celular', '']])
  writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Plantilla</title><style>${live}</style></head><body><div id="x"></div><div id="tip" role="status"></div><dialog id="dlg" class="m0" aria-label="Lo que estás cambiando"></dialog><script>${views}{${file('live.js')}}</script></body></html>`);
