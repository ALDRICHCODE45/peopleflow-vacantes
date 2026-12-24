# Auditoría UI/UX de PeopleFlow con la skill «unslop-anything»

> Diagnóstico del Dr. Unslopovich, en el formato de `reference/report.md` (puntuación, severidad, evidencia y arreglo), adaptado al español y a un responsable de producto.
> Fecha: 2026-12-19 · Repositorio: `/tmp/pf-audit2`, desacoplado en `origin/main` `acd3227f` · Solo es una auditoría: no se cambió código de la app.
> Carpeta de evidencia: `design/ui-audit/unslop-anything/`, con `shots/` (capturas), `data/` (salida del detector, del DOM probe, de foco, de interacción y de rendimiento) y `scripts/` (los scripts de Playwright que usé).

---

## 1. Resumen

**Veredicto:** La landing promete una IA y un «−68 %» que el código no tiene. La barra de guardado tapa el campo que estás llenando. El anillo de foco gris casi no se ve. Y el panel repite en tarjetas los mismos números que ya muestran sus pestañas.

- **Stack:** Next.js 15 + React 19 + Tailwind v4 + shadcn (`base-rhea`) en `frontend/` (bolsa pública, auth, panel de empresa, espacio del candidato y sitio de empleo); Astro en `marketing/`. Es web, en escritorio y celular, con tema claro y oscuro.
- **Revisado:** sitio de marketing (`/`, `/candidatos`, `/talento`, 404) y bolsa en vivo en staging. Con el stack e2e local: bolsa con datos de fixture, detalle, postulación, auth, sitio de empleo, panel de empresa y área del candidato. Tareas principales: (1) que un candidato encuentre una vacante y se postule; (2) que un reclutador publique una vacante y siga a sus candidatos.
- **Perfil de la skill:** «Web app with source» para `frontend/` y «Live site» para el marketing. Son dos alcances distintos; los puntúo juntos solo porque el encargo pide un único reporte.

**Puntuación: 15/24, «Admitted» (hay trabajo significativo).**

| Dimensión | Nota | Por qué (el peor hallazgo o lo que se ganó la nota) |
|---|---|---|
| Ruta de la tarea | 3 | La bolsa y la postulación son directas, con filtros en la URL y «atrás» que funciona. Resta la barra fija que tapa el campo con foco en «Nueva vacante» (A3) y que las tarjetas de estadísticas empujan la lista fuera de la primera pantalla en celular (M1). |
| Veracidad | 2 | El marketing afirma «Screening con IA y scoring automático» y «−68 % tiempo por vacante» sin respaldo (A1, A2). Además, un 404 del API se muestra como «No perteneces a esta empresa» (M3). |
| Ajuste a la web | 3 | Se usan botones y enlaces reales, los filtros viven en la URL, el zoom está activo y no hay scroll lateral a 320 px ni con zoom al 200 %. Resta un h1 duplicado en el panel y el foco inconsistente entre dos headers que deberían ser idénticos. |
| Estados | 3 | Los estados vacíos, de error y de carga están diseñados casi en todas partes, con «Reintentar» (lo vi). Restan la plantilla gramatical «No pudimos cargar resumen» y el «Tus datos no cambiaron» en lecturas. |
| Accesibilidad | 2 | El anillo de foco `ring-ring/50` en gris tiene un contraste de ~1.5:1 (A4) y una barra fija tapa el campo enfocado (A3). |
| Especificidad | 2 | El marketing es la plantilla generada de 2025: eyebrow mono con tracking, eslogan en staccato con una palabra en violeta, franja de estadísticas, diagrama abstracto y bento. El panel combina el look de shadcn sin tocar con eslóganes («Cada persona, una posibilidad…»). |

**Rendimiento: no perfilado.** Señales indicativas (headless, sin throttling, una muestra, `data/perf-live.json`): `/vacantes` en staging transfiere **489 KB de JS** en **54 peticiones**; las páginas con hit de CDN tienen un TTFB de 30–60 ms y CLS 0. Las rutas sin caché tardaron **7.8–8.4 s** en la primera visita fría (`/candidato/login` a 390 y el detalle 404), lo que coincide con el arranque en frío de Amplify que ya está documentado en L14.

### Qué vi y qué solo leí

