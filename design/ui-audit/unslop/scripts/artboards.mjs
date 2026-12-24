// Audit-only: renders design/ artboards from disk at 1440 (network blocked, file:// only) into ../shots/art-*.png
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire("/tmp/pf-chrome/frontend/package.json");
const { chromium } = require("@playwright/test");
const list = process.argv.slice(2);
const b = await chromium.launch();
for (const f of list) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(/^(?!file:)/, (r) => r.abort());
  const p = await ctx.newPage();
  await p.goto("file://" + resolve("/tmp/pf-chrome/design", f));
  await p.waitForTimeout(800);
  const name = "art-" + f.replace(/\.html$/, "").replace(/\//g, "--");
  await p.screenshot({ path: resolve("../shots", name + ".png"), fullPage: true });
  console.log("ok", name);
  await ctx.close();
}
await b.close();
