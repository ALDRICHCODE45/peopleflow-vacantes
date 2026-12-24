# Auditoría de UI/UX de PeopleFlow — resumen combinado (2026-12-19)

Pedido: «quiero que descargues las skills "Unslop" y "Unslop anything", analizes toda la ui/ux de la aplicacion con esas
dos skills y hagas un reporte sobre todo lo que se debe mejorar/cambiar de la ui».

Dos auditorías independientes sobre `main` (acd3227f), sin cambios en la app:

| Skill | Enfoque | Reporte | Veredicto |
|---|---|---|---|
| **unslop** (heydamir) | Cómo se ve: espaciado, color, íconos, copy, tipografía, layout, detalles, visuales, movimiento | [`unslop/report.md`](unslop/report.md) (125 capturas) | Rastro de «hecho por IA» leve a medio: **pulir, no rediseñar** |
| **unslop-anything** (erkamyaman) | Cómo funciona: tareas, verdad, estados, accesibilidad, celular, rendimiento | [`unslop-anything/report.md`](unslop-anything/report.md) (172 capturas) | **15/24 «Admitted»**: hay trabajo importante. Tarea 3 · Verdad 2 · Celular 3 · Estados 3 · Acceso 2 · Especificidad 2 (0–4) |

**Cobertura.** Sitio de marketing, bolsa (lista, detalle y postulación), login y registro, onboarding y sitio público
de empresa: **vistos** en escritorio y celular. Panel de empresa y área de candidato: la mayoría se vieron **solo en
estado de error o vacío** (los datos de prueba no cubren esas pantallas), así que su contenido se juzgó por código y
artboards. Sin revisar: comparar candidatos, métricas de detalle, invitaciones, vista de stakeholder, evaluaciones
psicométricas, lector de pantalla, 768 y 1920 px. Detalle por pantalla en cada reporte.

---

## Prioridades combinadas

Lo marcado con **ambos** lo encontraron las dos skills por separado.

### 1. Lo que dice algo que no es cierto (arreglar primero; casi todo es copy)

| # | Qué | Dónde | Arreglo | Fuente |
|---|---|---|---|---|
| 1 | El sitio promete «Screening con IA y scoring automático». En el producto no hay IA: los filtros y el checklist son reglas; el único puntaje es el psicométrico | `marketing/src/pages/index.astro:22,71`, `TwoSystems.astro:22`, `ValueProps.astro:63` | Describir lo que existe (preguntas de filtro + psicometría) o marcarlo «Próximamente» | **ambos** |
| 2 | «−68 % tiempo por vacante» sin fuente | `index.astro:54` | Dar la fuente o quitar la franja de cifras | **ambos** |
| 3 | Un 404 del API se muestra como «No perteneces a esta empresa» / «No tienes acceso al dashboard» | `employer-team/actions.ts:16`, `employer-dashboard/workspace.tsx:55` | Ese texto solo con un código explícito del API; si no, error genérico con «Reintentar» | anything |
| 4 | «0 vacantes con tu búsqueda» cuando no hubo búsqueda | `/vacantes` | Texto según haya búsqueda o no | anything |

### 2. Lo que traba el uso

| # | Qué | Dónde | Arreglo | Fuente |
|---|---|---|---|---|
| 5 | En celular, la barra fija «Guardar borrador / Publicar vacante» tapa el campo que estás escribiendo (4 campos tapados a 390, incluido «Título») | `local-draft-form.tsx:969` | `scroll-padding-bottom` + `scrollIntoView` al enfocar | anything |
| 6 | Anillo de foco gris de ~1.5:1 en la barra, botones e inputs; los filtros usan otro (violeta) | bolsa + panel | Un solo anillo visible (2 px, color de marca) en Button, Input y header | anything |
| 7 | Métricas y Auditoría aparecen tarde en el sidebar (saltan) | panel | Resolver el rol en el servidor o reservar las filas | anything |
| 8 | Las tarjetas de estadísticas repiten las pestañas y en celular empujan la lista | `/empresa/vacantes` | Una línea de resumen en lugar de tarjetas | anything |
| 9 | 489 KB de JS en la bolsa y ~8 s en frío en el login | `/vacantes`, auth | Medir con Lighthouse móvil; cargar los rayos/efectos de forma diferida | anything |

### 3. Que el sitio y la app se vean como un solo bloque

