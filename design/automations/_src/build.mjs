// Builds the self-contained artboards: node design/automations/_src/build.mjs
// The map is the one of the templates (design/process-templates/_src/live.js) with what automations add to it, so both stay the same drawing.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), file = name => readFileSync(join(here, name), 'utf8'), of = name => file(`../../process-templates/_src/${name}`);
const base = file('../../client-approval/_src/base.css') + of('pt.css') + of('live.css') + file('auto.css'), views = file('../../client-approval/_src/views.js');

let live = of('live.js');
const swap = (from, to) => { if (live.split(from).length !== 2) throw new Error(`Not once: ${from.slice(0, 80)}`); live = live.replace(from, () => to); };
swap("{ id: 'b', k: 'sc', ck: 1, max: 2 }", "{ id: 'b', k: 'sc', ck: 1, max: 2, go: { w: 'ck', m: 'solo' } }");
swap("{ id: 'c', k: 'ok', ps: 1 }", "{ id: 'c', k: 'ok', ps: 1, go: { w: 'ps', m: 'prop' } }");
swap("{ id: 'd', k: 'own', why: 'val', n: 'Validación interna', ck: 1, max: 1 }", "{ id: 'd', k: 'own', why: 'val', n: 'Validación interna', max: 1, av: { who: 'La responsable', say: 'Revisa su perfil y preséntala al cliente' } }");
swap("c.why === 'ent' && ['ent', 'bell', 'Invita y recuerda']]", "c.why === 'ent' && ['ent', 'cal', 'Invita y recuerda'], c.av && ['av', 'bell', 'Avisa']]");
swap("['en', 'flag', 'Entregado']], between = p => ['col', 'cli', 'ent'].includes(p)", "['en', 'flag', 'Entregado'], ['go', 'zap', 'Avanza solo'], ['av', 'bell', 'Aviso']], between = p => ['col', 'cli', 'ent', 'go'].includes(p)");
swap("p === 'en' ? !['new', 'pl'].includes(c.k) && !c.en : false", "p === 'en' ? !['new', 'pl'].includes(c.k) && !c.en : p === 'av' ? !c.av : false");
swap("const PANEL = {", "const PANEL = {\n  ...RULES,");
swap("${tg('auto', 'Avanza solo', 'Se puede deshacer', T.cl.auto)}", "${goRow(sel && col(sel.id))}");
swap("const auto = a.why === 'cli' && T.cl.auto, aim", "const auto = rule(a), aim");
swap("if (auto && !drag?.p && !aim)", "if (auto && (!drag?.p || drag.p === 'go') && !aim)");
swap("node('z' + id, mx, my, 'gp au', I('zap'), { 'data-a': 'pick', 'data-v': `cl,${a.id}`, 'aria-label': `Al aprobar avanza solo a ${b.n}`, title: 'Al aprobar, avanza solo' })", "bolt(a, b, mx, my, now === k || sel?.id === a.id && sel.p === 'go')");
swap("else if (own() < 3) node('g' + id", "else if (b.k === 'pl' && !aim) node('y' + id, mx, my, 'gp me0', I('user'), { 'data-a': 'tip', 'data-m': 'Contratar siempre lo confirmas tú: ninguna regla llega hasta aquí', 'aria-label': 'Contratar lo confirmas tú', title: 'Contratar lo confirmas tú' }); else if (own() < 3 || put === 'go' || drag?.p === 'go') node('g' + id");
swap("${c.why === 'cli' && T.cl.auto ? `<span class=\"sa row au\"><i>${I('zap')}</i><span>Al aprobar, avanza solo</span></span>` : ''}", "${goChip(c)}");
swap("if (c.en) out[0].d +=", "if (rule(c) && c.why !== 'cli') out.at(-1).d += `. ${goSay(c, T.cols[i + 1])}`; if (c.av) out[0].d += `. ${c.av.who} recibe un aviso`; if (c.en) out[0].d +=");
swap("T.cl.auto ? `${who} avanza sola a «${T.cols[i + 1].n}». Lo puedes deshacer`", "rule(c) ? goSay(c, T.cols[i + 1])");
swap("const insert = (i, p = 'col') => {", "const insert = (i, p = 'col') => { if (p === 'go') return addGo(T.cols[i - 1]);");
swap("else c[p] = p === 'max' ? 3 : 1; put", "else c[p] = p === 'max' ? 3 : p === 'av' ? { ...givenAv } : 1; put");
swap("delete col(sel.id)[b.dataset.v]; sel = null; panel(); draw(); }", "delete col(sel.id)[b.dataset.v]; sel = null; tidyGo(); panel(); draw(); }");
swap("const redo = () =>", "const redo = () => { tidyGo(); redraw(); };\nconst redraw = () =>");
swap("const A = {", "const A = {\n  ...ACTS,");
swap("shell(); let rs;", "shell(); if (OPEN && !sm()) setTimeout(() => pick(...OPEN), 700); let rs;");
swap("between(p) && full ? 'aria-disabled=\"true\"", "between(p) && p !== 'go' && full ? 'aria-disabled=\"true\"");

const page = (name, title, theme, script) => writeFileSync(join(here, '..', `${name}.html`), `<!doctype html><html lang="es-MX" class="fixed-light${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title><style>${base}</style></head><body><div id="x"></div><div id="tip" role="status"></div><dialog id="dlg" class="m0" aria-label="Lo que estás cambiando"></dialog><script>${views}{${script}}</script></body></html>`);
const map = open => `const OPEN = ${JSON.stringify(open)};\n${file('auto.js')}\n${live}`;
page('01-el-rayo-en-el-mapa', 'Plantilla', '', map(null));
page('02-una-regla', 'Plantilla', '', map(['go', 'b']));
page('03-en-oscuro', 'Plantilla', ' dark', map(['go', 'c']));
page('04-en-celular', 'Plantilla', '', map(null));
page('05-en-una-vacante', 'Vacante', '', `const MODE = 'vacancy';\n${file('after.js')}`);
page('06-lo-que-hizo-solo', 'Bandeja', '', `const MODE = 'inbox';\n${file('after.js')}`);