| Superficie | Cómo | Notas |
|---|---|---|
| Marketing `/`, `/candidatos`, `/talento`, 404 | **VISTO** en vivo (staging), a 1440 y 390, claro y oscuro | Corrí el DOM probe y recorrí el foco con el teclado |
| Bolsa `/vacantes` (vacía) y detalle 404 | **VISTO** en vivo | Staging tiene 0 vacantes |
| Bolsa con datos, detalle, `/postular` como visitante, `/vacante-no-encontrada`, sitio `/empresas/nexo-labs`, registro y recuperación | **VISTO** en el stack e2e local con fixtures | Datos de fixture (la descripción con `<script>` es intencional del fixture) |
| Auth: login de candidato y de empresa, registro, onboarding de empresa | **VISTO** (en vivo y local) | Probé errores de formulario y el autocompletado |
| Candidato: dashboard, postulaciones, guardadas, perfil, CVs | **VISTO SOLO EN ESTADO DE ERROR**: el fixture no sirve endpoints de candidato a sesiones de la Cognito simulada | Juzgué el contenido con el artboard `design/candidate-dashboard-modern/04` y `candidate-saved-modern/02` (pueden estar desactualizados) y con el código |
| Candidato: configuración, notificaciones y `/postular` con sesión | **VISTO** | `/postular` mostró «Esta vacante ya no está disponible» porque el fixture no tiene el formulario |
| Empresa: vacantes (con datos), nueva vacante (formulario completo), configuración, sitio de empleo (editor), notificaciones | **VISTO** | |
| Empresa: dashboard, métricas, reclutadores, pipeline, configuración de la vacante, documentos, talento, equipo, auditoría, mi historial | **VISTO SOLO EN ESTADO DE ERROR O VACÍO**: el fixture no tiene esas rutas para esta sesión | Contenido juzgado con los artboards `dashboard-redesign/07` y `09` y con el código |
| Comparar, detalle de métricas, invitaciones, stakeholder, evaluaciones psicométricas | **SOLO CÓDIGO / NO REVISADO** | Ver «No revisado» |

---

## 2. Hallazgos por categoría

Formato de cada hallazgo: **ruta**, problema, evidencia, **severidad** y arreglo. Para dar la severidad crucé la escala de la skill con la de este reporte: *Critical* = alta, *Noticeable* = media, *Minor* = baja. «Preguntar antes» son cambios de identidad visual o de navegación, y los decide el producto.

### 2.1 Veracidad (números, etiquetas y promesas)

**A1. El marketing promete «Screening con IA y scoring automático», y eso no existe en el código. Severidad: alta.**
- Ruta: `staging.peopleflow.tech/` (home de empresas).
- Evidencia: aparece en `marketing/src/pages/index.astro:22` (meta description), en `:29` (nodo «IA + filtros»), en `:71` («Screening con IA y scoring.»), en `:97-98` (candidatos de mock con «Screening con IA» 92 % y 87 %), en `marketing/src/components/home/TwoSystems.astro:22,24` y en `ValueProps.astro:63-64` («La IA filtra y ordena los mejores perfiles»). El backend (`backend/internal/features/`: applications, candidates, jobs, metrics, psychometrics…) no tiene ninguna dependencia ni integración de IA o LLM; el único «scoring» real es el psicométrico. Captura: `shots/mkt-home-1440-light.png`.
- Arreglo: hasta que exista, describe lo que sí hay: «Preguntas de filtro», «Evaluación psicométrica con resultados comparables» y «Pipeline por etapas». Quita los porcentajes de los mocks de candidatos o márcalos como ejemplo. Si la IA está en camino, lo honesto es «Próximamente», fuera del hero.

**A2. «−68 % tiempo por vacante» es una cifra inventada. «100 % / 1» son relleno con forma de dato. Severidad: alta.**
- Ruta: home de marketing, franja de estadísticas bajo el hero.
- Evidencia: `marketing/src/pages/index.astro:54-56`. El detector lo marcó: `invented-stat src/pages/index.astro:54 { value: '−68%', label: 'tiempo por vacante' }`. No hay fuente ni medición en el repo.
- Arreglo: borra la franja. Solo vuelve con un dato medido y con su fuente («Medido en N empresas, sep–nov 2026»). En `/candidatos` la «franja de estadísticas» repite el eslogan («Explora / Postúlate / Avanza»); también conviene quitarla.

