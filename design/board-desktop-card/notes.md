# Tarjeta de vacante en escritorio — notas (S6, odd/tasks/ui-audit-fixes.md)

Generador: `node design/board-desktop-card/_src/build.mjs`. Chequeos y capturas: `node design/board-desktop-card/_src/audit.mjs`
(Playwright + axe de `/tmp/pf-chrome/frontend`) → `audit/checks.json`, `audit/NN-*.png`. Recorte de la cabecera: `_src/crop.mjs`.
Base en vivo (staging, 0 vacantes): `_src/baseline.mjs` → `audit/baseline/`.

- Tokens: solo los de `design/system.md` (globals.css claro/oscuro y la escalera «Brand purple»). Los rayos de S10 se dibujan
  estáticos con `--primary` (no es el puerto WebGL); el resto de la página copia la bolsa en vivo.
- «Buscar» es el único relleno `--brand-solid` de cada pantalla (se comprueba en `checks.json → solidFills`). «Todas» y la
  página actual pasan a tinte + palomita: eso **se aparta de la regla 4 de «Brand purple»** en system.md (segmento elegido =
  sólido) y hay que actualizar system.md si se adopta (auditoría #12).
- Alturas y vacantes por pantalla se miden en vivo en el artboard (`window.__measure`), no se escriben a mano.
- Hoy: ≈ 458 px por tarjeta en 1440 (medido en `design/board-signature/audit/04-1440-oscuro.png`).
- Copia: «Sueldo no publicado» como pidió el brief; el producto dice hoy «Salario no publicado» (`public-salary.tsx`), decidir una.
- Excepción de objetivo: el enlace del título (texto en línea, WCAG 2.5.8); todo lo demás ≥ 44 × 44.
- Fuentes: pila `"Geist"` + sistema; Geist no está instalada aquí, las capturas usan la fuente de sistema.

## 03 · Compacta con violeta (L17)

Generador: `node design/board-desktop-card/_src/build-03.mjs`. Chequeos y capturas: `node design/board-desktop-card/_src/audit-03.mjs`
→ `audit/03-checks.json` (contraste medido componiendo los `color-mix` en canvas, alturas, sólidos por marco, axe), `audit/03-*.png`.
- Tokens de `frontend/src/app/globals.css` después de T4 (`--primary #9336EA` en ambos temas, `--primary-text #7B22C9` claro /
  `--brand-decorative-strong` ≈ `#A28CED` oscuro); los de 01/02 son los anteriores a T4 (`#7008E7`), por eso 03 no reusa `build.mjs`.
- La tarjeta copia la implementada en `feat/board-card-compact` (fecha nunca cortada, «Salario no publicado», «Ver vacante» antes del marcador).
- La tarjeta de antes de T6 se sentía violeta sobre todo por el «Ver vacante» sólido en cada tarjeta; las variantes no lo devuelven.
- Sin habilidades: la fila desaparece; desde 1024 los botones se centran en la línea lugar · fecha, a 768 comparten fila con el sueldo.
- Pendiente: la entrada del Log en `odd/tasks/ui-audit-fixes.md` (fuera de esta carpeta).
