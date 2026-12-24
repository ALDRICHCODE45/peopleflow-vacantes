import { createRequire } from "node:module";
const require = createRequire("/tmp/pf-audit2/frontend/package.json");
const { chromium } = require("@playwright/test");
const b = await chromium.launch(); const c = await b.newContext({ storageState: "/tmp/pf-ua-logs/recruiter.json", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await c.newPage(); await p.goto("http://127.0.0.1:3610/empresa/vacantes/borradores/nuevo", { timeout: 180000 }); await p.waitForTimeout(3000);
for (let i = 0; i < 11; i++) { await p.keyboard.press("Tab"); await p.waitForTimeout(200); if (i === 0 || i === 10) await p.screenshot({ path: `/home/aldrich_coder45/Desktop/workspace/peopleflow-vacantes-frontend/design/ui-audit/unslop-anything/shots/int-borrador-390-foco-${i + 1}.png` }); }
await b.close();