**M3. Un 404 del API se presenta como un hecho sobre la identidad del usuario. Severidad: media.**
- Rutas: `/empresa/equipo` y `/empresa/dashboard`.
- Evidencia: en `features/employer-team/actions.ts:16`, cualquier `status === 404` se convierte en `"not_member"`, y eso pinta «No perteneces a esta empresa» (`team-page.tsx:26`). En `features/employer-dashboard/workspace.tsx:55,73-77`, un `not_found` de métricas pinta «No tienes acceso al dashboard. Usa una cuenta con membresía activa». Lo vi con una dueña recién creada: `shots/emp-equipo-1440-light.png` y `shots/emp-dashboard-1440-light.png` (allí el 404 viene del fixture, pero el mapeo es del producto).
- Arreglo: muestra el texto de membresía solo cuando el API devuelva un código explícito (`code: "not_member"` o `forbidden`). Un 404 sin código es «No pudimos cargar el equipo» con «Reintentar». Verifica el contrato con backend.

**M7. «0 vacantes con tu búsqueda» aparece sin que nadie haya buscado nada. Severidad: media.**
- Ruta: `app.staging.peopleflow.tech/vacantes` (en vivo, catálogo vacío).
- Evidencia: `features/jobs/components/JobsNavigationIsland.tsx:174` usa siempre el sustantivo «con tu búsqueda». Captura: `shots/live-vacantes-1440-light.png`.
- Arreglo: sin búsqueda ni filtros, el texto debe ser «N vacantes publicadas» (o nada, ya que la tarjeta vacía lo dice). «con tu búsqueda» solo va cuando hay `q` o filtros.

### 2.2 Fricción en la tarea

**A3. La barra fija «Cambios sin guardar · Guardar borrador · Publicar vacante» tapa el campo enfocado. Severidad: alta (en la lista de «high on sight» de la skill).**
- Ruta: `/empresa/vacantes/borradores/nuevo` (y la edición), en celular a 390 × 844.
- Evidencia: `scripts/obscured.mjs` recorrió el formulario con Tab: **4 paradas tapadas** por `[data-pf-draft-save-bar] FOOTER.sticky` (el primer caso es «Título», a y = 774). Captura: `shots/int-borrador-390-foco-1.png`. El código está en `features/jobs/drafts/ui/local-draft-form.tsx:969` y `drafts/reopen/draft-edit-loader.tsx:44` (`sticky bottom-4`).
- Arreglo: agrega `scroll-padding-bottom` al contenedor que hace scroll, igual a la altura de la barra (≈ 7 rem), y en `focusin` llama a `el.scrollIntoView({ block: "nearest" })`. En teléfonos, también se puede ocultar la barra mientras hay un campo de texto enfocado (el teclado ya ocupa ese espacio).

**M1. En «Tus vacantes», cinco tarjetas de estadísticas repiten los conteos de las pestañas y, en celular, empujan la lista debajo del pliegue. Severidad: media.**
- Ruta: `/empresa/vacantes`.
- Evidencia: `features/employer-vacancies/vacancy-portfolio.tsx:186-192` (tarjetas Activas, Borradores, Pausadas, Candidatos en proceso y Cerradas), y justo debajo las pestañas «Todas 2 · Borradores 0 · Activas 1 · Pausadas 1 · Cerradas 0» (`:35`). A 390 las cinco tarjetas llenan la primera pantalla y la primera vacante aparece hasta el segundo scroll: `shots/emp-vacantes-390-light.png` y `-dark.png`. Es el tell «una fila de estadísticas arriba de cada pantalla principal» y además duplica indicadores (`design/system.md` «Catalog filters» regla 3: un control por superficie).
- Arreglo: quita las tarjetas y deja las pestañas con conteo como único indicador. Si «Candidatos en proceso» importa, que sea una línea de resumen bajo el título («**10** candidatos en proceso en 2 vacantes»), como el patrón de encabezado del espacio del candidato.

**M2. «Métricas», «Auditoría» y el nombre del usuario aparecen tarde en el sidebar. Severidad: media.**
- Rutas: todas las del panel de empresa.
- Evidencia: en `components/company-dashboard/app-sidebar.tsx:185-190`, «Métricas» y «Auditoría» se agregan cuando la membresía resuelve en el cliente, y mientras tanto el usuario se muestra como «Mi cuenta». Captura del estado intermedio: `shots/emp-sitio-1440-light.png` (sidebar sin Métricas ni Auditoría, «Mi cuenta» y spinner). Es el tell de controles que «se mueven o desaparecen»: la navegación crece después de pintarse.
- Arreglo: resuelve el rol en el servidor (el layout del panel ya está tras la sesión) o reserva las filas con un esqueleto del mismo alto. Nunca insertes ítems de navegación después de pintar.

