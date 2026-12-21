/* node design/public-board-chrome/_src/build-04.mjs → writes only 04-barra-conectada.html (01–03 stay as they are). */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as d4 from "./d4.mjs";

const out = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = d4.build();
writeFileSync(join(out, d4.file), html);
console.log(`${d4.file} ${html.length} bytes`);
