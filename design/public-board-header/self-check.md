# Self-check · Bolsa pública sin barra lateral

Artboards generados por `_src/build.mjs` (`node design/public-board-header/_src/build.mjs`); edita el generador, no el HTML.
Fuentes leídas: `design/system.md` (tokens, Brand purple, Catalog filters, Radius, Shadows, tipografía Geist),
la sección «Presupuesto de color» de `/tmp/pf-marketing/design/system.md` (rama `feat/static-marketing-site`; esta
rama todavía no la tiene), `marketing/src/components/Header.astro`, `MobileMenu.astro`, `lib/nav.ts`, `styles/tokens.css`,
`frontend/src/components/candidate-dashboard/{candidate-sidebar,candidate-visitor,candidate-header,candidate-nav-user,vacancy-header}.tsx`,
`frontend/src/app/(candidato)/{layout,vacantes/layout}.tsx`, `features/jobs/components/{JobsNavigationIsland,JobsResults,PublicVacancyCard,PublicVacancyHeader,public-vacancy-layout}`.
Capturas del estado de hoy: `audit/current-visitor-1440-full.png`, `audit/current-visitor-390-full.png`, y el
encabezado del sitio en `audit/marketing-header-1440.png`.

## Lo que cubre cada artboard

| Marco | 01 | 02 | 03 |
|---|---|---|---|
| 1440 claro · empresa · resultados + pager | menú de cuenta abierto | popover «Vista de candidato» abierto | menú de cuenta abierto |
| 1440 claro · visitante · «Todavía no hay vacantes publicadas» | «Busca empleo ▾» abierto | cerrado | «Iniciar sesión ▾» abierto |
| 1440 oscuro · empresa · resultados (recortado) | insignia abierta | menú de cuenta abierto | cerrado |
| 1440 oscuro · visitante · vacío | «Ingresar ▾» abierto | cerrado | cerrado |
| 1440 claro · detalle /vacantes/[id] | visitante, ruta en el contenido | visitante, ruta en la barra | empresa, franja + ruta en el contenido |
| Estados de sesión | cargando · visitante · cuenta sin completar · empresa | igual | igual |
| 390 visitante | cerrado · menú abierto · vacío oscuro | cerrado · hoja abierta · vacío oscuro | cerrado · panel abierto · vacío oscuro |
| 390 empresa | cerrado · menú claro · menú oscuro | cerrado · hoja claro · hoja oscuro | cerrado · menú claro · cerrado oscuro |

El hero, la fila de filtros (modalidad + Ubicación, Condiciones, Salario, Tu perfil), las tarjetas (PublicVacancyCard),
el paginador y el StateCard vacío se reconstruyeron sin cambios. «Ir al inicio» lleva a peopleflow.tech (el `href` es
`#` en el artboard porque los artboards no enlazan fuera; está anotado en los marcos).

## Colores y fuentes (comparados con design/system.md)

- Hex usados: `#F7F5FB #1A1626 #FFFFFF #F1EEF7 #6B6480 #E4DFF0` (claro) y `#0C0912 #F6F2FF #15121F #171226 #A79FBF #262233` (oscuro):
  todos son tokens. OKLCH: `--primary` y `--primary-foreground` claro/oscuro, `--brand-decorative-strong` claro/oscuro. La escalera Brand purple se deriva con `color-mix` como en `globals.css`.
- `rgb(0 0 0 / .1)` = `shadow-sm`/`shadow-lg`; `/ .3` = scrim `bg-black/30`; `/ .55` y `/ .7` = sombras neutras de `MobileMenu` y de la cápsula del sitio (01, 03). Sombras del lienzo: `--foreground` al 45 %.
- Fuentes: `"Geist"` y `"Geist Mono"` con la pila de sistema de respaldo (sin descargas). La etiqueta «· VACANTES» de 01 usa Geist Mono 10 px como «· CON REGISTRO» en el sitio.
- Presupuesto de color: neutros teñidos en encabezados, insignia y franja; violeta solo en el logo y en la acción principal (01: «Crear cuenta» / «Volver a mi panel»; 02: «Crear cuenta»; 03: ninguno en el encabezado). Sin cian (no hay elemento «en vivo»). Sin degradados ni brillos nuevos: el único degradado es el hero que ya existe (Brand purple, regla 5). Sin animaciones salvo el giro de la flecha del menú, solo con `prefers-reduced-motion: no-preference`.

## UX (composition-and-feedback, adaptive-interfaces)

- Jerarquía: el encabezado no compite con el h1; el único sólido en 02 y 03 sigue siendo «Buscar» (más las tarjetas, como hoy).
- Estados: cargando (espacio reservado, `role="status"`), visitante, cuenta sin completar («Completa tu cuenta»), empresa. El candidato con sesión conserva su barra lateral.
- La insignia «Vista de candidato» es un botón que abre una nota (escritorio); en teléfono es texto y la explicación vive en el menú/hoja.
- Teléfono: nada se desborda a 390 px (comprobado en el DOM); controles del encabezado de 44 px; menús con cierre (×) y Escape regresa el foco al disparador.
- Foco: contorno 2 px `--brand-ring` con desfase 2 px en todo control.
- DOM revisado con Playwright: 0 ids duplicados, 0 enlaces o botones sin nombre, 0 referencias ARIA rotas. Único control bajo 44 px en teléfono: los segmentos de modalidad (38 px dentro de la pista de 44, igual que hoy).
- Sin etiquetas «ilustrativa / de ejemplo», sin URLs externas.

## Capturas

`audit/shot-<artboard>.png` (página completa) y por marco `audit/s0N-{a,b,c,d,e,st,ph1,ph2}.png`.
