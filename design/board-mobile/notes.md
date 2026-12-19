# Bolsa en celular — notas (L24)

Fuente: `research.md`. Generador: `node design/board-mobile/_src/build.mjs`; chequeos y capturas: `node design/board-mobile/_src/audit.mjs`
(Playwright y axe de `/tmp/pf-chrome/frontend`, Chromium con SwiftShader). Línea base del sitio en vivo:
`node design/board-mobile/_src/baseline.mjs` y `_src/desk-thumb.mjs` → `audit/baseline/`.

- Tokens, tarjeta de vacante y Side Rays (S10) reutilizados de `design/board-signature/_src` (`fx-runtime.js` y `fx-siderays.js` en línea,
  mismos colores que S10). Solo cambia la vista de celular; cada artboard incluye la captura de escritorio de staging como prueba.
- Las medidas de los teléfonos están en unidades «r» (= fuente raíz): el marco de 360 usa 18,4 px (texto al 115 %), igual que el
  Tailwind basado en rem de la app.
- La «y» de cada regla se mide en vivo en el artboard (`data-first-y`) y queda en `audit/checks.json`.
- Excepción de tamaño de objetivo: el enlace del título de la tarjeta (texto en línea, excepción de WCAG 2.5.8); el objetivo de 44 px
  de la tarjeta es «Ver vacante».
- Fuentes: pila `"Geist"` / `"Geist Mono"` + sistema; aquí no está instalada Geist y las capturas usan Noto Sans (más ancha).