**M9 (preguntar antes). En escritorio, la tarjeta de vacante mide ~420 px y solo caben ~2 resultados por pantalla. Severidad: media.**
- Ruta: `/vacantes` a 1440.
- Evidencia: `shots/loc-vacantes-1440-light.png`. La tarjeta tiene 7 filas (identidad, 5 metadatos, extracto, tipo, habilidades, beneficios y un pie con salario, CTA, guardar y «2 preguntas de filtro»). En celular ya se aprobó la tarjeta compacta (L27), pero el usuario dijo de la tarjeta de escritorio «lo único que me gusta, son las cards» (S5).
- Arreglo propuesto: una variante densa para escritorio (título, empresa, ubicación · modalidad, salario y CTA en dos filas) con el detalle en hover o en la ficha. «2 preguntas de filtro» es jerga de reclutador; para el candidato sería «Te haremos 2 preguntas». Requiere decisión del producto.

### 2.3 Accesibilidad y teclado

**A4. El anillo de foco gris `ring-ring/50` tiene un contraste de ~1.5:1 y no coincide con el violeta del resto. Severidad: alta.**
- Rutas: header de la bolsa (logo, «Para empresas», «Busca empleo», «Vacantes», «Ingresar», tema), buscador, «Buscar», «Ver vacante», guardar, paginación y todos los `Button` e `Input` del panel.
- Evidencia: `scripts/focus.mjs` en `/vacantes` (20 paradas de Tab, `data/focus-board.json`). Los filtros, el combobox y el título de la tarjeta usan un outline sólido violeta de 2 px. Los botones, los enlaces del header y los campos solo muestran un halo gris claro (oklch .708 al 50 % sobre `#F7F5FB` ≈ 1.5:1). Recortes en `shots/focus-board-02…18.png`. El header de marketing, que S6 exige idéntico, sí usa el violeta en las 10 paradas (`data/focus-mkt.json`). Código: `components/public-board/board-header.tsx:173-196`, `components/ui/button.tsx:6` y el token `--ring: oklch(0.708 0 0)`.
- Arreglo: aplica la regla 6 de «Brand purple» de `design/system.md`: `outline: 2px solid var(--brand-ring); outline-offset: 2px` en `button.tsx`, `input.tsx`, `select.tsx` y el header de la bolsa (o apunta `--ring` a `--primary-text` y revisa cada uso). Objetivo: ≥ 3:1 en claro y oscuro.

**M10. Hay dos `h1` por página en el panel. Severidad: baja.**
- Rutas: `/empresa/talento` («Base de talento» + «Candidatos de mi organización») y `/empresa/vacantes/borradores/nuevo` («Nuevo borrador» + «Construye tu próxima oportunidad»).
- Evidencia: el migaja del topbar es un `<h1>` en `components/company-dashboard/site-header.tsx:80` y `components/candidate-dashboard/candidate-header.tsx:30`. Salida de `scripts/h1.mjs`.
- Arreglo: que la migaja sea `<p aria-current="page">` y que el único `h1` sea el título de la página.

**B4. El correo del usuario en el sidebar se corta y no hay manera de leerlo completo. Severidad: baja.**
- Evidencia: el DOM probe marcó `clipped` en todas las páginas del panel a 1440 (`diego.…@e2e.peopleflow.test`). Código: `components/company-dashboard/nav-user.tsx:131` (`truncate` sin `title`).
- Arreglo: agrega `title={user.email}` o muestra el correo completo dentro del menú de cuenta.

**B9. La migaja se corta en celular («Detalle de la vacante», «Postulación»). Severidad: baja.**
- Evidencia: DOM probe, `clipped` en `loc-vacante-detalle@390` y `loc-postular-visitante@390`.
- Arreglo: a 390 muestra solo «← Vacantes»; el resto ya lo dice el título.

**B6. Hay errores de consola que rompen la hidratación. Severidad: baja.**
- `/empresa/auditoria` tiene un `<div>` dentro de un `<p>` (error de hidratación de React) y `/candidato/perfil` tiene claves React duplicadas (`data/probe-emp-2.json` y `probe-candidate.json`, `consoleErrors`).
- Arreglo: cambia el `<p>` contenedor por `<div>` y usa claves estables.

### 2.4 Estados y texto

