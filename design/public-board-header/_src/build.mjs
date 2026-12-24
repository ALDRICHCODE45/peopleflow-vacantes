/* node design/public-board-header/_src/build.mjs → writes the three artboards next to design.json. */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as d1 from "./d1.mjs";
import * as d2 from "./d2.mjs";
import * as d3 from "./d3.mjs";

const out = join(dirname(fileURLToPath(import.meta.url)), "..");
for (const d of [d1, d2, d3]) {
  const html = d.build();
  writeFileSync(join(out, d.file), html);
  console.log(`${d.file} ${html.length} bytes`);
}
