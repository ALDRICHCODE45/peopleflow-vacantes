# Propuesta de copy: `/` (empresas) y `/candidatos` (T3 · S1, S2)

Fecha: 2026-12-19 · Rama `feat/ui-audit-fixes` · **Solo propuesta: no cambia código.** Espera la aprobación del dueño
(T3 → «user approves → implement»).

Entradas: `odd/tasks/ui-audit-fixes.md` (L1–L4), `design/ui-audit/copy/feature-inventory.md` (T1),
`design/ui-audit/copy/market-numbers.md` (T2), `odd/tasks/static-marketing-site.md` (L14, L16, L22, L39),
`design/system.md`, `design/ui-audit/unslop/report.md` (P1, P2, P4, P5). **Nota:** `design/ui-audit/README.md` (copy #1,
#2, #19) no existe en el árbol; usé los hallazgos equivalentes del informe: P1 (banda de cifras), P2 (IA) y P4/P5
(titulares en tríada, relleno).

## De un vistazo

**Se quita**
- Toda mención de IA y de puntaje: «screening con IA», «scoring», «IA + filtros», «La IA filtra y ordena», los
  porcentajes 92 %/87 %/94 %/88 %/76 %/90 % de los mocks (L1: «No hay ia, lo sacamos»).
- Lo que no existe: «Entrevista · Agendadas», «Mié · 15:00», «Oferta enviada / aceptada», «deja comentarios»,
  «Comentarios, evaluaciones y decisiones» (no hay agenda, ofertas ni hilos de comentarios).
- La banda «−68 % / 100 % / 1 solo lugar» (sin fuente; los dos últimos no son cifras).
- Lo que no se puede comprobar o es relleno: «en minutos», «en tiempo real», «Sin tarjeta, sin fricción»,
  «sin cajas negras», «visible, medible y tuya», «Empleos que te están esperando».
- En `/candidatos`: las etapas que el candidato no ve («En revisión», «Conoce la etapa», «Próximo paso», «Postulada»).

**Cambia**
- Las cifras pasan a ser **del mercado, con fuente visible y año** (ManpowerGroup 2026, OCC 2025, Talent Board 2022),
  con una línea fija «Cifras del mercado, no de PeopleFlow» y notas al pie enlazadas.
- Los mocks usan las etapas reales del pipeline (Nuevos · Screening · En proceso · Contratación) y el formato real del
  checklist («Obligatorios 3/4»); el mock del candidato usa sus estados reales (Enviada / En proceso / Cerrada).
- Los argumentos de venta son funciones que existen: sitio de empleo por empresa, preguntas de filtro, checklist de
  requisitos evaluado contra el perfil, comparar candidatos, prueba psicométrica, roles y plazos del equipo, avisos por
  correo; para candidatos: filtros, postulación en 4 pasos, biblioteca de CV, estado de cada postulación y correo cuando
  cambia.
- SEO: `<title>` y `description` nuevos en las dos páginas (dicen qué hace el producto).

**Se queda**
- Los h1 «Publica. Recibe. **Contrata.**» y «Explora. Postúlate. **Avanza.**» (siguen siendo ciertos; ver abajo).
- Todas las frases protegidas por las reglas previas: «Buscar empleo · Con registro», «¿No quieres crear una cuenta?»,
  «Deja tu CV en Talento PeopleFlow, sin registro, y podrán contactarte cuando aparezca una vacante para tu perfil.»
- La estructura y el número de bloques: nada de secciones nuevas salvo la línea de fuentes bajo la banda de cifras.

**Pendiente del dueño:** «Empezar gratis», «Sin tarjeta», «en tiempo real», vacantes privadas (sección final).

### Conteo

| Filas de las tablas (incluye SEO/OG) | `/` | `/candidatos` | Total |
|---|---|---|---|
| Cambia: quita algo falso, sin fuente o de relleno (IA, %, agenda, ofertas, comentarios, «tiempo real», etapas que el candidato no ve, «−68 %») | 33 | 8 | **41** |
| Cambia: era cierto pero vago; ahora nombra la función | 18 | 17 | **35** |
| Se queda | 21 | 14 | **35** |
| Pendiente del dueño («Empezar gratis», hero y cierre) | 2 | 0 | **2** |
| Nuevo (línea «Cifras del mercado, no de PeopleFlow» + notas al pie) | 1 | 1 | **2** |
| **Total de filas** | 75 | 40 | **115** |

Una fila = un texto visible o accesible (título, pie de nodo, tarjeta del mock, `aria-label`). Sin sustituto solo
desaparecen fragmentos dentro de una fila: «Sin tarjeta, sin fricción», las horas «Mié · 15:00» / «Jue · 11:30» y
los porcentajes al final de las filas de la vista previa.

## Reglas que sigue esta propuesta

1. Cada afirmación se apoya en una función que existe hoy (columna de evidencia, con ruta) o en una cifra del mercado
   con fuente (market-numbers.md). Nada de IA, puntaje en %, agenda, ofertas, hilos de comentarios ni facturación.
2. Las cifras del mercado **nunca** se presentan como logro de PeopleFlow: valor + etiqueta + fuente corta visible
   («OCC, 2025») + nota al pie con el estudio, la página y el enlace, y la línea «Cifras del mercado, no de PeopleFlow».
3. Reglas previas (static-marketing-site.md): nunca «para personas» (L14); «Talento PeopleFlow»; «reclutadores de
   PeopleFlow y de empresas que trabajan con nosotros»; «podrán contactarte cuando aparezca una vacante para tu perfil»,
   nunca «te contactan» (L16); `/` sin contenido para quien busca empleo (L22: ni «/candidatos», «Busca empleo», «Deja tu
   CV», «Talento PeopleFlow»); nunca «tu cuenta», etiquetas «Con registro» / «Sin registro», sin «gratis» para candidatos
   (L39). Las pruebas de `marketing/src/lib/copy.test.ts` siguen pasando con este texto.
4. Largo parecido: marco con **⚠ +N %** cada texto que crece más de 20 % (caracteres con espacios).
5. Nombres de etapa: los de fábrica son «Nuevos · Screening · Screening OK · En proceso · Placement · Descartados»
   (`backend/internal/features/jobs/application/pipelineconfig/config.go:77`) y la empresa puede renombrarlos. En los
   mocks uso **Nuevos, Screening, En proceso y Contratación** («Contratación» es la palabra que el producto usa en la
   insignia de un ingreso, `frontend/src/features/pipeline-movement/candidate-sheet.tsx:190`). Ver pregunta 5.

---

## `/` — PeopleFlow para empresas (`marketing/src/pages/index.astro`)

Orden de render: SEO/OG → hero (eyebrow, h1, lead, CTA, etapa, banda de cifras) → `TwoSystems` → `ValueProps` →
`BoardShowcase` → `ClosingCta` (con `PreviewCard`).

### SEO y Open Graph

`BaseLayout.astro:55-56,64-65` copia `title` y `description` en `og:*` y `twitter:*`.

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| `<title>` «PeopleFlow para empresas» (`index.astro:20`) | «Bolsa de trabajo y pipeline de candidatos \| PeopleFlow» ⚠ +125 % (24 → 54; no afecta el layout, < 60 para buscadores) | Dice qué hace el producto. Bolsa: `frontend/src/features/jobs/seo/job-posting-script.tsx`; pipeline: `frontend/src/features/pipeline-movement/board.tsx`. |
| `description` / `og:description` «Publica vacantes y llega a candidatos. Cada postulación entra directo a tu pipeline: screening con IA, scoring, entrevistas y decisiones del equipo en un solo lugar.» (`index.astro:22`) | «Publica vacantes en la bolsa de PeopleFlow y en tu sitio de empleo. Cada postulación entra a tu pipeline con su CV, sus respuestas y los requisitos que cumple.» (165 → 159) | Quita IA, scoring y entrevistas. Sitio de empleo: `frontend/src/features/company-site/public/company-jobs.tsx`; respuestas en la ficha: `pipeline-movement/candidate-sheet.tsx:179`; requisitos: `vacancy-checklist/board/fit.ts:6`. |
| `og:image:alt` «PeopleFlow: Publica. Recibe. Contrata.» (`BaseLayout.astro:29`, compartido) | **Se queda** | Es el texto de la imagen `public/og-image.png` («PARA EMPRESAS · BUSCA EMPLEO / Publica. Recibe. Contrata.»), que sigue siendo cierto. |

### Hero (`PageHero.astro` con datos de `index.astro`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Eyebrow «Ecosistema de reclutamiento» (`index.astro:39`) | «Bolsa de trabajo y ATS» (27 → 22) | Sustantivos concretos: los dos sistemas que existen. |
| h1 «Publica. Recibe. **Contrata.**» (`index.astro:44`) | **Se queda** | Sigue siendo cierto: **Publica** (asistente de 5 pasos, `jobs/drafts/ui/draft-editor-shell.tsx:23`; bolsa + sitio de empleo), **Recibe** (cada postulación entra a «Nuevos» y llega un correo «Nueva postulación en …», `backend/internal/features/notifications/email/copy.go:46-49`), **Contrata** (etapa de contratación, plazas cubiertas y crédito de colocación, `pipeline-movement/model.ts:54`, `pipeline-movement/placement-credit.tsx`). No promete ofertas ni contratos. El informe (P4) sugiere quitar los puntos finales; es decisión de estilo, no de verdad. |
| Lead «Publica tus vacantes en la bolsa de trabajo, recibe postulaciones y gestiona cada candidato en tu pipeline. La bolsa y el ATS, conectados de punta a punta.» (`index.astro:40`) | «Publica tu vacante en la bolsa de PeopleFlow y en tu sitio de empleo. Cada postulación llega a tu pipeline con su CV, sus respuestas y los requisitos que cumple.» (155 → 161) | Cambia el cierre genérico por tres cosas que ve el reclutador en la ficha: CV, respuestas a las preguntas de filtro (`candidate-sheet.tsx:179`) y checklist evaluado contra el perfil (`vacancy-checklist/evaluate.ts`, `board/fit.ts:6`). |
| Botón principal «Empezar gratis» (`index.astro:24`) | **Pendiente (pregunta 1).** Mientras tanto: «Registrar mi empresa» (14 → 20) | No hay facturación (inventario: «Plan y facturación» está en «Próximamente»); «gratis» es una política de precio, no una función. |
| Botón secundario «Ver cómo funciona» (`index.astro:42`) | **Se queda** | Lleva a `#soluciones`. |

#### Etapa del hero (`PipelineStage.astro`, nodos en `index.astro:27-32`)

Diseño `branch`: nodo 1 → nodo 2 (actual, cian) → se abre en nodos 3 y 4. Pies de nodo ≤ 16 caracteres (ancho 170 px).

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Nodo 1 «Nueva vacante» · «+21» · 24 (`index.astro:28`) | «Nuevos» · «Desde la bolsa» · 24 | «Nuevos» es la primera columna de fábrica (`pipelineconfig/config.go:77`); las postulaciones de la bolsa entran ahí. |
| Nodo 2 «Screening» · «IA + filtros» · 8 (`index.astro:29`) | «Screening» · «Obligatorios 3/4» · 8 | Etapa de fábrica; «Obligatorios 3/4» es el formato real del checklist en la tarjeta (`vacancy-checklist/board/fit.ts:6`, mostrado en `pipeline-movement/board-columns.tsx:90`). |
| Nodo 3 «Entrevista» · «Agendadas» · 3 (`index.astro:30`) | «En proceso» · «Prueba enviada» · 3 | No hay agenda. «En proceso» es etapa de fábrica; la prueba psicométrica se envía sola al entrar a una etapa (inventario; aviso «Prueba psicométrica pendiente», `notifications/email/copy.go:54-57`). |
| Nodo 4 «Contratado» · «Oferta enviada» · 1 (`index.astro:31`) | «Contratación» · «Plazas 1 de 2» · 1 | No hay ofertas. Cobertura de plazas real (`pipeline-movement/model.ts:54`, `covered/required`). |
| `aria-label` «Ejemplo ilustrativo de un pipeline: Nueva vacante 24, Screening 8, Entrevista 3, Contratado 1» (`index.astro:48`) | «Ejemplo ilustrativo de un pipeline: Nuevos 24, Screening 8, En proceso 3, Contratación 1» | Mismo contenido que el mock. |

#### Banda de cifras (`StatsStrip.astro`, datos en `index.astro:50-57`)

Formato propuesto (cambio de componente en la implementación): cada celda = **valor** + etiqueta + fuente corta
visible (13 px, color `muted`), y debajo de la banda una línea fija con notas al pie enlazadas:

> Cifras del mercado, no de PeopleFlow. ¹ ManpowerGroup, *Escasez de Talento 2026*, México, p. 5. ² OCC,
> *Búsqueda de empleo y talento online 2025*, pp. 18–19.

Los enlaces van a las URLs de `market-numbers.md`. En el teléfono la fuente corta queda en su propia línea; las
etiquetas crecen (ver ⚠) y pasan a 3–4 líneas a 12 px en columnas de ~110 px: si no cabe, la banda pasa a una columna
bajo 480 px (decisión de implementación, no de copy).

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| `aria-label` «PeopleFlow en números» (`index.astro:52`) | «El reclutamiento en México, en cifras del mercado» | No atribuye las cifras a PeopleFlow. |
| «−68%» · «tiempo por vacante» (`index.astro:54`) | «2 de 3» · «empleadores batallan para cubrir sus vacantes» · «ManpowerGroup, 2026¹» ⚠ +150 % (18 → 45) | El −68 % no tiene fuente (L1, L3). 67 % de empleadores en México con dificultad para cubrir vacantes (ManpowerGroup 2026, p. 5; market-numbers #3). Alternativa 2025: «7 de 10» (70 %). |
| «100%» · «del pipeline, siempre visible» (`index.astro:55`) | «10 días» · «espera un candidato su primer contacto» · «OCC, 2025²» ⚠ +31 % (29 → 38) | No era una cifra. OCC 2025, p. 18 (market-numbers #1). Vende la razón del pipeline: responder antes. |
| «1» · «solo lugar para todo el equipo» (`index.astro:56`) | «5 días» · «tardan los reclutadores en contactar tras publicar» · «OCC, 2025²» ⚠ +67 % (30 → 50) | No era una cifra. OCC 2025, p. 19 (market-numbers #2). Junto a «10 días» muestra la brecha entre lo que dice el reclutador y lo que vive el candidato, sin decir que PeopleFlow la cierra. |
| *(nuevo)* línea de fuentes bajo la banda | «Cifras del mercado, no de PeopleFlow.» + notas ¹ ² | Regla de market-numbers: «nunca “con PeopleFlow reduces X %”; cada cifra con país, año y estudio, enlazada en nota al pie». |

### «Un ecosistema, dos sistemas» (`components/home/TwoSystems.astro`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Eyebrow «Un ecosistema, dos sistemas» (`TwoSystems.astro:37`) | **Se queda** | Bolsa y ATS son dos sistemas conectados. |
| h2 «La bolsa de trabajo y tu ATS, conectados.» (`:38`) | **Se queda** | Cierto: la postulación de la bolsa crea la participación en el pipeline. |
| Lead «Publica una vacante en la bolsa y cada postulación entra sola a tu pipeline. Bolsa y ATS, el mismo ecosistema de principio a fin.» (`:40-41`) | «Publica una vacante en la bolsa y cada postulación entra sola a tu pipeline, con su CV y sus respuestas a tus preguntas de filtro.» (129 → 130) | La segunda frase repetía el h2. Preguntas de filtro en el paso 4 (`jobs/drafts/ui/local-draft-form.tsx:883`), respuestas en la ficha (`candidate-sheet.tsx:179`). |
| Sistema A · texto «Publica vacantes y llega a candidatos. Ellos buscan, filtran y se postulan desde tu bolsa pública.» (`:14`) | «Sale en la bolsa de PeopleFlow, donde filtran por estado, sueldo y área, y en el sitio de empleo de tu empresa.» (98 → 111) | La bolsa no es «tuya»: es la de PeopleFlow, y además está tu sitio. Filtros: `jobs/components/jobs-filter-groups.ts:12-15`; vacantes en el sitio: `company-site/public/company-jobs.tsx`. |
| Bullet «Publicación de vacantes en minutos» (`:15`) | «Vacante en 5 pasos, con borrador» (34 → 32) | «En minutos» no está medido. Asistente de 5 secciones con borrador: `draft-editor-shell.tsx:23`. |
| Bullet «Postulaciones self-service» (`:15`) | «Postulación de 4 pasos con CV» (26 → 29) | Datos → CV → Preguntas → Resumen: `candidate-applications/wizard.tsx:44`. Sin anglicismo. |
| Bullet «Página de marca empleadora» (`:15`) | «Sitio de empleo con tu marca» (26 → 28) | `/empresas/[slug]` con colores, tipografías, 13+ secciones y vista previa (`frontend/src/features/company-site/`). |
| Sistema B · título «ATS · Pipeline» (`:21`) | **Se queda** | — |
| Sistema B · texto «Cada postulación entra directo a tu pipeline. Screening con IA, scoring, entrevistas y decisiones del equipo, todo en un solo lugar.» (`:22`) | «Cada postulación entra directo a tu pipeline. Mueves candidatos entre etapas, revisas requisitos y respuestas, y envías la prueba psicométrica.» (132 → 143) | Quita IA, scoring y entrevistas. Arrastrar y soltar: `pipeline-movement/board-columns.tsx`; checklist: `vacancy-checklist/`; prueba IPIP de 60 reactivos: `psychometrics/profile/editor.tsx:137`. |
| Bullet «Screening con IA y scoring automático» (`:24`) | «Checklist de requisitos por vacante» (37 → 35) | Años, seniority, educación, idioma, habilidad, ubicación, respuesta o manual; obligatorio o deseable; reglas fijas (`vacancy-checklist/evaluate.ts`). |
| Bullet «Pipeline por etapas con drag & drop» (`:25`) | «Etapas propias con arrastrar y soltar» (35 → 37) | Columnas propias y reordenables (`pipeline-movement/column-order-controls.tsx`). |
| Bullet «Coordinación y decisiones del equipo» (`:26`) | «Prueba psicométrica con guía de entrevista» (36 → 42, +17 %) | Resultado comparado con el puesto + guía de entrevista, presentado como hipótesis (`psychometrics/sheet/result.tsx:28`). El equipo se vende en `ValueProps`. |
| Puente «fluye a» (`:71`) | **Se queda** | — |
| Puente «en tiempo real» (`:77`) | «al postularse» (14 → 13) | «Tiempo real» sin confirmar (inventario; pregunta 3). La entrada al pipeline al postularse sí es cierta. |

### «Todo el proceso, bajo tu control» (`components/home/ValueProps.astro`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| h2 «Todo el proceso, bajo tu control» (`ValueProps.astro:27`) | **Se queda** | — |
| Lead «Desde la vacante hasta la contratación, cada etapa es visible, medible y tuya.» (`:28`) | «Desde la vacante hasta la contratación, cada movimiento queda en el historial.» (78 → 78) | «Medible y tuya» es relleno. Historial completo por candidato: `pipeline-movement/candidate-sheet.tsx`. |
| Tarjeta 1 · h3 «Pipeline visible» (`:34`) | «Pipeline por etapas» (16 → 19) | — |
| Tarjeta 1 · texto «Mira a cada candidato avanzar por tus etapas en tiempo real. Sin hojas de cálculo, sin cajas negras.» (`:35`) | «Arrastra candidatos entre tus etapas y descarta con motivo. Cada movimiento queda en el historial.» (100 → 98) | Quita «tiempo real» (pregunta 3) y «sin cajas negras». Descarte con motivo, comentario interno y mensaje opcional: `pipeline-movement/disposition-dialog.tsx:67,99`. |
| Mini tablero · columnas «Nueva vacante / Screening / Contratado» (`:12-14`) | «Nuevos / Screening / Contratación» | Nombres de etapa (regla 5). |
| Tarjeta 2 · h3 «Screening con IA» (`:63`) | «Checklist de requisitos» ⚠ +44 % (16 → 23; h3 de tarjeta, una línea a 1440 y 390) | No hay IA (L1). |
| Tarjeta 2 · texto «La IA filtra y ordena los mejores perfiles. La decisión final siempre es tuya.» (`:64`) | «Cada perfil se compara con tus requisitos: ves «Obligatorios 3/4» y tú decides.» (78 → 79) | Evaluación por reglas contra el perfil, ordenar y filtrar por ajuste, aviso antes de mover con un obligatorio sin cumplir (inventario; `vacancy-checklist/evaluate.ts`, `board/fit.ts:6`). |
| Mini lista · píldoras «94%», «88%», «76%» (`:17-19`) | «4/4», «3/4», «2/4» (la primera conserva el resaltado `top`) | Sin porcentaje de ajuste; mismo formato que el producto. |
| Tarjeta 3 · h3 «Tu equipo, coordinado» (`:83`) | **Se queda** | — |
| Tarjeta 3 · texto «Comentarios, evaluaciones y decisiones en un solo lugar. Todos alineados, sin correos perdidos.» (`:84`) | «Responsable y colaboradores por vacante, fecha compromiso de entrega y un correo con cada postulación nueva.» (95 → 108) | No hay hilos de comentarios. Equipo por vacante: `vacancy-team/`; fecha compromiso en días hábiles y avisos de vencimiento: `notifications/email/copy.go:58-61`; correo de postulación: `copy.go:46-49`. |

### «Tu tablero, en acción» (`components/home/BoardShowcase.astro`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Eyebrow «El producto» (`BoardShowcase.astro:69`) | **Se queda** | — |
| h2 «Tu tablero, en acción» (`:70`) | **Se queda** | — |
| Lead «Arrastra candidatos entre etapas, deja comentarios y decide en equipo. Todo el proceso en una sola vista.» (`:71`) | «Arrastra candidatos entre etapas, filtra por requisitos y respuestas, y compara perfiles lado a lado. Todo en una sola vista.» (105 → 125, +19 %) | No hay hilos de comentarios. Filtros por preguntas de filtro y por ajuste (inventario), comparar: `vacancy-checklist/compare/ui.tsx:53`. |
| Barra · «Vacante · Backend Developer (Senior)», «Filtrar», «+ Candidato» (`:77-78`) | **Se quedan** | Filtros del tablero y alta manual con CV (`frontend/src/features/manual-intake/`). |
| Columna «Nueva vacante» (`:25`) | «Nuevos» | Regla 5. Las tres tarjetas (Sofía, Diego, Valeria y sus etiquetas) se quedan. |
| Columna «Screening» (`:34`) | **Se queda** | — |
| Tarjeta Mateo Gómez · «Go · K8s» · «92%» (`:37`) | «Obligatorios» · «4/4» (sigue siendo la tarjeta cian «actual») | Formato del checklist, sin porcentaje. |
| Tarjeta Camila Ríos · «AWS» · «87%» (`:38`) | «Obligatorios» · «3/4» | Ídem. |
| Columna «Entrevista» (`:42`) | «En proceso» | Etapa de fábrica; no hay agenda. |
| Tarjeta Andrés Vega · «Mié · 15:00» · «90%» (`:45`) | «Entrevista técnica» · «4/4» | Ejemplo de subestado de «En proceso» (hasta 50 por vacante, nombres propios; límite `maxSubstates: 50` que entrega la API). Quita la hora: no hay agenda. |
| Tarjeta Lucía Peña · «Jue · 11:30» · «88%» (`:46`) | «Prueba enviada» · «3/4» | Envío automático de la psicométrica al entrar a la etapa (inventario). |
| Columna «Contratado» (`:50`) | «Contratación» | Regla 5. |
| Tarjeta Javier Solís · «Oferta aceptada» · «✓» (sr «Contratado») (`:58`) | «Plaza 1 de 1» · «✓» (sr «Contratado») | No hay ofertas. Cobertura de plazas: `pipeline-movement/model.ts:54`. |
| Pista «Desliza para ver todas las etapas →» (`:133`) | **Se queda** | — |

### Cierre (`ClosingCta.astro` con datos de `index.astro:65-106`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Eyebrow «Tu siguiente paso» (`index.astro:67`) | **Se queda** | No es una afirmación. |
| h2 «Empieza a ver todo tu proceso.» (`index.astro:91`) | «Todo tu proceso en un tablero.» (30 → 30) | Concreto: el tablero por vacante. |
| Lead «Publica tu primera vacante en la bolsa y sigue cada postulación en tu pipeline. Sin tarjeta, sin fricción.» (`index.astro:68`) | «Crea tu vacante en 5 pasos, publícala en la bolsa y en tu sitio de empleo, y sigue cada postulación en tu pipeline.» (106 → 115) | **Se quita** «Sin tarjeta, sin fricción» (pregunta 2; «sin fricción» es relleno). |
| Prueba 1 «Bolsa y ATS, conectados.» · «Cada postulación entra sola a tu pipeline.» (`index.astro:70`) | **Se queda** | Cierto. |
| Prueba 2 «Screening con IA y scoring.» · «La decisión final siempre es tuya.» (`index.astro:71`) | «Requisitos contra el perfil.» · «Ves «Obligatorios 3/4»; tú decides.» (27 → 28 · 34 → 35) | No hay IA (L1). `board/fit.ts:6`, `board-columns.tsx:90`. |
| Prueba 3 «Tu equipo, coordinado.» · «Comentarios, evaluaciones y decisiones en un solo lugar.» (`index.astro:72`) | «Tu equipo, coordinado.» · «Responsable, colaboradores y stakeholders de solo lectura.» (56 → 58) | Sin hilos de comentarios. Roles dueño/reclutador/stakeholder, invitación de stakeholders: `frontend/src/features/stakeholder-invitations/`, `vacancy-team/`. |
| Paso 01 «Publica» · «En la bolsa de trabajo» (`index.astro:75`) | «Publica» · «En la bolsa y tu sitio» (22 → 22) | Bolsa + sitio de empleo. |
| Paso 02 «Recibe» · «Directo a tu pipeline» (`index.astro:76`) | **Se queda** | Cierto. |
| Paso 03 «Contrata» · «Decide en equipo» (`index.astro:77`) | «Contrata» · «Cubre tus plazas» (16 → 16) | «Decide en equipo» sugería votos o comentarios que no existen. Cobertura: `pipeline-movement/model.ts:54`. |
| Kick «Empieza aquí» (`index.astro:79`) | **Se queda** | — |
| Botón «Empezar gratis» (`index.astro:80`, mismo `signUp`) | Igual que el hero (pregunta 1) | — |
| Alternativa «¿Quieres verlo antes de empezar?» · «Recorre cómo fluye una postulación de la bolsa a tu pipeline.» · «Cómo funciona» · «Ver el tablero» (`index.astro:83-87`) | **Se queda** | Enlaces internos, sin afirmaciones nuevas. |
| Secundario «¿Ya tienes cuenta? Ingresar como empresa» (`index.astro:104`) | **Se queda** | No dice «tu cuenta» (L39) y el destino `/empresa/login` existe. |

#### Tarjeta de vista previa (`PreviewCard.astro`, filas en `index.astro:92-101`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| `aria-label` «Ejemplo ilustrativo del tablero: candidatos por etapa» (`:94`) | **Se queda** | — |
| Encabezado «Tu tablero · Screening» (`:95`) | «Tu tablero · Backend» (22 → 20) | Las filas son de varias etapas; el encabezado nombra la vacante. |
| Mateo Gómez · «Screening con IA» · «92%» (`:97`) | Mateo Gómez · «Screening · Obligatorios 4/4» · sin valor final | Formato real del checklist; sin puntaje. |
| Camila Ríos · «Screening con IA» · «87%» (`:98`) | Camila Ríos · «Screening · Obligatorios 3/4» · sin valor final | Ídem. |
| Andrés Vega · «Entrevista · Mié · 15:00» (`:99`) | Andrés Vega · «En proceso · Entrevista técnica» | Subestado; **se quita** la hora (no hay agenda). |
| Javier Solís · «Contratado · Oferta aceptada» (`:100`) | Javier Solís · «Contratación · Plaza 1 de 2» | No hay ofertas; cobertura real. |

---

## `/candidatos` — Buscar empleo, con registro (`marketing/src/pages/candidatos.astro`)

Orden de render: SEO/OG → hero (eyebrow, h1, lead, CTA, `AltLine`, etapa, banda de cifras) → `OpenJobs` →
`ClosingCta` (con `PreviewCard`).

### SEO y Open Graph

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| `<title>` «Tu siguiente paso profesional \| PeopleFlow» (`candidatos.astro:19`) | «Busca vacantes y sigue tus postulaciones \| PeopleFlow» ⚠ +26 % (42 → 53; sin efecto en el layout) | Dice qué hace la página. |
| `description` «Explora vacantes, conoce a las empresas y da tu siguiente paso profesional con PeopleFlow.» (`:21`) | «Filtra vacantes por estado, modalidad, sueldo y área. Postúlate en 4 pasos y ve si cada postulación está Enviada, En proceso o Cerrada.» ⚠ +50 % (90 → 135; meta, sin efecto en el layout) | Filtros: `jobs/components/jobs-filter-groups.ts:12-15`; 4 pasos: `candidate-applications/wizard.tsx:44`; estados: `candidate/saved/application-status.ts:12-14`. |
| `og:image` / `og:image:alt` compartidos («Publica. Recibe. Contrata.») | **Se queda** por ahora; recomendado a futuro: imagen propia con «Explora. Postúlate. Avanza.» | La imagen actual dice «PARA EMPRESAS · BUSCA EMPLEO», así que no es falsa, pero su titular es el de empresas. Es trabajo de diseño, no de copy. |

### Hero

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Eyebrow «Buscar empleo · Con registro» (`candidatos.astro:39`) | **Se queda** | Etiqueta fijada por L39. |
| h1 «Explora. Postúlate. **Avanza.**» (`:44`) | **Se queda** | Sigue siendo cierto: **Explora** (búsqueda con filtros), **Postúlate** (asistente de 4 pasos), **Avanza** (la postulación pasa de Enviada a En proceso y el candidato lo ve y recibe un correo, `notifications/email/copy.go:74-75`). «Avanza» no promete un empleo; nombra el avance que el producto sí muestra. |
| Lead «Encuentra oportunidades, presenta lo que sabes hacer y sigue tus postulaciones. Tu búsqueda y tu siguiente paso profesional, en un mismo lugar.» (`:40`) | «Filtra vacantes por estado, modalidad, sueldo y área. Postúlate en 4 pasos con tu CV y ve en qué va cada postulación: Enviada, En proceso o Cerrada.» (143 → 148) | Tres funciones reales en lugar de frases generales. El candidato no ve las etapas internas, solo estos tres estados (inventario). |
| Botón principal «Explorar vacantes» (`:23`) | **Se queda** | `/vacantes`. |
| Botón secundario «Ingresar a mi perfil» (`:24`) | **Se queda** | `/candidato/login`; no dice «tu cuenta». |
| AltLine «¿No quieres crear una cuenta?» + «Deja tu CV en Talento PeopleFlow, sin registro, y podrán contactarte cuando aparezca una vacante para tu perfil.» (`:45-46`) | **Se queda (palabra por palabra)** | Texto del dueño (L16); `copy.test.ts:56` exige «podrán contactarte». |

#### Etapa del hero (`PipelineStage.astro`, nodos en `candidatos.astro:27-32`)

El diseño `branch` encaja con los estados reales: después de postularte, la postulación sigue a «En proceso» o a
«Cerrada».

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Nodo 1 «Explora» · «A tu manera» · 01 (`:28`) | «Explora» · «Por sueldo y área» · 01 ⚠ +55 % (11 → 17; cabe en 170 px, como «Presenta tu perfil», 18) | «A tu manera» es relleno; los filtros existen (`jobs-filter-groups.ts:13-14`). |
| Nodo 2 «Postúlate» · «Presenta tu perfil» · 02 (actual) (`:29`) | «Postúlate» · «En 4 pasos» · 02 (actual) | `wizard.tsx:44`. Su estado al enviar es «Enviada» (`wizard.tsx:248`). |
| Nodo 3 «En revisión» · «Conoce la etapa» · 03 (`:30`) | «En proceso» · «Aviso por correo» · 03 | El candidato ve «En proceso», no la etapa (inventario); correo «Tu postulación ahora está «…»» (`notifications/email/copy.go:74-75`). |
| Nodo 4 «Próximo paso» · «Continúa tu camino» · 04 (`:31`) | «Cerrada» · «Con su mensaje» · 04 | Estado real «Cerrada»; al descartar, la empresa puede dejar un mensaje opcional que el candidato lee en sus postulaciones (`disposition-dialog.tsx:99`, `candidate-applications/inbox.tsx:99`). Es un ejemplo: el mensaje es opcional, y ese diálogo dice que no envía notificación, así que no prometo un correo aquí. |
| `aria-label` «Vista ilustrativa de las etapas de una postulación: Explora, Postúlate, En revisión, Próximo paso» (`:51`) | «Vista ilustrativa de una postulación: Explora, Postúlate, En proceso, Cerrada» | Mismo contenido que el mock. |

#### Banda de cifras (`StatsStrip.astro`, datos en `candidatos.astro:53-61`)

Mismo formato que en `/`. Línea fija bajo la banda:

> Cifras del mercado, no de PeopleFlow. ¹ OCC, *Búsqueda de empleo y talento online 2025*, p. 18 (México). ² Talent
> Board, *CandE Benchmark 2022*, Norteamérica, vía ERE.

Las tres cifras explican por qué importa ver el estado de cada postulación, sin decir que PeopleFlow garantiza una
respuesta (una postulación que nadie mueve se queda en «Enviada»).

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| `aria-label` «Tu búsqueda en PeopleFlow» (`:55`) | «Buscar empleo hoy, en cifras del mercado» | No atribuye las cifras a PeopleFlow. |
| «Explora» · «oportunidades a tu manera» (`:57`) | «10 días» · «espera un candidato su primer contacto» · «OCC, 2025¹» ⚠ +52 % (25 → 38) | No era una cifra. Market-numbers #1. |
| «Postúlate» · «con tu experiencia al frente» (`:58`) | «4 de 10» · «esperan más de dos semanas» · «OCC, 2025¹» (28 → 26) | Mismo estudio: 38 % más de 2 semanas (market-numbers #1). |
| «Avanza» · «con tus procesos en un solo lugar» (`:59`) | «34 %» · «sigue sin respuesta dos meses después» · «Talent Board, 2022²» (33 → 37) | Market-numbers #5; se permite porque el estado de la postulación existe. Es de Norteamérica (pregunta 7). |
| *(nuevo)* línea de fuentes | «Cifras del mercado, no de PeopleFlow.» + notas ¹ ² | Regla de market-numbers. |

### «Vacantes abiertas» (`components/OpenJobs.astro`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Eyebrow «Vacantes abiertas» (`OpenJobs.astro:25`) | **Se queda** | — |
| h2 «Empleos que te están esperando» (`:26`) | «Vacantes publicadas en PeopleFlow» (30 → 33) | «Te están esperando» es relleno. Son hasta 10 vacantes de `GET /v2/jobs?limit=10` (`marketing/src/lib/jobs.ts:15`), en el orden de la API: no digo «recientes» ni «hoy». |
| Lead «Algunas vacantes publicadas en PeopleFlow. Elige una y postúlate.» (`:27`) | «Una muestra con ubicación, modalidad y fecha. Elige una y postúlate.» (65 → 68) | Lo que muestra la tarjeta (`OpenJobs.astro:57-66`); el sueldo solo aparece si es público, por eso no lo prometo. |
| Botón «Ver todas las vacantes» (`:76`) | **Se queda** | — |

### Cierre (`ClosingCta.astro` con datos de `candidatos.astro:66-115`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| Eyebrow «Buscar empleo · Con registro» (`:68`) | **Se queda** | L39. |
| h2 «Tu siguiente paso empieza aquí.» (`:88`) | «Postúlate y sigue cada proceso.» (31 → 31) | Dice qué haces aquí. |
| Lead «Empieza por explorar. Cuando encuentres una oportunidad que te interese, conoce los detalles y muestra lo que puedes aportar.» (`:69`) | «Regístrate y postúlate en 4 pasos: datos, CV, preguntas de la empresa y resumen. Usa un CV que ya subiste o uno nuevo.» (125 → 118) | «Regístrate y postúlate…» es la forma larga aprobada (L39). Biblioteca de CV, PDF/DOCX ≤ 5 MiB (`candidate-cvs/model.ts:4`); no pierdes la vacante al registrarte (inventario). |
| Prueba 1 «Filtros para enfocar tu búsqueda.» · «Modalidad y requisitos a primera vista.» (`:71`) | «Filtra por lo que te importa.» · «Estado, modalidad, sueldo, área e idioma.» (33 → 29 · 39 → 41) | Grupos de filtros reales (`jobs-filter-groups.ts:12-15`) y modalidad. |
| Prueba 2 «Conoce a tu próximo equipo.» · «Un espacio para conocer a cada empresa antes de postularte.» (`:72`) | «Conoce a la empresa primero.» · «Desde la vacante, abre su sitio de empleo si lo publicó.» (27 → 28 · 59 → 56) | Enlace del detalle al sitio de la empresa (`jobs/components/JobDetailView.tsx`); no todas las empresas tienen sitio publicado, por eso «si lo publicó». |
| Prueba 3 «Tus postulaciones, a la vista.» · «Consulta la etapa de cada proceso desde tu perfil.» (`:73`) | «Sabes en qué va cada postulación.» · «Enviada, En proceso o Cerrada, con un correo cuando cambia.» (30 → 33 · 50 → 59, +18 %) | El candidato no ve «la etapa»: ve tres estados (`application-status.ts:12-14`) y recibe el correo de cambio de estado (`copy.go:74-75`). |
| Paso 01 «Explora» · «A tu manera» (`:76`) | «Explora» · «Por sueldo y área» ⚠ +55 % (11 → 17) | Igual que el hero. |
| Paso 02 «Postúlate» · «Presenta tu perfil» (`:77`) | «Postúlate» · «En 4 pasos» | Igual que el hero. |
| Paso 03 «Sigue tu proceso» · «Conoce la etapa» (`:78`) | «Sigue tu proceso» · «Enviada → En proceso» ⚠ +33 % (15 → 20; el pie admite dos líneas) | Estados reales. |
| Kick «Empieza aquí» (`:80`) | **Se queda** | — |
| Botón «Explorar vacantes» (`:81`) | **Se queda** | — |
| Alternativa «¿No quieres crear una cuenta?» · «Deja tu CV en Talento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil.» · «Conocer Talento PeopleFlow» (`:83-85`) | **Se queda (palabra por palabra)** | L16. |
| Secundario «Ingresar a mi perfil» (`:114`) | **Se queda** | — |

#### Tarjeta de vista previa (`PreviewCard.astro`, filas en `candidatos.astro:89-113`)

| Texto actual (path:line) | Texto propuesto | Por qué / evidencia |
|---|---|---|
| `aria-label` «Vista ilustrativa de tus postulaciones» / encabezado «Tus postulaciones» (`:91-92`) | **Se queda** | Es el título real de la lista (`candidate/applications-workspace.tsx:55`). |
| Auxiliar de almacén · «Empresa de ejemplo · León, Gto.» · chip «En revisión» (cian) (`:96-98`) | Mismo puesto y empresa · chip **«En proceso»** (cian, estado actual) | Estado real. |
| Ejecutiva de atención · «Empresa de ejemplo · Guadalajara» · chip «Postulada» (`:102-104`) | Mismo puesto y empresa · chip **«Enviada»** (neutro) | Estado real al enviar (`wizard.tsx:248`). |
| Desarrollador backend · «Empresa de ejemplo · Remoto» · chip «Próximo paso» (violeta) (`:108-110`) | Mismo puesto y empresa · chip **«Cerrada»** (neutro, sin tono) | Estado real. Pasa a neutro como en el producto (`application-status.ts:12`, variante `neutral`). |

---

## Notas para la implementación (después de la aprobación)

- `StatsStrip.astro`: agregar `source` a `Stat` (`lib/stage.ts:37`) y un pie con notas enlazadas; actualizar su
  comentario («Values are today's landing copy…»), que dejará de ser cierto.
- Comentarios de cabecera que repiten el texto viejo: `TwoSystems.astro:4` («en tiempo real»), `ValueProps.astro:4,7`
  («scored list», «best match»), `BoardShowcase.astro:5-6` («score pills», «Oferta aceptada»), `index.astro:25`.
- Guardas nuevas en `copy.test.ts` para que no vuelvan: `/\bIA\b|scoring|\d+ ?%/` en el copy de `/` (salvo la banda de
  cifras con fuente) y `/En revisión|Postulada|Próximo paso/` en `/candidatos`.
- `/` sigue sin «/candidatos», «Busca empleo», «Deja tu CV», «Talento PeopleFlow» ni «Sube tu CV» (`copy.test.ts:44`).

## Preguntas para el dueño

1. **«Empezar gratis»** (`index.astro:24`, hero y cierre). No existe facturación y «Plan y facturación» está en
   «Próximamente». ¿Cuál es la política de precio para empresas? Opciones: (a) es gratis y lo seguirá siendo para
   cierto uso → se queda «Empezar gratis» y conviene decir hasta dónde; (b) es gratis solo mientras no haya planes →
   «Empieza sin costo» con una nota; (c) no quieren comprometerse → «Registrar mi empresa» (lo que propongo mientras
   tanto).
2. **«Sin tarjeta»** (`index.astro:68`). Hoy es cierto porque no hay cobro, pero en una landing es una promesa de precio.
   ¿Lo mantienen como política? Si sí, vuelve como «Sin tarjeta de crédito» en el lead del cierre; «sin fricción» se va
   en cualquier caso.
3. **«En tiempo real»** (`TwoSystems.astro:77`, `ValueProps.astro:35`). El inventario no lo confirma: ¿el tablero y la
   lista de postulaciones se actualizan solos cuando llega una postulación o se mueve un candidato, sin recargar? Si sí,
   el puente vuelve a «en tiempo real»; si no, queda «al postularse».
4. **Vacantes privadas.** Solo vi vacantes privadas en procesos de reemplazo. ¿Una vacante normal puede ser privada (no
   sale en la bolsa)? Si existe, es un buen argumento para empresas («Publica en la bolsa o mantenla privada»); hoy no
   lo uso.
5. **Nombre de la última etapa en los mocks.** La columna de fábrica se llama «Placement»; propongo mostrar
   «Contratación» (palabra de la insignia del producto). ¿Prefieren que los mocks usen los nombres de fábrica tal cual
   («Placement», «Screening OK»), o cambiar el nombre de fábrica a «Contratación»?
6. **ManpowerGroup 2026 o 2025.** Propongo el dato más reciente (67 %, «2 de 3», 2026). ¿O prefieren «7 de 10» (2025)?
7. **Talent Board (Norteamérica, 2022)** en `/candidatos`. Es la única cifra sobre falta de respuesta, pero no es de
   México y es de 2022. ¿La usamos con esa aclaración o la cambiamos por la tercera cifra de OCC (86 % de reclutadores
   usa bolsas en línea como medio principal; no habla del candidato)?
8. **Titulares con punto final** (informe P4). Los h1 se quedan por ser ciertos; ¿quitamos los puntos finales de los h2
   («Todo tu proceso en un tablero», «Postúlate y sigue cada proceso») o mantenemos el estilo actual con punto?
