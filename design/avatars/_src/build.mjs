// Builds the self-contained artboards: node design/avatars/_src/build.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8');
// Softfolk (https://github.com/mahirocoko/softfolk), CC0 1.0: see faces/LICENSE. Cropped to the face.
const faces = Object.fromEntries(readdirSync(join(here, 'faces')).filter(name => name.endsWith('.webp')).map(name => [name.slice(0, -5), readFileSync(join(here, 'faces', name)).toString('base64')]));
const base = file('../../client-approval/_src/base.css'), css = file('av.css');
const page = (name, title, mode, theme = '') => writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${base}${css}${Object.entries(faces).map(([id, data]) => `.f-${id}{background-image:url(data:image/webp;base64,${data})}`).join('')}</style></head><body><div id="x"></div><div id="tip" role="status"></div><script>const MODE=${JSON.stringify(mode)};${file('av.js')}</script></body></html>`);
page('01-elige-tu-avatar', 'Elige tu avatar', 'pick');
page('02-donde-se-ve', 'Dónde se ve', 'seen');
page('03-en-celular', 'En celular', 'phone');
page('04-en-oscuro', 'En oscuro', 'pick', ' dark');
