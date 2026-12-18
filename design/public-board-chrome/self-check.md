# Self-check · Barra de la bolsa pública

`_src/build.mjs` genera los artboards (`node design/public-board-chrome/_src/build.mjs`). Edita el generador, no el HTML.
`_src/shoot.mjs` hace las comprobaciones y las capturas (`node design/public-board-chrome/_src/shoot.mjs`, usa `@playwright/test`
de `frontend/`); el resultado crudo está en `audit/checks.json`.

Fuentes leídas: `research.md` (esta carpeta), `design/system.md` (tokens claro/oscuro, Brand purple, Catalog filters, Radius,
Shadows, Geist), «Presupuesto de color» de `origin/main:design/system.md` §295 (esta rama aún no lo tiene),
`origin/main:marketing/src/components/{Header,MobileMenu,Logo}.astro` y `marketing/src/lib/nav.ts`, rutas de
`frontend/src/app/(candidato)/candidato/*`. El contenido de la bolsa (hero, filtros, tarjeta, paginador, estado vacío) sale del
generador de `design/public-board-header/_src/shared.mjs`, copiado aquí; no se usó ninguna de sus barras, insignias ni franjas
y esa carpeta no se tocó.

## Lo que cubre cada artboard

| Marco | 01 | 02 | 03 |
|---|---|---|---|
| (a) Visitante · 1440 claro | listado completo | listado completo + «al bajar» con la búsqueda en la barra | listado completo |
| (b) Candidato · 1440 claro | menú de cuenta abierto | al bajar + menú abierto | menú abierto (su espacio) |
| (c)+(d) Reclutadora · 1440 claro | tarjeta propia con «Editar» | igual | igual |
| Oscuro · 1440 | reclutadora, menú abierto | reclutadora al bajar, menú abierto | reclutadora, menú abierto |
| (e) Detalle propio | «Editar vacante» + «Más acciones» abierto, «Ver postulantes» | igual | igual |
| (e) Detalle ajeno | reclutadora y visitante, idénticos | igual | igual |
| Detalle cargando | huecos reservados en título y costado | igual | igual |
| Estados de la barra | cargando · visitante · candidato · reclutadora | igual | igual |
| 390 cerrado | a · b · c (c al subir, con «Editar») | a · b y c al bajar | a · b · c, más dos «al bajar» sin barra |
| 390 abierto | a · b · c oscuro | a · b · c oscuro | a · b · c oscuro |
| 390 detalle | propio · ajeno (reclutadora) · ajeno (visitante) | igual + visitante al bajar/subir | igual |

Los rótulos «(a) Visitante», «(b)…» son leyendas del marco, fuera de la página. Dentro de la página no hay ninguna etiqueta de
modo: la comprobación busca «Vista de candidato», «estás viendo», «Tu empresa», «ilustrativa» y «de ejemplo» en el texto
visible y da 0 en los tres.

## Colores y fuentes (comparados con design/system.md)

- Hex: `#F7F5FB #1A1626 #FFFFFF #F1EEF7 #6B6480 #E4DFF0` (claro) y `#0C0912 #F6F2FF #15121F #171226 #A79FBF #262233`
  (oscuro). Los 12 son tokens. OKLCH: `--primary` y `--primary-foreground` claro/oscuro, `--brand-decorative-strong` claro/oscuro.
  La escalera Brand purple se deriva con `color-mix` como en `globals.css`.
- `rgb(0 0 0 / .1)` = `shadow-sm`/`shadow-lg`; `rgb(0 0 0 / .3)` = scrim `bg-black/30`; `rgb(26 22 38 / .45)` = sombra del lienzo
  (`--foreground`, fuera de la página).
- Fuentes: `"Geist"` y `"Geist Mono"` con la pila de sistema de respaldo, sin descargas.
- Presupuesto de color: barras, menús y panel en neutros teñidos. Violeta solo en el logo y en la acción principal que ya existía
  («Buscar», «Ver vacante», «Postularme», la modalidad elegida, la página actual), más «Ver postulantes» en el lugar de
  «Postularme» y «Crear cuenta» dentro del panel del teléfono. En la barra de escritorio no hay ningún sólido violeta: «Crear
  cuenta» va con contorno y el buscar de la barra de 02 es neutro. Sin cian (no hay nada «en vivo»). Gradientes: 5 apariciones,
  todas del hero que ya existe (`--brand-glow` + el lavado de 135°); nada nuevo. 0 `@keyframes`/`animation`; la única transición
  es el giro de la flecha, solo con `prefers-reduced-motion: no-preference`.