**M6. El panel tiene eslóganes y subtítulos de relleno. Severidad: media.**
- Evidencia: «Cada persona, una posibilidad. Todo tu talento, en un solo lugar.» bajo el eyebrow «• TU RED DE TALENTO» (`features/org-candidates/summary/summary-band.tsx:35`); «Construye tu próxima oportunidad» / «Una buena contratación empieza con una vacante clara. Dale forma a la tuya.» (`features/jobs/drafts/ui/draft-editor-shell.tsx:87-90`), más un subtítulo bajo cada sección del formulario («Los detalles que dan forma a tu próxima contratación.»). Capturas: `shots/emp-talento-1440-light.png` y `shots/emp-nueva-1440-light.png`. El DOM probe marcó el eslogan de talento.
- Arreglo: títulos que nombren la cosa («Nueva vacante», «Base de talento») y sin subtítulos que repitan el título. En una herramienta de uso diario, el espacio es para los datos.

**B1. Hay mensajes armados por plantilla con errores de gramática. Severidad: baja.**
- Evidencia: «No pudimos cargar resumen», «No pudimos calcular resumen. Nada cambió; puedes volver a intentarlo.» (`features/company-metrics/section.tsx:43`, con `title.toLowerCase()`, y `failure.ts:57`). Captura: `shots/emp-metricas-1440-light.png`.
- Arreglo: un mensaje escrito por sección («No pudimos cargar el resumen»), sin `toLowerCase()` sobre títulos.

**B2. «Tus datos no cambiaron» aparece en fallas de lectura. Severidad: baja.**
- Evidencia: 11 archivos lo usan («Tus datos no cambiaron», «Tus guardadas no cambiaron», «Nada cambió en la vacante»…). En una carga fallida (dashboard del candidato, `shots/cand-dashboard-1440-light.png`) no había nada que pudiera cambiar, y la frase genera dudas en lugar de calmar.
- Arreglo: úsala solo en fallas de escritura (guardar, publicar, mover). En lecturas, la causa y «Reintentar» bastan.

**B3. El subtítulo de la bolsa narra la interfaz. Severidad: baja.**
- «Busca por puesto y lugar; afina con los filtros de abajo.» (`JobsNavigationIsland.tsx:194`). Es el tell `narrated-ui`.
- Arreglo: di qué hay («Vacantes de empresas en México, con salario visible»), o nada.

**B10. Cuando hay error, el bento del candidato deja huecos. Severidad: baja.**
- Evidencia: `shots/cand-dashboard-1440-light.png`. «Postulaciones recientes» conserva su alto de 2 filas aunque solo muestra una línea de error, y queda un bloque blanco grande.
- Arreglo: en error, la tarjeta toma la altura de su contenido (`row-span` solo con datos).

**M8. El detalle de vacante repite los mismos datos 3 o 4 veces. Severidad: media.**
- Ruta: `/vacantes/[id]`.
- Evidencia: `shots/loc-vacante-detalle-1440-light.png`. La modalidad aparece en el chip del encabezado, en «La vacante de un vistazo» (Modalidad + Alcance remoto), en la tarjeta lateral («Acme · Remoto») y en la barra fija del celular. «Sobre Acme» se usa como título aunque no hay descripción de la empresa: solo debajo viene «Más vacantes de Acme» (`features/jobs/related/ui.tsx:40-44`).
- Arreglo: quita los chips del encabezado que repite la cuadrícula. Si `description` está vacío, la tarjeta se titula «Más vacantes de Acme».

### 2.5 Se ve generado (especificidad)

**M5 (preguntar antes). Las tres páginas de marketing comparten el mismo esqueleto de plantilla. Severidad: media.**
- Evidencia (captura y detector):
  - Eyebrow mono con tracking en cada sección: «ECOSISTEMA DE RECLUTAMIENTO», «UN ECOSISTEMA, DOS SISTEMAS», «EL PRODUCTO», «TU SIGUIENTE PASO», «SISTEMA A/B», «FLUYE A», «EN TIEMPO REAL» (7 hits de `tracked-caps-label`).
  - Eslogan en staccato con una palabra en violeta: «Publica. Recibe. **Contrata.**» (`index.astro:44`) y «Explora. Postúlate. **Avanza.**» (`candidatos.astro:44`), los dos con `staccato-slogan`.
  - Franja de 3 «estadísticas».
  - Un diagrama abstracto de nodos en lugar del producto.
  - Un «Tu tablero, en acción» dibujado a mano (ventana falsa con tres puntos).
  - Tarjetas bento con ícono, título de dos palabras y una frase.
  - Capturas: `shots/mkt-home-1440-light.png`, `mkt-candidatos-1440-light.png` y `mkt-talento-1440-dark.png`.
  - Prueba del logo tapado: estas páginas podrían ser de cualquier SaaS de reclutamiento.
