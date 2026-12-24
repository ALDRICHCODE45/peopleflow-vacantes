# Notas crudas — auditoría «unslop» (2026-12-19)

Skill: `~/.agents/skills/unslop/SKILL.md` (Damir Sokolovsky, CC BY 4.0) + references signs.md, tokens.md, effects.md,
visuals.md, refs.md (rtl.md / cjk.md no aplican: interfaz en español, LTR, latín).

## Método

- Live (staging): marketing `/`, `/candidatos`, `/talento`, 404; app `/vacantes` (0 vacantes). 1440 y 390, claro y oscuro.
- Local: stack e2e a mano en puertos libres — mock Cognito :4511 (`COGNITO_MOCK_PORT`), fixture API :4510
  (`JOBS_FIXTURE_PORT`, `COGNITO_MOCK_ORIGIN`), `next dev` :3510 con las mismas env que `playwright.config.ts`
  (salvo origins). Alta real de candidata y de empresa por las pantallas (registro → código del mock → login →
  onboarding) con `scripts/signed-in.mjs`; sesiones solo en memoria (no se guardó storage state).
- La fixture solo sirve `/v2/jobs*`, `/v2/company-sites*`, `/v2/me`, `/me/company`, dashboard/job-drafts y el sitio
  de empleo. Casi todo el panel (candidato y empresa) se ve **en su estado de error/vacío**: el shell sí es real,
  el contenido con datos no. Para esas pantallas se usaron artboards de `design/` (render local, red bloqueada) y
  lectura de código.
- Crashes de Chromium por memoria del equipo (31 GB, 1 GB libre por otras sesiones) en `/empresa/talento`,
  `/empresa/mi-historial`, `/empresa/stakeholder/vacantes`, `/vacantes` con sesión de reclutador y 390/oscuro del
  editor del sitio. Esas quedan como solo-código.
- `.next/` de `frontend/` fue reescrito por `next dev` (dev build previo, ignorado por git).

## Scripts de la skill

- `scripts/snapshot.mjs` — leído completo. Hace `page.goto` a URLs remotas y `fetch` de hojas de estilo e imágenes
  (red) y escribe donde se le indique → **rechazado** (regla: solo análisis local sin red). Su paso (capturar la
  página viva) se hizo a mano con `scripts/shoot.mjs` propio.
- `scripts/story.mjs`, `scripts/story-path.mjs` — solo para el video «story»; no se pidió video → no se ejecutaron
  (no hacía falta leerlos para correrlos; no se corrieron).

## Medidas (probe/metrics)

- Fuentes: marketing Geist 15px/600 en nav; board Inter 15px/500/600 (`header nav a`). Ítem «Vacantes» x=558
  (marketing) vs x=563 (board). Radio ítem nav 12px vs 14px.
- H1: marketing 68px/650 ls -2.38px; board 64px/650 ls -2.24px.
- Pesos marketing home: 400×88, 600×68, 650×18, 700×30, 500×9.
- Uppercase/tracking: marketing `.eyebrow` 12px ls 0.28em (3.36px), footer 11px ls 2.2px, pills «Sistema A»
  11px ls 0.88px; board eyebrow «Bolsa de trabajo» ui-monospace 12px ls 3.36px.
- Animaciones infinitas: marketing `div.floaty stage-wrap pfFloaty`, `figure.pcard floaty pfFloaty` (home,
  candidatos, talento).
- `transition: all` en enlaces de nav de ambos sitios y en todo el sitio de empleo (Nexo).
- Sitio Nexo (marca naranja): enlaces de footer «Sitio web», «LinkedIn»… en `oklch(0.491 0.27 292.581)` (violeta
  PeopleFlow).