## UX y accesibilidad (resultados de `shoot.mjs`)

| Comprobación | 01 | 02 | 03 |
|---|---|---|---|
| URLs externas | 0 | 0 | 0 |
| Scripts en línea compilan | sí | sí | sí |
| Errores de consola | 0 | 0 | 0 |
| ids duplicados / enlaces o botones sin nombre / referencias ARIA rotas | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| Desbordes a 390 (cualquier elemento fuera del teléfono) | 0 | 0 | 0 |
| Controles < 44 px en teléfono | solo los segmentos de modalidad (38 px dentro de la pista de 44, como hoy) | ídem + el `<input>` de la búsqueda en la barra (24 px de alto, dentro de su campo de 44) | ídem |
| Menú: abre, Escape cierra y el foco regresa al disparador | sí | sí | sí |

- Logo: para el visitante `aria-label="PeopleFlow, ir a peopleflow.tech"` (el `href` es `#` porque los artboards no enlazan
  fuera; el destino está en `title`). Con sesión lleva al inicio de la bolsa (`/vacantes`); ver preguntas abiertas.
- Verbos del dueño: enlaces reales con nombre completo («Editar vacante Analista de Nómina», «Más acciones para Analista de
  Nómina»), después del `h1` en el orden del DOM; «Más acciones» es `aria-haspopup="menu"`.
- Foco: contorno de 2 px `--brand-ring` con desfase de 2 px en todo control.

## Capturas

`audit/shot-<artboard>.jpg` (página completa), `audit/s0N-intro.png` (bloque «Por qué»), `audit/s0N-fNN.png` (cada marco de
escritorio, en el orden de la tabla) y `audit/s0N-phonesN.png` (cada fila de teléfonos).

## 04 · Barra conectada (L12)

Generador: `_src/d4.mjs` + `_src/build-04.mjs` (solo escribe 04; 01–03 no se regeneran). Comprobaciones y capturas:
`node design/public-board-chrome/_src/shoot-04.mjs` → `audit/04-checks.json`, `audit/04-*.png`, `audit/04-full.jpg`.
Referencias en vivo (2026-12-17): `audit/04-ref-marketing-1440.png`, `04-ref-marketing-footer.png`,
`04-ref-marketing-candidatos-1440.png`, `04-ref-vacantes-1440.png` (staging, 0 vacantes).
Fuentes: `marketing/src/components/{Header,MobileMenu,Footer}.astro`, `marketing/src/lib/nav.ts` (etiquetas, orden,
descripciones y columnas copiadas tal cual), `design/system.md` (tokens, Brand purple, «Presupuesto de color»).

| Comprobación | Resultado |
|---|---|
| URLs externas | 0 |
| Colores | 12 hex, todos tokens claro/oscuro; 5 OKLCH de tokens; `rgb(var(--overlay) / .06–.1)` = el fondo neutro del ítem actual del sitio; sin hex nuevos |
| Violeta | solo marca (wordmark), «Buscar», «Todas», «Ver vacante», paginador actual y «Ir al inicio» (todos ya existentes). Selector y «Crear cuenta» neutros. Sin cian (ningún mock de estado) |
| Degradados / animaciones | 5 (los del hero existente) / 0; ninguno nuevo |
| Fuentes | Geist, Geist Mono (como 01–03) |
| Script | parsea; 0 errores de consola |
| IDs duplicados · nombres accesibles · aria-controls/labelledby rotos | 0 · 0 · 0 |
| Texto prohibido («Vista de candidato», «estás viendo», «Tu empresa»…) | 0 |
| Desborde a 390 (9 teléfonos) | 0 |
| Objetivos < 44 px a 390 | solo el segmento de modalidad existente (87×38, igual que 01–03 y producción); nada nuevo |
| Escape | cierra el menú y devuelve el foco al botón |
| Selector estable | grupo de sesión de 372 px en los tres estados y al cargar: el selector no se mueve |