- Arreglo propuesto: muestra el producto real. La bolsa con vacantes reales y el pipeline existen, así que van capturas o grabaciones reales en lugar del mock. Un solo eyebrow por página como máximo, quitar la franja de estadísticas y dejar un eslogan que diga algo propio («Tu vacante en la bolsa y tus candidatos en tu pipeline, sin copiar y pegar»). Cambia la identidad visual aprobada en `static-marketing-site.md`, así que requiere decisión.

**M12 (preguntar antes). Los dashboards abren con saludo, fecha y tarjetas KPI; el del candidato tiene «Racha» (🔥) y «Avanzaron» (✨). Severidad: media.**
- Evidencia: «Buenas noches, Mariana» (`shots/emp-dashboard-1440-light.png`) y «Hola, Diego» (`features/candidate/dashboard/workspace.tsx:20`, detector `welcome-back`); `features/candidate/dashboard/charts.tsx:169,181` (`Flame`, `Sparkles`, detector `sparkle-icon`). Artboards aprobados: `shots/art-cand-dashboard-1440-light.png` y `art-emp-dashboard-1440-light.png`.
- Arreglo propuesto: que el título sea la tarea («Tus vacantes hoy», «Tu búsqueda») y que la fecha se quede en la línea de resumen. Para alguien que busca trabajo, una «racha» es gamificación con el desempleo; cámbiala por «Semanas activas», o quítala, con un ícono neutro. Es diseño aprobado (`design/system.md` «Espacio del candidato»), así que requiere decisión.

**M6b. El look de shadcn sin tocar en Configuración. Severidad: baja.**
- Cada fila de ajustes lleva un ícono en un cuadro teñido (Base de talento, Equipo, Sitio, Apariencia, Notificaciones). Captura: `shots/emp-configuracion-1440-light.png`. Es el tell `icon-tile`.
- Arreglo: un ícono de 16 px en `--muted-foreground` sin cuadro, o ninguno. Los títulos ya distinguen las filas.

**B7 / B8. Tells menores.** Severidad: baja.
- Las cifras del sitio de empleo cuentan desde cero al aparecer (`features/company-site/public/site-blocks-v2.tsx:237-246`, `count-up`): muéstralas fijas.
- El ícono de respaldo para beneficios es `Sparkles` (`features/jobs/components/JobDetailView.tsx:75-76`): usa un ícono neutro como `Gift` o `CircleCheck`.

**B11. La vista previa del editor del sitio se ve mal a 390.** Severidad: baja.
- Con la escala al 86 %, los espacios entre palabras se colapsan («Vervacantes», «Conocela empresa»): `shots/emp-sitio-390-light.png`.
- Arreglo: escala con `zoom` o con un iframe al ancho real, no con `transform: scale` sobre texto.

### 2.6 Coherencia de marca

**M4 (preguntar antes). El login y el registro de candidato usan cian; todo lo demás del candidato es violeta. Severidad: media.**
- Evidencia: `components/auth/login-screen.module.css:33-36` (`--pf-login-cta-bg: #22d3ee`, enlaces `#0e7490`). Captura: `shots/live-candidato-login-1440-light.png`. El cian viene del prototipo de candidato de noviembre (`odd/tasks/candidate-dashboard-prototype.md`). Después, el espacio del candidato pasó a violeta («Espacio del candidato» y «Brand purple»), y el presupuesto de color reserva el cian para «actual / en vivo».
- Arreglo propuesto: CTA y enlaces del login de candidato en `--brand-solid` / `--primary-text`, igual que el de empresa. La pantalla de auth también ocupa media página con una onda abstracta; si se quiere un lado visual, que muestre el producto (por ejemplo, una tarjeta de vacante real).

**B5. El nombre accesible del botón de tema no coincide entre los sitios.** Severidad: baja.
- La app dice «Cambiar tema» y marketing dice «Cambiar a modo oscuro» (`data/focus-board.json` y `data/focus-mkt.json`). S9 pidió paridad.
- Arreglo: el mismo patrón en ambos («Cambiar tema: sistema / claro / oscuro»).

### 2.7 Rendimiento (no perfilado; son pistas)

