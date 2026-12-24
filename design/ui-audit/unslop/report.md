# Auditoría UI/UX de PeopleFlow con «unslop»

Fecha: 19 de diciembre de 2026 · Alcance: marketing, bolsa pública, autenticación, panel de empresa, área de candidato,
sitio de empleo de la empresa y correos · **Solo auditoría: no se cambió código de la app.**

Método: la skill **unslop** de Damir Sokolovsky ([@heydamir](https://x.com/heydamir), CC BY 4.0). Leí `SKILL.md` y sus
referencias `signs.md`, `tokens.md`, `effects.md`, `visuals.md` y `refs.md`. No apliqué `rtl.md` ni `cjk.md` porque
la interfaz está en español. Respeté las decisiones que ya aprobaste en `design/system.md` y en el Log de
`odd/tasks/public-board-chrome.md`. Cuando un hallazgo toca una de esas decisiones, lo marco con **(decisión
aprobada)** y lo dejo como sugerencia, no como error.

Notas crudas, medidas y lista completa de señales: `design/ui-audit/unslop/notes/raw-notes.md`. Capturas:
`design/ui-audit/unslop/shots/`. Métricas por pantalla: `notes/metrics/`. Recortes para revisar: `notes/crops/`.

---

## 1. Resumen ejecutivo

PeopleFlow **no es un producto «hecho con IA» en el sentido grave**. Tiene un sistema de diseño serio, una marca real
(el logotipo *people*flow y el violeta), estados vacíos y de error cuidados, accesibilidad pensada y una bolsa de
trabajo que ya se siente propia. Según la skill, esto es **slop ligero a medio**, así que corresponde un **pulido**
y no un rediseño: se conservan la marca, la paleta, la estructura y las secciones.

Lo que todavía delata «plantilla» se concentra en cinco cosas:

1. **La unión entre el sitio de marketing y la app no es un solo bloque.** El header se copió bien, pero cambian la
   tipografía (Geist frente a Inter), el violeta (#9336EA frente a #7008E7, y un #5D0EC0 apagado en modo oscuro),
   los radios y el peso del ítem activo. Esto contradice el objetivo de S6/S8, que el usuario no note el cambio de sitio.
2. **El morado está en todos lados.** En `/vacantes` son violeta los rayos, la palabra «trabajo.», seis iconos de
   filtro, «Todas», «Buscar», cada «Ver vacante» de cada tarjeta y la paginación. Cuando todo destaca, nada destaca.
3. **Las etiquetas en mayúsculas con espaciado ancho y fuente mono** («ECOSISTEMA DE RECLUTAMIENTO», «SISTEMA A»,
   «FLUYE A», «EMPIEZA AQUÍ», los encabezados de tablas y de fichas) aparecen en 30 archivos de la app y en todo el
   marketing. Es la señal de «slop» más repetida.
4. **Hay afirmaciones de marketing sin respaldo.** «−68 % tiempo por vacante», «100 %», y sobre todo
   **«Screening con IA / La IA filtra y ordena»**: no encontré IA en `frontend/src`. Hay que confirmar que esa
   función existe antes de anunciarla.
5. **Se repiten fórmulas.** Las cuatro páginas de marketing usan el mismo hero (eyebrow, tres verbos con punto,
   diagrama de nodos flotando, banda de tres cifras). Los paneles saludan por hora del día. Los títulos tienen
   relleno («Construye tu próxima oportunidad»). Hay animaciones flotando en bucle y `transition-all`.

Lo bueno pesa más que lo malo. El trabajo es de unas 15 correcciones concretas, casi todas de tokens y de copy.

**Qué pude ver y qué no.** Vi renderizadas **41 rutas**. De ellas, **unas 20 las vi solo en estado de error o vacío**,
porque la fixture local no sirve datos del panel: el shell es real, pero el contenido no. Otras **unas 25 rutas o
estados** los revisé solo con código o con artboards de `design/`. El detalle está en la sección 7.

---

## 2. Dirección para el producto (las cinco líneas de la skill)

- **Producto.** Una bolsa de trabajo mexicana conectada a un ATS. Las empresas publican vacantes y siguen a cada
  candidato por etapas; los candidatos buscan, se postulan y ven en qué va su proceso.
- **Carácter.** Directo, cercano, ordenado.
- **Mundo.** El proceso de contratación como un recorrido: la ficha del candidato y el tablero de etapas, de
  «Nueva» a «Contratado». Es la mesa de un reclutador de día, no una nebulosa. Las superficies son neutras con un
  tinte violeta muy bajo (lo que ya hace `--background #F7F5FB`).
- **Momentos** (dónde sí va el color y el detalle):
  1. El **tablero de etapas con personas reales**: nombres, iniciales, etapa. En la landing (ya existe en
     «Tu tablero, en acción») y en el pipeline del panel.
  2. **El salario y el estado de la postulación** como dato protagonista: en la tarjeta de vacante para el
     candidato y en «Postulaciones» con su etapa.
- **Firma.** **La pista de etapas** (●—●—○), el recorrido con un punto «actual». Ya existe en los mocks de
  marketing, en «Paso 1 de 3» del registro y en el pipeline. Debería ser *la* firma y aparecer donde algo avanza
  (vacante, postulación, registro). A cambio deberían retirarse las otras «firmas» que compiten con ella: los
  eyebrows mono en mayúsculas, el diagrama de nodos flotante y los glows.

**Paleta y tipo dentro de esta dirección (modo pulido, sin inventar marca):**

- Un violeta de marca para los dos sitios.
- Neutrales con tinte bajo, tres roles de texto.
- Cian, verde, ámbar y rojo **solo con significado**: el cian para «actual / en vivo», como ya dice el presupuesto
  de color.
- Una familia para la interfaz en los dos sitios. Recomiendo **Geist**, porque ya es la del marketing y encaja con
  «directo, ordenado». Geist Mono queda solo para cifras y metadatos, no para etiquetas en mayúsculas.

---

## 3. Hallazgos por pase

Formato: **ID · severidad** — pantalla/ruta. *Qué está mal.* Por qué (señal de la skill). Evidencia. **Arreglo.**

### 3.1 Espaciado

**S1 · media** — `/vacantes` (escritorio), tarjeta de vacante.
*Cada tarjeta mide ~440 px. A 1440 solo cabe una vacante y media en la primera pantalla.* La tarjeta apila cinco
filas de metadatos (modalidad, alcance, ubicación, jornada y postulantes, luego descripción, luego
«Indefinido · Senior · …», luego habilidades, luego beneficios) y además el riel del salario. Señal: «el espacio
muestra agrupación» y «misma cosa, mismo tamaño»; la densidad no corresponde a un listado.
Evidencia: `shots/loc-vacantes-1440-light.png` (recorte `notes/crops/loc-vacantes-1440-light-00.png`),
`frontend/src/features/jobs/components/VacancyCard.tsx`.
**Arreglo:** una tarjeta de escritorio de 160–200 px: título y empresa, una sola línea de hechos
(«Monterrey, N. L. · Remoto · Tiempo completo»), salario alineado a la derecha y el resto en el detalle. La tarjeta
compacta del celular (S11/L27) ya resuelve esto; llévala a escritorio con más aire.

**S2 · media** — marketing `/` y `/talento`; sitio de empleo `/empresas/[slug]`.
*Hay bandas vacías de ~170 px entre la banda de cifras y la sección siguiente, y antes de la tarjeta de cierre. En
el sitio de empleo hay una banda blanca sin contenido antes del CTA final.* Señal: «huecos grandes arriba de una
sección y poco espacio abajo».
Evidencia: `notes/crops/mk-home-1440-light-00.png` (parte baja), `-02.png`/`-03.png`;
`notes/crops/sheet-careers-b.png` (arriba a la derecha).
**Arreglo:** usa un solo ritmo entre secciones de landing (96–128 px de los tokens) y que la sección siguiente
empiece donde termina ese ritmo. En el sitio de empleo, quita la banda o pon ahí el bloque siguiente.

**S3 · baja** — App, medios píxeles en espaciados y alturas.
*`py-[3px]`, `h-[22px]`, `leading-[18px]`, `before:w-[3px]`, `min-h-[448px]`.* La mayoría son ajustes válidos dentro
de controles, pero hay alturas fijas fuera de la escala de 4. Señal: «valores arbitrarios fuera de la escala de 4 px».
Evidencia: conteo en `notes/raw-notes.md` («Medidas»).
**Arreglo:** que las alturas fijas sean múltiplos de 4. Los 2–3 px solo dentro de controles pequeños.

### 3.2 Color

**C1 · alta** — Unión marketing ↔ app (header «conectado», CTAs).
*Hay dos violetas. Marketing usa `--pf-brand` #9336EA; la app usa `--primary` ≈ #7008E7 y en oscuro ≈ #5D0EC0,
mucho más apagado («Buscar», «Ver vacante», «Nueva vacante»). Al pasar de staging.peopleflow.tech a /vacantes el
botón principal cambia de tono, y en oscuro el CTA de la app se ve hundido.* Señal: «un acento en el chrome» y,
en temas oscuros, «el primario puede ser el acento o un casi-blanco», nunca un acento más oscuro que en claro.
Evidencia: `marketing/src/styles/tokens.css:19`; `design/system.md` («Colors — light/dark», `--primary`);
`shots/live-vacantes-1440-dark.png` frente a `shots/mk-home-1440-dark.png`.
**Arreglo:** un solo token de violeta de marca para relleno de CTA en los dos proyectos, con el mismo valor en claro
y en oscuro (texto blanco ≥ 4.5:1). Si el oscuro necesita otro, que sea más claro, no más profundo.

**C2 · alta** — `/vacantes`.
*Hay morado en: rayos, «trabajo.», 6 iconos de filtros (búsqueda, ubicación, condiciones, salario, perfil),
segmento «Todas», botón «Buscar», un «Ver vacante» sólido en cada tarjeta y la página actual de la paginación.*
Señal: «cada elemento resaltado, nada destaca».
Evidencia: `notes/crops/loc-vacantes-1440-light-00.png` y `-01.png`; `system.md` «Brand purple» regla 1, que hoy
pide violeta en «leading icon of a control».
**Arreglo (respetando S10 Side Rays, decisión aprobada):** conserva los rayos y «trabajo.» como el momento de color.
Pasa los iconos de filtros a gris apagado, deja **un** sólido arriba («Buscar») y vuelve cada tarjeta un enlace
completo con «Ver vacante →» en texto o contorno. Esto obliga a ajustar la regla 1 de «Brand purple» para la bolsa.

**C3 · media** — Sombras y glows de color en la app.
*`--brand-header-shadow` (`0 10px 24px -18px` violeta al 55 %), las tarjetas «Siguiente paso» y «EmptySaved» con
glow, y la superficie oscura con lavados radiales y sombra violeta.* Señal: «glows de color y sombras de color → la
profundidad viene de pasos de superficie y hairlines».
Evidencia: `design/system.md` §Shadows (tabla `--brand-header-shadow`, «Tinted cards»), §Superficie oscura;
artboard `shots/art-candidate-dashboard-modern--04-bento-con-siguiente-paso.png`.
**Arreglo:** sombras neutras (`0 8px 24px rgba(0,0,0,.06)`) y el tinte solo como fondo plano. El aura de marketing
(decisión aprobada) se queda como la única luz de color.

**C4 · media** — Login, registro y recuperación de **candidato**.
*El CTA es cian (#22D3EE) con texto oscuro, y los enlaces son azul petróleo. Justo después, el onboarding
(`/candidato/ingresar`) y todo el panel del candidato son violeta.* El presupuesto de color dice «cian solo para
actual / en vivo». Señal: «un acento; los colores semánticos solo llevan significado».
Evidencia: `notes/crops/sheet-auth1.png`; `frontend/src/components/auth/login-screen.module.css:32-41`.
**Arreglo:** el mismo violeta para los dos públicos. Que el público se distinga por el eyebrow y el copy
(«Ingresa a tu perfil» / «Registra tu empresa»), no por el tono del botón.

**C5 · media** — Sidebar en modo oscuro (panel de empresa y de candidato).
*El sidebar es gris neutro (`oklch(0.205 0 0)`) junto a una página negro-violeta (#0C0912). Se ve como otro producto
pegado.* Señal: «una rampa de neutrales» (el fondo, las superficies y los bordes salen de la misma).
Evidencia: `shots/cand-dashboard-1440-dark.png`, `shots/emp-vacantes-1440-dark.png`; `design/system.md`
«Known drift (problem 13)».
**Arreglo:** saca `--sidebar` y sus variantes de la misma rampa teñida (un paso por debajo de `--background`).

**C6 · media** — Sitio de empleo público de la empresa (`/empresas/nexo-labs`, marca naranja).
*Los enlaces del pie («Sitio web», «LinkedIn», «Instagram»…) y «Ver mapa» salen en el violeta de PeopleFlow
(`oklch(0.491 0.27 292.58)`) sobre un sitio naranja.* La marca de la empresa se rompe. Señal: «un acento».
Evidencia: `notes/crops/sheet-careers-b.png` (Oficinas y pie); medida en `notes/raw-notes.md`.
**Arreglo:** que esos enlaces usen `--site-brand-text-*`, como ya lo hace el resto de los bloques.

**C7 · baja (solo código)** — Pipeline del panel.
*Cada columna se tiñe con su tono (info azul, revisión ámbar, proceso violeta, éxito verde, peligro rojo) en fondo,
encabezado y badge.* Señal: «varios tonos solo cuando hay que separar series, y aun así uno manda».
Evidencia: `design/system.md` «Stage tints»; `frontend/src/app/globals.css` («Pipeline presentation»).
**Arreglo:** columnas con fondo neutro y el tono solo en el punto y el contador de la etapa.

### 3.3 Iconos

**I1 · media** — Configuración (empresa y candidato), beneficios del detalle, editor del sitio, mocks de marketing.
*Cada fila lleva su icono dentro de una cajita teñida de violeta (36–40 px).* Señal: «los iconos toman el color de
su rol de texto; nunca su propio color» y «quita iconos que no aportan».
Evidencia: `notes/crops/sheet-cand2.png` (Configuración), `notes/crops/sheet-emp1.png` (Configuración de empresa),
`notes/crops/cand-vacante-detalle-1440-light-01.png` (Beneficios).
**Arreglo:** icono lucide de 16 px en gris apagado, sin caja, en una columna de ancho fijo. En listas de
configuración, quita el icono si el título ya lo dice todo.

**I2 · media** — Tarjeta y detalle de vacante.
*«Remoto» y «Desde cualquier lugar» usan el mismo globo. «La vacante de un vistazo» pone un icono por cada dato
(9).* Señal: «quita iconos que no aportan» y «los iconos en una columna».
Evidencia: `notes/crops/loc-vacantes-1440-light-00.png`, `notes/crops/cand-vacante-detalle-1440-light-00.png`;
`frontend/src/features/jobs/components/public-job-facts.tsx:15`, `VacancyCard.tsx:18`.
**Arreglo:** en la cuadrícula de datos bastan la etiqueta gris y el valor. En la tarjeta, una sola línea de hechos
sin iconos, o un solo icono al inicio.

**I3 · baja** — Marketing y app.
*Las flechas se mezclan: «›» como texto («Sí, quiero que me encuentren ›», «Subir mi CV ›»), «→» de lucide en otros
CTAs y «↗» en botones que navegan dentro de la app («Elegir qué me llega ↗», «Administrar equipo ↗»).*
Señal: «un set, un tamaño».
Evidencia: `notes/crops/mk-talento-1440-light-00.png`, `notes/crops/sheet-emp1.png`.
**Arreglo:** «→» para avanzar y «↗» solo para salir del sitio.

**I4 · baja** — `/talento`, bloque «Todos los perfiles cuentan».
*Cinco iconos en círculos violeta sobre una línea ondulada.* Es decoración. Señal: «ningún relleno decorativo».
Evidencia: `notes/crops/mk-talento-1440-light-02.png`.
**Arreglo:** quitarlo o cambiarlo por una lista real de tipos de puesto en texto.

### 3.4 Copy

**P1 · alta** — Home de marketing, banda de cifras.
*«−68 % tiempo por vacante», «100 % del pipeline, siempre visible», «1 solo lugar para todo el equipo».* El −68 % no
tiene fuente y los otros dos no son cifras. Señal: «las afirmaciones que no se pueden comprobar se vuelven
específicas si son reales, o se quitan; pregunta».
Evidencia: `marketing/src/pages/index.astro:54-56`; `shots/mk-home-1440-light.png`.
**Arreglo:** pregunta si el −68 % sale de clientes reales. Si sí, ponle fuente («en 12 empresas piloto, 2026»). Si
no, quita la banda o cámbiala por hechos del producto («Publica en la bolsa y en tu sitio de empleo», etc.).
**Pendiente de tu confirmación.**

**P2 · alta** — Marketing, «Screening con IA», «IA + filtros», «La IA filtra y ordena los mejores perfiles».
*En `frontend/src` no encontré nada de IA. Las preguntas de filtro y el checklist son por reglas
(`features/vacancy-checklist/suggest.ts`, `evaluate.ts`).* Si no existe, es una función inventada; si existe en el
backend, hay que decir qué hace. Señal: «no inventes funciones ni afirmaciones» y «no pongas “con IA” en todo».
Evidencia: `marketing/src/components/home/TwoSystems.astro:22-24`, `ValueProps.astro:63-64`,
`marketing/src/pages/index.astro:22,29,71,97`.
**Arreglo:** confírmalo con backend. Si no hay IA: «Preguntas de filtro y checklist por vacante: ves primero a
quien cumple». **Pendiente de tu confirmación.**

**P3 · media** — Dashboards de empresa y candidato.
*Títulos de saludo: «Buenas noches, Laura» (según la hora), «Hola, Ximena».* Señal: «sin titulares de saludo; el
título nombra el contexto». **(Decisión aprobada en los artboards `dashboard-redesign/09` y
`candidate-dashboard-modern/04`.)**
Evidencia: `shots/emp-dashboard-1440-light.png`, `shots/cand-dashboard-1440-light.png`;
`frontend/src/features/employer-dashboard/format.ts:20-23`, `features/candidate/dashboard/workspace.tsx:20`.
**Sugerencia:** título «Resumen» o la fecha, con el nombre en la línea de contexto («Laura · Andamios del Norte»).

**P4 · media** — Titulares en tríada y con punto final.
*«Publica. Recibe. Contrata.», «Explora. Postúlate. Avanza.», «Mereces un gran empleo. Mereces ser encontrado.»,
«Esta página no existe.», «Encuentra tu próximo trabajo.», y h2 como «La bolsa de trabajo y tu ATS, conectados.».*
La tríada de verbos le queda a cualquier producto. Señal: «titulares sin punto final» y «el titular dice qué hace
el producto y para quién».
Evidencia: `notes/metrics/mk-*-1440.json` (`periods`); capturas `mk-*`.
**Arreglo:** quita el punto final en titulares y subtítulos. En el home, algo como «Publica vacantes y sigue a cada
candidato en un solo tablero». El h1 de la bolsa (S10/S13, decisión aprobada) puede quedarse; solo sobra el punto.

**P5 · media** — Copy de relleno dentro del producto.
- Editor de vacante: «Construye tu próxima oportunidad · Una buena contratación empieza con una vacante clara. Dale
  forma a la tuya.» (`frontend/src/features/jobs/drafts/ui/draft-editor-shell.tsx:87-90`).
- Detalle de vacante: «¿Te ves en este equipo? Da el siguiente paso en tu carrera con Acme.»
  (`features/jobs/components/PublicJobDetailView.tsx:110`).
- Sitio de empleo por defecto: «{Empresa} · Tu próximo capítulo», «Tu siguiente gran paso empieza aquí»
  (`features/company-site/public/site-blocks.tsx:45`, `site-blocks-v2.tsx:113,133,156`).
- Marketing: «sin fricción», «sin cajas negras».

Señal: palabras de entusiasmo y frases que no dicen qué hace la cosa.
**Arreglo:** «Nueva vacante» con «Completa los 5 pasos; se publica cuando tú lo decidas». Quita el bloque
«¿Te ves…?». En el sitio de empleo, que el eyebrow por defecto sea el nombre de la empresa o nada.

**P6 · baja** — Errores y vacíos.
*«No pudimos calcular resumen. Nada cambió; puedes volver a intentarlo.», «Tus datos no cambiaron.» repetido en
cada tarjeta, y en la bolsa vacía «Las oportunidades aparecerán aquí cuando las empresas las publiquen. No hay
ninguna disponible por ahora; puedes volver al inicio de PeopleFlow.».* Señal: «textos cortos».
Evidencia: `shots/emp-metricas-1440-light.png`, `shots/cand-dashboard-1440-light.png`,
`shots/live-vacantes-1440-light.png`.
**Arreglo:** una línea de título y una acción. Cuando fallan todas las secciones, un solo aviso de página (ver D5).

**P7 · baja** — `/vacantes`.
*Sin buscar nada dice «0 vacantes con tu búsqueda», y el vacío repite el conteo.* Señal: «cada cosa una vez, con
su referencia».
Evidencia: `shots/live-vacantes-1440-light.png`; `frontend/src/features/jobs/components/JobsNavigationIsland.tsx:174`.
**Arreglo:** sin filtros, «N vacantes publicadas», o nada si es 0.

**P8 · baja** — Títulos cortos con punto: «No pudimos cargar tus preferencias.», «Este enlace ya no es válido.».
Evidencia: `notes/crops/sheet-cand2.png`, `notes/crops/sheet-misc2.png`. **Arreglo:** sin punto.

### 3.5 Tipografía

**T1 · alta** — Unión marketing ↔ bolsa (header, hero, pie).
*Marketing usa Geist/Geist Mono; la app usa Inter/ui-monospace. El header «idéntico» de S6 cambia de letra, el
ítem activo pasa de 500 a 600, «Vacantes» se corre 5 px (x 558 → 563) y el pie cambia de mono.* Contradice «que
parezca todo un bloque» (L14). Señal: «una familia para la interfaz».
Evidencia: medidas en `notes/raw-notes.md`; `frontend/src/app/layout.tsx:3-15`;
`marketing/src/styles/tokens.css:28-30`.
**Arreglo:** carga Geist (y Geist Mono) en la app para todo, que es lo recomendable, o al menos para el header, el
hero y el pie de la bolsa. Iguala peso y radio del ítem activo.

**T2 · media** — Etiquetas en mayúsculas, mono y con espaciado ancho (30 archivos TSX y todo el marketing).
*Ejemplos: `.eyebrow` 12 px con 0.28em (`marketing/src/styles/global.css:132-137`), pills «SISTEMA A / FLUYE A / EN
TIEMPO REAL», badges de mock «EN REVISIÓN», «LISTO», títulos del pie (`components/public-board/board-footer.tsx:22`),
eyebrows de auth (`components/auth/auth-heading.tsx:8`), encabezados de tabla
(`features/employer-vacancies/vacancy-portfolio.tsx:42`, `features/employer-team/team-workspace.tsx:22-23`) y
subtítulos de fichas (`features/pipeline-movement/candidate-sheet.tsx:269`,
`features/org-candidates/detail/detail-sheet.tsx:164`).* Señal: «sentence case en todo; `NAVIGATION` → `Navigation`».
**Arreglo:** usa sentence case, 12–13 px y peso 500, en gris secundario, con tracking 0 o 0.01em. La excepción es
**«BOLSA DE TRABAJO» de la bolsa, que aprobaste en S13 (decisión aprobada)**. Si se queda, que sea el único eyebrow
mono del sitio.

**T3 · media** — Pesos.
*Display a 650, mocks y títulos de marketing a 700 (`ValueProps.astro:257`, `BoardShowcase.astro:349`,
`PreviewCard.astro:118,169`), y en la app `font-semibold` como valor por defecto de casi cualquier título
(377 usos).* La jerarquía sale del peso. Señal: «400 y 500, 600 como máximo; la jerarquía viene del tamaño y del
color».
**Arreglo:** display a 500–600 (con −0.03em a partir de 56 px), títulos de la app a 500–600 y nada a 700.

**T4 · media** — Escala con tamaños sueltos.
*`text-[13px]` ×83, `[15px]` ×58, `[11px]` ×20, y medios píxeles `[12.5px]` ×13, `[13.5px]` ×7, `[14.5px]` ×4
(p. ej. `features/employer-vacancies/vacancy-portfolio.tsx:39,79,147`,
`features/employer-team/team-workspace.tsx:19`).* Señal: «pocos tamaños de una escala».
**Arreglo:** una escala de 12 · 13 · 14 · 15 · 18 · 24 · 28 · 40/64 como tokens, y sin medios píxeles.

### 3.6 Layout

**L1 · media** — Marketing `/`, `/candidatos`, `/talento` (y la estructura del 404).
*Las tres páginas repiten el mismo hero: eyebrow, tríada, un diagrama de 3–4 nodos flotando sobre una cuadrícula y
una banda de 3 cifras. El visual no muestra el producto: el tablero real aparece tres pantallas más abajo.* Señal:
«el hero muestra el producto; las tarjetas flotando junto al texto son difíciles de equilibrar, mejor un visual
sólido».
Evidencia: `notes/crops/mk-home-1440-light-00.png`, `mk-candidatos-1440-light-00.png`,
`mk-talento-1440-light-00.png`.
**Arreglo (sugerencia, no corrección):** en el home, sube al hero el tablero de «Tu tablero, en acción», que ya está
construido con datos verosímiles, saliendo por el borde inferior. En `/candidatos`, la lista «Tus postulaciones»
con su etapa. En `/talento`, el perfil leído del CV.

**L2 · media** — Hero de `/talento` y `/candidatos`.
*En `/talento` hay 2 botones, 2 chips debajo y un recuadro punteado con otro camino. En `/candidatos`, 2 botones y
un recuadro punteado.* Señal: «una acción principal y como máximo una secundaria; chips bajo los botones → fuera».
Evidencia: `notes/crops/mk-talento-1440-light-00.png`, `mk-candidatos-1440-light-00.png`.
**Arreglo:** deja los dos botones. «Gratis · Nada se guarda…» como una línea de texto pequeña, y el camino
alterno como enlace en texto.

**L3 · media** — Panel de empresa, «Nueva vacante» tres veces.
*Un ítem violeta sólido arriba del sidebar, «Crear vacante» en el header del dashboard y «Nueva vacante» en
`/empresa/vacantes`.* El sidebar deja de ser navegación tranquila. Señal: «la navegación se queda quieta; un
primario por pantalla».
Evidencia: `shots/emp-vacantes-1440-light.png`, `shots/emp-dashboard-1440-light.png`.
**Arreglo:** que el sidebar lleve «+ Nueva vacante» como fila normal (o como botón de contorno) y que el violeta
sólido viva solo en la página.

**L4 · media** — Tarjeta de cierre del marketing (home, candidatos, talento).
*Lleva eyebrow, h2, párrafo, 3 checks, una tarjeta de vista previa, la pista de 3 pasos, una caja CTA con su propio
eyebrow y 2 botones, y una banda inferior con 2 enlaces más.* Señal: «una acción principal, nada apilado debajo».
Evidencia: `notes/crops/mk-home-1440-light-03.png`, `mk-candidatos-1440-light-01.png`, `mk-talento-1440-light-02.png`.
**Arreglo:** deja h2, una línea, el CTA y la pista de etapas (la firma). Los checks y la vista previa sobran
porque ya se vieron arriba.

**L5 · baja** — Detalle de vacante `/vacantes/[id]` a 1440.
*La tarjeta de encabezado deja media fila vacía. El salario se parte en dos líneas («$30,000 – / $45,000») en una
columna de 320 px con «MXN» en una tercera, y «Sobre Acme» no trae descripción, solo «Más vacantes».*
Señal: «componer la primera pantalla como un todo».
Evidencia: `notes/crops/cand-vacante-detalle-1440-light-00.png`, `-01.png`.
**Arreglo:** salario en una línea con tamaño menor, o la columna lateral a 360–380 px. Si no hay texto de la
empresa, que la tarjeta se llame «Más vacantes de Acme».

**L6 · baja** — Títulos duplicados o ausentes en el panel.
*«Pipeline» y otra vez «Pipeline» (h1 y h2). «Configuración» igual. `/empresa/equipo` no tiene título, solo la
descripción.* Evidencia: `shots/emp-pipeline-1440-light.png`, `shots/emp-vacante-config-1440-light.png`,
`shots/emp-equipo-1440-light.png`; `frontend/src/features/employer-vacancies/draft-pipeline-state.tsx:82`.
**Arreglo:** un título por página, con el nombre de la vacante como contexto.

**L7 · baja** — `/candidato/ingresar` (crear cuenta de candidato tras el login).
*Es una tarjeta suelta en una página vacía, sin logo ni la composición de las pantallas de auth anteriores, con un
badge ámbar «Cuenta pendiente».* Se rompe el recorrido.
Evidencia: `notes/crops/sheet-auth1.png` (abajo a la derecha).
**Arreglo:** usa el mismo shell de auth, con «Paso 3 de 3» como en empresa (la firma de la pista de etapas).

### 3.7 Detalles

**D1 · media** — Radios distintos entre sitios y botones píldora en la app.
*Marketing: botones de 10 px, ítem de nav de 12 px. App: botones `rounded-2xl` = 18 px, que con 32–40 px de alto
son píldoras; ítem de nav de 14 px; badges y chips `rounded-full`.* Señal: «no todo es una píldora; controles 8–10,
tarjetas 12–16».
Evidencia: medidas en `notes/raw-notes.md`; `design/system.md` «Radius»; `shots/live-vacantes-1440-light.png`
(«Ir al inicio», «Deja tu CV»).
**Arreglo:** control a 10 px y tarjeta a 16–20 px en los dos sitios. Las píldoras solo para chips de filtro.

**D2 · media** — Tarjetas de cifras.
*`/empresa/vacantes` tiene 5 tarjetas iguales con número e icono (dos en 0). En los artboards de dashboards hay una
racha con 12 puntos (artboard 04) y un sparkline en la tarjeta oscura (artboard 09).* Señal: «las stat cards son
números; sin sparklines ni contadores de puntos; varía los tamaños».
Evidencia: `shots/emp-vacantes-1440-light.png`;
`shots/art-candidate-dashboard-modern--04-bento-con-siguiente-paso.png`,
`shots/art-dashboard-redesign--09-dashboard-empresa.png`.
**Arreglo:** en la lista de vacantes, una línea de resumen como la del candidato («1 activa · 1 pausada · 10 en
proceso»), porque las pestañas ya llevan los conteos. Quita la racha con puntos.

**D3 · baja** — Detalle de vacante, botón dividido.
*«Postularme» tiene la esquina derecha recta, pegada al guardar.* Señal: «los botones comparten el radio».
Evidencia: `notes/crops/cand-vacante-detalle-1440-light-00.png`;
`frontend/src/features/saved-vacancies/save-control.tsx:53`.
**Arreglo:** dos botones separados por 8 px.

**D4 · baja** — Estados de error en serie.
*Cuando falla todo, Métricas y el dashboard del candidato muestran 2–4 tarjetas completas, iguales, cada una con su
icono rojo y su «Reintentar».* Evidencia: `shots/emp-metricas-1440-light.png`, `shots/cand-dashboard-1440-light.png`.
**Arreglo:** si fallan todas, un solo aviso arriba con un «Reintentar». Las tarjetas individuales, solo cuando falla
una.

**D5 · baja** — Correo «5 postulaciones nuevas» (artboard `design/notification-emails/samples/03-t2.html`).
*El 5 sale tres veces: un círculo con «5», el título «5 postulaciones nuevas…» y el cuerpo «Llegaron 5
postulaciones…».* Evidencia: `shots/art-notification-emails--samples--03-t2.png`.
**Arreglo:** quita el círculo con la cifra. Por lo demás, el correo está bien resuelto.

### 3.8 Visuales

**V1 · media** — Marketing, bento «Todo el proceso, bajo tu control» y `/talento` «Cómo funciona».
*Los mocks son barras grises de esqueleto y círculos lavanda sin cara (Pipeline visible, Screening con IA, Tu equipo
coordinado). Tres barras de progreso que no miden nada («Rápido»). Un «$0» gigante en violeta. Un formulario con
barras grises.* Señal: «si el gráfico es ruido de relleno, cámbialo por datos que digan algo» y «los mocks se ven
reales, con nombres y números verosímiles».
Evidencia: `notes/crops/mk-home-1440-light-01.png`, `-02.png`; `mk-talento-1440-light-01.png`.
**Arreglo:** lo mismo que ya hace bien «Tu tablero, en acción»: nombres, puestos y etapas reales en miniatura, o
ningún visual. El «$0» puede ser texto normal.

**V2 · baja** — Panel FloatingLines de login, registro y recuperación. **(Decisión aprobada, L11.)**
*Son líneas neón sobre medio panel oscuro.* La skill lo marcaría como «glowing lines». En mi captura headless, el
panel salió oscuro también en tema claro, aunque el CSS pide `#F7F5FB` (`login-screen.module.css:46-56`). Puede ser
un artefacto de WebGL sin GPU, así que **no lo doy por bug**: revísalo en un navegador real.
**Sugerencia:** a futuro, en ese panel va un momento del producto (la pista de etapas de una postulación) en vez de
la abstracción.

**V3 · baja** — Personas sin cara en los mocks de marketing (círculos lavanda lisos).
*El mundo del producto son personas.* Evidencia: `notes/crops/mk-home-1440-light-00.png` (nodos).
**Arreglo:** iniciales, como ya hace la tarjeta de cierre («MG», «CR»…).

### 3.9 Movimiento

**M1 · media** — Marketing, animación flotante en bucle.
*`.floaty` con `pfFloaty 7s ease-in-out infinite` en el diagrama del hero y en las tarjetas de vista previa, y
`.lift:hover { translateY(-4px) }`.* Señal: «quita el movimiento en bucle sin razón y lo que se mueve más de unos
px al hover».
Evidencia: `marketing/src/styles/primitives.css:425-449`; `notes/metrics/mk-home-1440.json` («pulses»).
**Arreglo:** dejarlo estático y que el hover sea un cambio de superficie o de borde.

**M2 · media** — `transition-all` en primitivas.
*`components/ui/button.tsx:6`, `badge.tsx:12`, `progress.tsx:47`, `components/company-dashboard/ui/button.tsx:6`,
los enlaces del header en los dos sitios y todo el sitio de empleo.* Señal: «transiciones nombradas, nunca
`transition-all`».
**Arreglo:** `transition-colors` en botones y badges, `transition-[transform]` en la barra de progreso.

**M3 · baja** — Varias curvas.
*`cubic-bezier(0.32,0.72,0,1)` y `(0.45,1.005,0,1.005)` (con rebote) en el drawer, `(0.22,1,0.36,1)` en la entrada
del candidato, `ease-in-out` en las sheets, más el default de Tailwind.* Señal: «una curva para todo».
Evidencia: `design/system.md` §Motion.
**Arreglo:** `cubic-bezier(0.22, 1, 0.36, 1)` en todo, que ya es la del candidato.

**M4 · info** — Side Rays (S10) es WebGL animado. **(Decisión aprobada.)** Cumple con movimiento reducido y pausa
fuera de pantalla según la especificación. El límite de 30 fps sigue sin verificar con GPU real (L23).

---

## 4. Top 15 priorizado

| # | ID | Qué | Severidad | Esfuerzo |
|---|---|---|---|---|
| 1 | P2 | Confirmar o retirar «Screening con IA» del marketing | alta | bajo (copy) |
| 2 | P1 | Fuente para «−68 %» o quitar la banda de cifras | alta | bajo (copy) |
| 3 | C1 | Un solo violeta de marca para marketing y app; el CTA oscuro no más apagado | alta | bajo (tokens) |
| 4 | T1 | Geist en la app (al menos header, hero y pie de la bolsa) para que la unión sea un bloque | alta | medio |
| 5 | C2 | Bajar el morado en `/vacantes`: iconos de filtro grises, un solo sólido, «Ver vacante» no sólido | alta | bajo |
| 6 | T2 | Eyebrows y encabezados en sentence case, sin mono y sin tracking (excepto «BOLSA DE TRABAJO») | media | medio |
| 7 | S1 | Tarjeta de vacante compacta en escritorio (~180 px) | media | medio |
| 8 | C4 | CTA de auth de candidato en violeta, no en cian | media | bajo |
| 9 | M1 + M2 | Quitar `pfFloaty` y `transition-all` | media | bajo |
| 10 | D1 | Unificar radios: controles 10 px, tarjetas 16–20 px; sin píldoras en botones | media | medio |
| 11 | L3 | «Nueva vacante» fuera del violeta sólido del sidebar | media | bajo |
| 12 | P3 + P4 + P5 | Copy: sin saludos (sugerencia), sin punto en titulares, sin relleno («Construye tu próxima oportunidad», «¿Te ves…?») | media | bajo |
| 13 | C5 | Sidebar oscuro con la misma rampa teñida | media | bajo |
| 14 | C6 | Enlaces del sitio de empleo en color de la empresa, no de PeopleFlow | media | bajo |
| 15 | V1 + L1 | Mocks de marketing con contenido real; tablero real en el hero del home (sugerencia) | media | alto |

---

## 5. Lo que ya está bien (no tocar)

- **Marca real y respetada.** El logotipo *people*flow es texto con un trazo, sin mosaico degradado ni destellos.
  El violeta es de marca, no un degradado violeta-azul.
- **No hay emojis** en la interfaz ni en los correos, **no hay signos de exclamación** y no hay badges tipo
  «New ✨».
- **El presupuesto de color del marketing** (system.md) ya es pensamiento «unslop»: neutrales teñidos, cian solo
  para «actual», verde solo para éxito real y un solo foco de luz.
- **«Tu tablero, en acción»** (home): vista previa del producto con nombres, puestos, etiquetas y porcentajes
  verosímiles. Es el mejor momento visual del sitio y el modelo para todo lo demás.
- **La bolsa en celular** (S11–S13): primer resultado alto en pantalla, chips de 44 px, rayos que se desvanecen y
  tarjeta compacta. Bien resuelta.
- **El 404 de marketing:** tres destinos claros y un solo CTA.
- **Estados vacíos y de error** con la causa y la acción, de anatomía consistente, sin culpar a la persona. Solo
  sobra texto (P6).
- **Accesibilidad:** objetivos de 40–44 px, foco visible, `aria` cuidados, contraste AA documentado y movimiento
  reducido respetado en todo.
- **El editor del sitio de empleo:** estructura de tres columnas (secciones, vista previa en vivo y propiedades) con
  estado de guardado y undo/redo. Es una herramienta seria.
- **El correo de notificación:** sobrio, con un CTA, preferencias y baja visibles, y el marcador
  «[Dirección postal de PeopleFlow]» señalado en vez de inventado.
- **El tono del copy en el producto**, en general: frases cortas, en segunda persona y en español de México
  («Postularme», «Deja tu CV», «Vacantes guardadas»).

---

## 6. Afirmaciones y huecos que necesitan tu respuesta

1. ¿El «−68 % tiempo por vacante» es real? ¿De qué muestra sale? (P1)
2. ¿Existe screening o ordenamiento con IA en el backend? (P2)
3. ¿Mantener los saludos de los dashboards? Los aprobaste en los artboards. (P3)
4. ¿Mantener «BOLSA DE TRABAJO» en mono y mayúsculas como única excepción del eyebrow? (T2)

---

## 7. Cobertura: qué vi y qué solo leí

Leyenda: **Visto** = renderizado y capturado. **Visto (error/vacío)** = renderizado, pero la fixture no da datos, así
que se ve el shell y el estado de error o vacío. **Código/artboard** = no renderizado; revisado en código o en un
artboard de `design/`.

| Pantalla / ruta | Estado | Captura principal |
|---|---|---|
| Marketing `/` | Visto (live, 1440/390, claro/oscuro) | `shots/mk-home-*` |
| Marketing `/candidatos` | Visto (live) | `shots/mk-candidatos-*` |
| Marketing `/talento` | Visto (live) | `shots/mk-talento-*` |
| Marketing 404 | Visto (live) | `shots/mk-404-*` |
| `/vacantes` sin vacantes | Visto (live) | `shots/live-vacantes-*` |
| `/vacantes` con vacantes | Visto (local) | `shots/loc-vacantes-*` |
| `/vacantes/[id]` visitante y candidata | Visto (local) | `shots/loc-vacante-detalle-visitante-*`, `shots/cand-vacante-detalle-*` |
| `/vacantes/[id]/postular` (puerta de sesión y no disponible) | Visto (local) | `shots/loc-postular-visitante-*`, `shots/cand-postular-*` |
| Wizard de postulación (pasos) | Código | `features/candidate-applications/wizard.tsx` |
| `/vacante-no-encontrada` | Visto (local) | `shots/loc-vacante-no-encontrada-*` |
| `/empresas/[slug]` sitio de empleo | Visto (local, fixture Nexo) | `shots/loc-careers-nexo-*` |
| `/empresa/login`, `/candidato/login` | Visto | `shots/loc-emp-login-*`, `shots/loc-cand-login-*` |
| `/candidato/registro`, `/verificar`, `/ingresar` | Visto (flujo real) | `shots/auth-cand-*` |
| `/empresa/registro`, `/verificar`, `/registro/empresa` | Visto (flujo real) | `shots/auth-emp-*` |
| `/candidato/recuperar` | Visto | `shots/loc-recuperar-*` |
| `/empresa/recuperar`, `/empresa/bootstrap-local` | Código | — |
| `/candidato/dashboard` | Visto (error) + artboard 04 | `shots/cand-dashboard-*`, `shots/art-candidate-dashboard-modern--04-*` |
| `/candidato/postulaciones`, `/cvs`, `/perfil`, `/guardadas` | Visto (error) + artboard CVs | `shots/cand-*`, `shots/art-candidate-cvs-redesign--01-*` |
| `/candidato/configuracion` | Visto | `shots/cand-configuracion-*` |
| `/candidato/configuracion/notificaciones` | Visto (error) | `shots/cand-notificaciones-*` |
| `/candidato/evaluaciones/[iid]` | Código | — |
| `/empresa/dashboard` | Visto (error) + artboard 09 | `shots/emp-dashboard-*`, `shots/art-dashboard-redesign--09-*` |
| `/empresa/vacantes` | Visto (con datos de fixture) | `shots/emp-vacantes-*` |
| `/empresa/vacantes/nueva` → borrador nuevo (editor) | Visto | `shots/emp-vacante-nueva-*` |
| `/empresa/vacantes/[id]/pipeline` (tablero) | Visto (no encontrado); tablero solo en código | `shots/emp-pipeline-*` |
| Ficha de candidato, comparar | Código + artboard | `features/pipeline-movement/candidate-sheet.tsx`, `shots/art-screens--candidato-detalle.png` |
| `/empresa/vacantes/[id]/configuracion` (+ checklist, columnas, entrega, equipo, psicometría, solicitud) | Visto (no encontrado) / subpáginas en código | `shots/emp-vacante-config-*` |
| `/empresa/vacantes/[id]/documentos` | Visto (no encontrado) | `shots/emp-documentos-*` |
| `/empresa/metricas` | Visto (error) + artboard 07 | `shots/emp-metricas-*`, `shots/art-dashboard-redesign--07-*` |
| `/empresa/metricas/detalle`, `/reclutadores`, `/dashboard/detalle` | Código | — |
| `/empresa/equipo` | Visto (error) | `shots/emp-equipo-*` |
| `/empresa/auditoria` | Visto (error) | `shots/emp-auditoria-*` |
| `/empresa/configuracion` | Visto (parcial) | `shots/emp-configuracion-*` |
| `/empresa/configuracion/notificaciones` | Visto (error) | `shots/emp-notificaciones-*` |
| `/empresa/sitio` (editor) | Visto (1440 claro/oscuro) | `shots/emp-sitio-*` |
| `/empresa/talento`, `/mi-historial`, `/stakeholder/vacantes`, `/invitacion/*` | Código (Chromium se cayó por falta de memoria del equipo) | — |
| Notificaciones (campana) | Código | `features/notifications/ui/notification-row.tsx` |
| `/terminos`, `/evaluacion`, `/notificaciones/baja` | Visto | `shots/loc-terminos-*`, `shots/loc-evaluacion-*`, `shots/loc-baja-*` |
| `/aviso-de-privacidad` | Código (HTTP 200) | — |
| Correos de notificación | Artboard | `shots/art-notification-emails--samples--03-t2.png` |

Conteo: **41 rutas vistas** (unas 20 de ellas solo en error o vacío) y **unas 25 rutas o estados solo en
código/artboard**.

---

## 8. Cómo se hizo (reproducible)

- Capturas live con `scripts/shoot.mjs`, un script propio con Playwright de `frontend/node_modules`.
- Stack local en puertos libres: mock de Cognito **4511**, API fixture **4510** y Next **3510**, con las mismas env
  que `frontend/playwright.config.ts`. Altas reales con `scripts/signed-in.mjs`; las sesiones vivieron solo en
  memoria. Los tres procesos que arranqué **quedaron detenidos** y los puertos libres. No toqué los puertos
  3000/4321/3100/4010/4599 ni Docker. Efecto colateral: `next dev` reescribió `frontend/.next/`, que es un build de
  desarrollo ignorado por git.
- Artboards renderizados desde disco con la red bloqueada (`scripts/artboards.mjs`).
- Scripts de la skill: leí `snapshot.mjs` completo y **lo rechacé** porque hace peticiones de red (páginas, hojas e
  imágenes remotas). Su paso lo hice a mano con Playwright. No ejecuté `story.mjs` ni `story-path.mjs` porque no se
  pidió video.
- Sin cambios en el código de la app. No hice commit.

---

*unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0. Esta auditoría aplica su método y sus
señales; la atribución se conserva según la licencia.*
