// node design/vacantes-redesign/_src/build.mjs → writes the artboards and design.json next to _src/.
import { writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./shared.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..");
const dirs = [];
for (const f of ["d1.mjs", "d2.mjs", "d3.mjs"]) if (existsSync(join(here, f))) dirs.push(await import(`./${f}`));
for (const d of dirs) writeFileSync(join(out, d.file), page({ title: d.title, file: d.file, intro: d.intro ?? "", body: d.render(), extraCss: d.css }));
if (dirs.length === 3) {
  const { design } = await import("./manifest.mjs");
  writeFileSync(join(out, "design.json"), JSON.stringify(design, null, 2) + "\n");
}
console.log("built", dirs.map(d => d.file).join(", "));