**M11. El JS de la bolsa pública es pesado y la primera visita en frío es lenta. Severidad: media (sospechado).**
- Evidencia (`data/perf-live.json`, una muestra headless sin throttling): `/vacantes` transfiere 489 KB de JS en 54 peticiones (login: 208–218 KB). Las rutas sin caché del CDN tardaron 7.8 s y 8.4 s en la primera visita (`data/probe-live.json`: `live-candidato-login@390`, `live-vacante-404@1440`). Con hit de CDN, el TTFB es de 30–60 ms y el CLS 0.
- Arreglo: corre Lighthouse en el build de producción con el perfil móvil (4× CPU, 4G) antes de decidir. Primero revisa el bundle de `/vacantes` (`next build` y el análisis de chunks): el efecto WebGL (`ogl`) debe cargarse con `dynamic(() => import(...), { ssr: false })` después del LCP, y las islas de filtros no deberían bloquear el primer render.

---

## 3. Top-15 priorizado

Ordené primero lo que bloquea o miente, luego lo que frena y al final lo visual.

| # | Hallazgo | Severidad | Ruta | Arreglo en una línea |
|---|---|---|---|---|
| 1 | A1 «Screening con IA» sin IA en el producto | alta | marketing `/` | Describir lo que existe (filtro + psicometría) o «Próximamente» |
| 2 | A2 «−68 % tiempo por vacante» inventado | alta | marketing `/` | Quitar la franja de estadísticas |
| 3 | A3 La barra de guardado tapa el campo enfocado | alta | `/empresa/vacantes/borradores/*` | `scroll-padding-bottom` + `scrollIntoView` al enfocar |
| 4 | A4 Anillo de foco gris ~1.5:1 e inconsistente | alta | bolsa + panel | `outline 2px var(--brand-ring)` en Button, Input y header |
| 5 | M3 Un 404 se muestra como «No perteneces» / «No tienes acceso» | media | `/empresa/equipo`, `/empresa/dashboard` | Texto de membresía solo con un código explícito del API |
| 6 | M1 Las tarjetas de estadísticas duplican las pestañas y esconden la lista en celular | media | `/empresa/vacantes` | Quitar las tarjetas y dejar una línea de resumen |
| 7 | M2 Métricas y Auditoría aparecen tarde en el sidebar | media | todo el panel | Resolver el rol en el servidor o reservar las filas |
| 8 | M7 «0 vacantes con tu búsqueda» sin búsqueda | media | `/vacantes` | Texto según haya búsqueda o no |
| 9 | M11 489 KB de JS en la bolsa y primera visita fría de 8 s | media | `/vacantes`, auth | Lighthouse móvil; cargar WebGL de forma diferida |
| 10 | M8 El detalle repite datos y «Sobre Acme» no tiene contenido | media | `/vacantes/[id]` | Quitar repeticiones y renombrar la tarjeta |
| 11 | M6 Eslóganes y subtítulos de relleno en el panel | media | talento, nueva vacante | Títulos con el sustantivo y sin subtítulos |
| 12 | M5 La plantilla de marketing se ve generada | media (preguntar) | `/`, `/candidatos`, `/talento` | Producto real, un eyebrow por página como máximo, sin staccato |
| 13 | M4 Cian en el auth de candidato frente al violeta del producto | media (preguntar) | `/candidato/login`, registro | Usar las variables de «Brand purple» |
| 14 | M10 Dos `h1` por página en el panel | baja | panel | La migaja como `<p aria-current>` |
| 15 | B1 + B2 Plantillas «No pudimos cargar resumen» y «Tus datos no cambiaron» en lecturas | baja | métricas, candidato | Mensajes escritos a mano; la tranquilidad solo en escrituras |

---

## 4. Preguntar antes / Aceptado (decisiones del producto que respeté)

**Preguntar antes** (cambian la identidad o una decisión aprobada): M4 (cian en el auth de candidato), M5 (plantilla de marketing), M9 (tarjeta de escritorio), M12 (saludos, «Racha» y KPI hero en los dashboards).

**Aceptado** (tells que la skill marcaría, pero que el usuario aprobó explícitamente; no los cuento como hallazgos):
- Hero de `/vacantes` con eyebrow mono «BOLSA DE TRABAJO», «trabajo.» en violeta (`accent-word`) y Side Rays: aprobado en S10, L22–L23, S12 y S13.
- Inter como única fuente de la app (`default-font`): está documentado en `design/system.md` «Typography».
- Superficie oscura (hero KPI) una vez por pantalla: «Superficie oscura (hero)» en `design/system.md`.
- Header conectado igual al de marketing y footer de marketing bajo la bolsa: S6, S8 y L14.
- Botón «≡ Menú» sin borde: L32.

