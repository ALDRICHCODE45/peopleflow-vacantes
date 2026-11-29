// node design/vacantes-redesign/_src/measure.mjs <file> <selector> — prints widths of the selector's children (dev aid).
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, "../../../frontend/package.json"))("@playwright/test");
const [file, sel] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 1000 } });
await p.goto(pathToFileURL(join(here, "..", file)).href);
console.log(await p.evaluate(s => { const el = document.querySelector(s); return [el.clientWidth, ...[...el.children].map(c => `${c.className.baseVal ?? c.className}:${Math.round(c.getBoundingClientRect().width)}`)].join("\n"); }, sel));
await b.close();
