import fs from "node:fs";
const r = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
for (const [k, v] of Object.entries(r)) {
  if (v.error) { console.log(k, "ERROR", v.error); continue; }
  const p = v.probe;
  let line = `${k} [${v.status}] ${v.ms}ms`;
  if (v.finalUrl) line += ` -> ${v.finalUrl.replace(/^https?:\/\/[^/]+/, "")}`;
  console.log(line);
  if (!p) continue;
  console.log(`   controls=${p.controls} noName=${p.noName.length} small=${p.small.length} overflow=${p.pageOverflow} h1=${p.h1} imgNoAlt=${p.imgNoAlt} smallText=${p.smallText} contrastFail=${p.contrastFailTotal} clickableNon=${p.clickableNonControls.length} clipped=${p.clipped.length}`);
  if (p.noName.length) console.log("   noName:", p.noName.slice(0, 4).join(" | "));
  if (p.small.length) console.log("   small:", p.small.slice(0, 8).join(" | "));
  if (p.contrastFails.length) console.log("   contrast:", p.contrastFails.slice(0, 4).map(c => `${c.ratio}@${c.size}px x${c.n} "${c.sample}"`).join(" | "));
  if (p.pageOverflow > 0) console.log("   overflow:", p.overflowOffenders.join(" | "));
  if (p.clickableNonControls.length) console.log("   clickableNon:", p.clickableNonControls.join(" "));
  if (p.dupNames.length) console.log("   dup:", p.dupNames.join(" | "));
  if (p.copy.length) console.log("   copy:", p.copy.join(" | "));
  if (v.consoleErrors?.length) console.log("   consoleErr:", v.consoleErrors.join(" | ").slice(0, 300));
}