**Hits del detector que revisé y descarté** (son falsos positivos en contexto):
- `focus-removed`: 35 hits. La mayoría son `outline-none` en encabezados con `tabIndex={-1}` que solo reciben foco programático, y en `main`.
- `clickable-div`: 11 hits. Son `stopPropagation` en celdas o tarjetas con un botón real adentro.
- `img-no-alt`: 2 hits, dentro de datos de prueba.
- `icon-tile`: 25 hits. Casi todos son botones del header, salvo Configuración (M6b).
- `status-dot`: 75 hits. Son `Badge dot` con texto, que cumplen la regla «Never status by colour alone».

---

## 5. Lo que ya está bien (y hay que conservar)

- **La postulación nunca pierde la vacante.** El gate «Crea tu perfil para postularte» tiene un texto claro y te regresa a `/postular` (S5); lo vi como visitante, con «Sesión requerida» y la tarjeta de la vacante al lado (`shots/loc-postular-visitante-1440-light.png`).
- **Filtros en la URL.** Elegir «Remoto» lleva a `?work_mode=remote` y el botón «atrás» vuelve a `/vacantes` (`data/interact.json`). Los paneles de filtro abren con Enter, cierran con Escape y devuelven el foco al disparador.
- **Sin scroll lateral** a 320 px ni con zoom al 200 % en bolsa, detalle y login (`overflow = 0`). Hay un enlace «Ir al contenido» y el zoom no está bloqueado.
- **Formularios de auth correctos:** `type="email"`, `autocomplete="username"` / `current-password`, error genérico «Correo o contraseña incorrectos.» y el correo se conserva después del error (`shots/int-login-error-1440.png`).
- **Estados de error honestos y recuperables** en casi todo el producto: los vi en el candidato, en el panel y en la evaluación («Esta evaluación no está disponible… Puedes cerrar esta página»). Ninguna falla se presenta como lista vacía.
- **Menú de celular** a pantalla completa con bloqueo de scroll, Escape y foco devuelto a «Menú». La barra fija «salario + Postularme» en el detalle a 390 está bien resuelta (`shots/int-detalle-390-scrolled.png`).
- **Contraste:** el DOM probe no encontró fallas de contraste en las páginas públicas (`contrastFail=0`). Las variables del sitio de empleo calculan AA por empresa.
- **Caché del CDN** en la bolsa: TTFB de 30–60 ms y CLS 0.
- **El foco del sitio de marketing** es violeta, sólido y consistente en todas las paradas.

---

## 6. No revisado

- **El contenido real del espacio del candidato** (dashboard, postulaciones, guardadas, perfil, CVs y el asistente de postulación con CV y preguntas). El fixture e2e no sirve esos endpoints a una sesión de la Cognito simulada, así que solo vi estados de error. El contenido se juzgó con artboards (pueden estar desactualizados) y con código.
- **El contenido del panel de empresa** (dashboard, métricas, reclutadores, pipeline y su tablero kanban, configuración de la vacante, documentos, talento, equipo, auditoría y mi historial): solo vi estados de error o vacíos por la misma razón. Tampoco revisé comparar candidatos, detalle de métricas, invitaciones, la vista de stakeholder ni las evaluaciones psicométricas.
- **Lector de pantalla:** no lo corrí. Solo medí nombres accesibles con el DOM probe.
- **Tamaño de texto máximo:** no lo revisé. El zoom al 200 % y los 320 px solo los revisé en bolsa, detalle y login.
- **Anchos de 768 y 1920:** no los capturé. Usé 1440 y 390 (y 320 / 720@2x para reflow).
- **Rendimiento: no perfilado.** No corrí Lighthouse, no hubo throttling ni datos de campo; las cifras son indicativas.
- **El sitio de Talento** (`talento.staging.peopleflow.tech`) y sus promesas («Leemos tu CV por ti») quedan fuera de este repo y no las verifiqué.
- **Correos y notificaciones** no los revisé.
- **No guardé la «visita»** en `.unslop-anything/visits/`. Hacerlo implicaba escribir fuera de la carpeta permitida; este reporte la reemplaza.
- **Scripts de la skill:** corrí `detect.js` (`--json`) y `dom-probe.js`; no corrí `record.js` (es para `treat`) ni `hook.js` (instala hooks), y no usé `npx`.
- **El overlay «N» de Next dev** aparece en las capturas locales: es un artefacto del modo dev, no del producto.