- Violetas: marketing `--pf-brand: 147 54 234` (#9336EA); app `--primary` oklch(0.491 0.27 292.58) ≈ #7008E7, dark
  oklch(0.432 0.232 292.76) ≈ #5D0EC0.
- Arbitrarios en TSX (131 archivos): text-[13px]×83, text-[15px]×58, leading-[18px]×36, text-[11px]×20,
  text-[12.5px]×13, text-[13.5px]×7, text-[14.5px]×4, text-[10px]×5.
- uppercase en 30 archivos TSX; font-semibold 377 usos; font-bold/extrabold 16.

## Lista de señales (paso 2 de la skill, una línea cada una)

Superficies y color
- Aurora / lavado radial violeta-rosa-azul detrás del hero de marketing (home, candidatos, talento, 404) — aprobado como «fuente de luz principal» (system.md Presupuesto de color 4).
- Side Rays violeta en /vacantes — aprobado (S10–S13).
- Glow coloreado en `--brand-header-shadow` y tarjetas «Siguiente paso»/«EmptySaved» (`0 10px 24px -18px primary 55%`).
- Panel FloatingLines (líneas neón) en login/registro/verificar/recuperar — aprobado (L11 en embedded-auth).
- Cian como CTA del flujo de candidato (login-screen.module.css:32-37) vs violeta en su panel.
- Dos violetas entre marketing (#9336EA) y app (#7008E7 / #5D0EC0 oscuro).
- Sidebar oscuro gris neutro vs página negro-violeta (deriva documentada en system.md).
- Morado repetido en /vacantes: iconos de filtros, «Todas», «Buscar», cada «Ver vacante», paginación.
- Violeta de PeopleFlow en enlaces del sitio de empleo de la empresa (naranja).
Tipo
- Eyebrows mono en mayúsculas con tracking ancho en todo marketing, auth, footer, tablas y fichas.
- Display 650 y mocks a 700; app con 600 por defecto en títulos.
- Escala con medios píxeles (12.5/13.5/14.5) y muchos tamaños.
- Dos familias entre sitios (Geist vs Inter) y dos monos (Geist Mono vs ui-monospace).
Iconos
- Cajitas de icono teñidas en cada fila (configuración, beneficios, editor, marketing «tonal»).
- Icono repetido (globo para «Remoto» y «Desde cualquier lugar»); icono por cada dato en «La vacante de un vistazo».
- «›» de texto vs flecha lucide; «↗» en navegación interna.
- Ola decorativa de iconos «Todos los perfiles cuentan».
Espaciado
- Tarjeta de vacante de ~440 px en escritorio.
- Bandas vacías de ~170 px entre secciones de marketing; banda blanca antes del CTA del sitio de empleo.
- Medios píxeles y `py-[3px]`, `h-[22px]`.
Copy
- «−68% tiempo por vacante», «100%», «1» sin fuente.
- «Screening con IA», «La IA filtra y ordena…» — no encontré IA en frontend/src.
- Saludos «Buenas noches, Laura», «Hola, Ximena».
- Tríadas con punto final («Publica. Recibe. Contrata.», «Explora. Postúlate. Avanza.»).
- Relleno: «Construye tu próxima oportunidad», «¿Te ves en este equipo?», «sin fricción», «Tu próximo capítulo».
- Errores con 2–3 frases y «Tus datos no cambiaron.» repetido por tarjeta.
- «0 vacantes con tu búsqueda» sin búsqueda.
Componentes
- 5 tarjetas KPI iguales con icono en /empresa/vacantes; racha con puntos y sparkline en dashboards (artboards).
- Botones píldora (18 px a 32–40 px de alto) en app vs 10 px en marketing.
- Mocks de marketing con barras esqueleto y círculos sin cara.
Landing
- Mismo hero en las 4 páginas: eyebrow + tríada + diagrama de nodos flotante + banda de 3 cifras.
- Hero de /talento: 2 botones + 2 chips + recuadro punteado.
- Cierre con eyebrow, h2, párrafo, 3 checks, tarjeta, pista de pasos, caja CTA con eyebrow y 2 botones, banda inferior.
Movimiento
- `pfFloaty` 7s infinito; `.lift:hover translateY(-4px)`.
- `transition-all` en Button/Badge/Progress y enlaces.
- Varias curvas (0.32,0.72,0,1), (0.45,1.005,0,1.005) con rebote, (0.22,1,0.36,1), ease-in-out.

## Veredicto de nivel (paso 3)

Slop ligero-medio en un producto ya diseñado (system.md riguroso, marca real). → **Modo pulido**: arreglar lo que
encontró la auditoría, dirección tomada de la marca existente, ideas grandes como sugerencias.
