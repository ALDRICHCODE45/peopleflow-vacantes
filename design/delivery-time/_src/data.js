/* A year of delivered vacancies. Every figure of the drawing is computed from this list, so they always agree. */
let seed = 61; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pickOf = (all) => { let r = rnd() * all.reduce((a, b) => a + b[1], 0); for (const [x, w] of all) if ((r -= w) <= 0) return x; return all[0][0]; };
const WHO = { lu: ['Lucía Hernández', .78], di: ['Diego Navarro', .95], ma: ['Mariana Ortiz', 1.02], ra: ['Rafa Reclutador', 1.3], jo: ['Jorge Paredes', 1.1] };
/* [vacancy, area, seniority, template, how long against the rest] */
const KIND = [['Ayudante general', 'Operaciones', 'Junior', 'Operativos', .5], ['Cajera', 'Ventas', 'Junior', 'Operativos', .55], ['Montacarguista', 'Logística', 'Junior', 'Operativos', .6], ['Jefe de almacén', 'Logística', 'Senior', 'Mandos medios', 1.05], ['Gerente de tienda', 'Ventas', 'Gerente', 'Mandos medios', 1.25], ['Jefa de turno', 'Operaciones', 'Semi senior', 'Mandos medios', .95], ['Analista de crédito', 'Finanzas', 'Semi senior', 'Mandos medios', 1.1], ['Desarrollador backend', 'Tecnología', 'Senior', 'Tecnología', 1.75], ['Ingeniero DevOps', 'Tecnología', 'Senior', 'Tecnología', 1.95], ['Supervisor de ruta', 'Logística', 'Semi senior', 'Mandos medios', .9]];
const CLIENT = [['Grupo Bimbo', 4], ['Liverpool', 3], ['Banorte', 2], ['Interno, RR. HH.', 1]], DAY = 864e5, START = Date.UTC(2026, 0, 12), END = Date.UTC(2026, 11, 30);
const workday = (from, n) => { let d = new Date(from), step = n < 0 ? -1 : 1; n = Math.abs(n); while (n) { d = new Date(+d + step * DAY); if (d.getUTCDay() % 6) n--; } return +d; };
const DONE = Array.from({ length: 58 }, (_, i) => {
  const late = i / 58, who = i % 19 === 7 ? 'jo' : pickOf([['lu', 4], ['di', 3.4], ['ma', 3], ['ra', 3.2]]), k = KIND[Math.floor(rnd() * KIND.length)], at = (() => { let d = START + (END - START) * ((i + rnd() * .9) / 58); while (!(new Date(d).getUTCDay() % 6)) d += DAY; return d; })();
  const d = Math.max(2, Math.round(11.5 * WHO[who][1] * k[4] * (1.3 - .56 * late) * (.84 + rnd() * .32))), first = Math.max(1, Math.round(d * (.38 + rnd() * .22))), gave = Math.max(4, Math.round(11.5 * k[4] * 1.1)), n = pickOf([[3, 5], [2, 2], [4, 1.5], [5, 1]]);
  return { i, who, name: k[0], area: k[1], level: k[2], tpl: k[3], client: pickOf(CLIENT), at, d, first, gave, n, pause: rnd() < .1 ? 3 + Math.floor(rnd() * 5) : 0 };
});
/* Still to deliver: how many business days they have been out, and how many are left (negative: it is late). */
const OPEN = [['Ingeniero de datos', 'Banorte', 'ra', 17, -3, 1, 3], ['Gerente de sucursal', 'Liverpool', 'ma', 11, 1, 2, 3], ['Jefe de almacén', 'Grupo Bimbo', 'di', 8, 4, 1, 3], ['Cajera', 'Liverpool', 'lu', 2, 5, 0, 2]];
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
