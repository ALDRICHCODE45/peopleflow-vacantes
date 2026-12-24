import { createRequire } from "node:module";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const b = await chromium.launch(); const c = await b.newContext({ storageState: "/tmp/pf-ua-logs/recruiter.json", viewport: { width: 1440, height: 900 } });
const p = await c.newPage();
for (const u of ["/empresa/talento", "/empresa/vacantes/borradores/nuevo", "/empresa/sitio"]) {
  await p.goto("http://127.0.0.1:3610" + u, { timeout: 180000 }); await p.waitForTimeout(4000);
  console.log(u, JSON.stringify(await p.evaluate(() => [...document.querySelectorAll("h1,[role=heading][aria-level='1']")].map(h => h.textContent.trim().slice(0, 60)))),
    JSON.stringify(await p.evaluate(() => [...document.querySelectorAll("[data-sidebar=menu-button], [data-slot=sidebar-menu-button]")].map(a => a.textContent.trim()).filter(Boolean))));
}
await b.close();
