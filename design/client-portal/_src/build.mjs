// Builds the self-contained artboards: node design/client-portal/_src/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8'), old = name => file(`../../client-approval/_src/${name}`);
const mini = '.mini{position:sticky;top:24px;height:760px;border-radius:26px;overflow:hidden;box-shadow:0 0 0 1px var(--bo),0 30px 60px -40px rgb(26 22 38/.5);background:var(--bg)}.mv{width:1120px;transform:scale(.62);transform-origin:0 0;height:1226px;overflow:auto;padding-top:22px}';
const css = old('base.css') + old('mail.css').replace(/^body\{padding:40px\}/, '') + file('portal.css') + mini;
const page = (name, title, theme, mode, open = null) => writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${css}</style></head><body><div id="x"></div><div id="tip" role="status"></div><script>${old('views.js')}{const MODE=${JSON.stringify(mode)},OPEN=${JSON.stringify(open)};${file('portal.js')}}</script></body></html>`);
page('01-tus-vacantes', 'Tus vacantes', '', 'portal');
page('02-una-vacante', 'Coordinador de Logística', '', 'portal', 'log');
page('03-en-celular', 'Tus vacantes', '', 'portal');
page('04-una-vacante-en-oscuro', 'Coordinador de Logística', ' dark', 'portal', 'log');
page('05-lo-que-acordaron', 'Vacante', '', 'agree');
page('06-lo-que-ve-tu-cliente', 'Plantilla', '', 'config');
page('07-los-correos', 'Correos', '', 'mail');
