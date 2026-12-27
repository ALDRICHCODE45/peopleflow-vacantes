// Builds the self-contained artboards: node design/recruiter-inbox/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8');
const css = file('../../client-approval/_src/base.css') + file('../../client-approval/_src/nav.css') + file('inbox.css'), js = file('inbox.js');
for (const [name, layout] of [['01-vistas-lista-y-conversacion', 1], ['02-como-un-correo', 2], ['03-la-persona-al-lado', 3], ['04-en-celular', 1]])
  writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light l${layout}" data-l="${layout}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Bandeja</title><style>${css}</style></head><body><div id="x"></div><div id="tip"></div><p id="live" class="sr" role="status"></p><script>${js}</script></body></html>\n`);