| # | Qué | Arreglo | Fuente |
|---|---|---|---|
| 10 | **Dos letras:** Geist en el sitio, Inter en la app; la barra conectada cambia de letra y «Vacantes» se corre 5 px | Pasar la app a Geist (ya existe la rama `feat/geist-typography`) | unslop (anything lo da por aceptado porque está en system.md) |
| 11 | **Dos violetas:** sitio #9336EA, app #7008E7 (#5D0EC0 en oscuro, más apagado); el botón principal cambia de tono al pasar a `/vacantes` | Un solo violeta de marca en tokens | unslop |
| 12 | **Demasiado violeta en `/vacantes`:** íconos de filtro, «Todas», «Buscar», «Ver vacante» sólido en cada tarjeta, paginación | Un solo sólido por pantalla («Buscar»); el resto neutro o contorno. Los rayos se quedan | unslop |
| 13 | Auth de candidato en cian, el resto del producto en violeta | Usar el violeta de marca | **ambos** (preguntar) |
| 14 | El violeta de PeopleFlow se filtra en el sitio de empleo de cada empresa | Enlaces en el color de la empresa | unslop |
| 15 | Sidebar oscuro con una rampa de color distinta | Misma rampa teñida | unslop |

### 4. Pulido visual y de copy

| # | Qué | Arreglo | Fuente |
|---|---|---|---|
| 16 | Etiquetas en mayúsculas, mono y espaciadas en ~30 archivos | Sentence case sin mono (excepción: «BOLSA DE TRABAJO», aprobada) | **ambos** |
| 17 | Animación flotante en bucle (`pfFloaty`) y `transition-all` | Quitarlas; transicionar solo lo que cambia | unslop |
| 18 | Radios mezclados (píldoras en botones, varios tamaños) | Controles 10 px, tarjetas 16–20 px | unslop |
| 19 | Eslóganes y subtítulos de relleno («Construye tu próxima oportunidad», «¿Te ves…?»), punto final en titulares | Títulos con el sustantivo, sin relleno | **ambos** |
| 20 | El detalle de vacante repite datos y «Sobre Acme» no tiene contenido | Quitar repeticiones, renombrar la tarjeta | anything |
| 21 | Tarjeta de vacante alta en escritorio | Versión compacta (~180 px) como en celular | **ambos** (preguntar) |
| 22 | «Nueva vacante» en violeta sólido dentro del sidebar | Sacarla del sólido | unslop |
| 23 | Mocks del marketing genéricos (salvo «Tu tablero, en acción») | Contenido real del producto | **ambos** (preguntar) |
| 24 | Dos `h1` por página en el panel | La migaja como `<p aria-current>` | anything |
| 25 | Mensajes de plantilla («No pudimos cargar resumen», «Tus datos no cambiaron» en lecturas) | Escritos a mano; tranquilidad solo en escrituras | anything |

---

## Lo que ya está bien (las dos coinciden)

- Marca real y consistente; sin emojis, sin «New ✨», sin exclamaciones, sin degradados de texto.
- La bolsa en celular (S11–S13): resultados altos, chips de 44 px, rayos que se desvanecen.
- Estados vacíos y de error con causa y acción, sin culpar a la persona.
- El editor del sitio de empleo (secciones, vista previa en vivo, propiedades, guardado y deshacer).
- «Tu tablero, en acción» en el home: el mejor momento visual y el modelo para el resto.
- Tono del copy del producto: corto, en segunda persona, español de México.
- Accesibilidad cuidada en general (aria, movimiento reducido, contraste documentado), salvo el anillo de foco (#6).

## Necesito tu respuesta

1. ¿Existe screening/ordenamiento con IA en el backend? Si no, ¿lo sacamos del sitio o lo marcamos «Próximamente»? (#1)
2. ¿De dónde sale «−68 %»? Si no hay fuente, ¿quitamos la franja? (#2)
3. ¿Pasamos la app a Geist y unificamos el violeta? (#10, #11)
4. ¿Cian en el auth de candidato: lo cambiamos a violeta? (#13)
5. ¿Mantener los saludos y la «Racha» de los dashboards (los aprobaste en artboards)?
6. ¿Tarjeta compacta también en escritorio? (#21)

## Sugerencia de orden de trabajo

1. **Copy honesto** (#1–#4): chico y de alto impacto.
2. **Uso** (#5–#8): formulario en celular, foco, sidebar, tarjetas de estadísticas.
3. **Un solo bloque** (#10–#15): Geist + un violeta + menos violeta en la bolsa.
4. **Pulido** (#16–#25) por pantalla, con capturas y tu validación en el servidor local antes de cada PR.
5. **Rendimiento** (#9): medición real antes de optimizar.

Las capturas ocupan ~46 MB + las de unslop-anything; decidir si se commitean o se dejan fuera del repo.
