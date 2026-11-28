# Autorrevisión · design/application-flow (P3 · S3)

Fecha: 2026-11-28. Tres artboards HTML autocontenidos (CSS, JS y SVG en línea; sin URLs externas ni fuentes remotas),
generados por `_src/build.mjs` (`node design/application-flow/_src/build.mjs`); edita el generador, no los HTML.
Cada artboard muestra el **mismo estado** en escritorio (1440, shell del candidato con barra lateral) y en teléfono
(390 × 844, con scroll propio para que se vean las barras fijas), en claro y oscuro (control «Oscuro»). Los botones del
producto (Continuar, Atrás, Editar, Enviar, Revisar y enviar, pasos hechos del stepper) cambian de estado.

No se pudieron leer los skills `design` y `gentle-ui-design` (la política de seguridad bloqueó la ruta). Se siguieron
`design/system.md` y las convenciones de `design/notifications/` (design.json + artboards numerados + self-check). La
herramienta de canvas `gentle_design` no está disponible en esta sesión, así que el canvas no se abrió: abre los HTML
directamente en el navegador.

## Lo que se leyó del código (fuente de cada campo y regla)

| Tema | Lo que dice el código | Archivo |
|---|---|---|
| Pasos | `Datos → CV → Preguntas → Resumen`; sin preguntas, `Datos → CV → Resumen` | `features/candidate-applications/wizard.tsx` |
| Datos | Solo nombre completo y correo de la cuenta (`loadMeAction`), de solo lectura | `wizard.tsx` |
| País | Vacante remota con `remote_scope.kind = countries`: aviso «Esta vacante solo acepta postulantes de: …»; sin país o país excluido bloquea «Enviar» con «Completar perfil» / «Cambiar ubicación» | `country-gate.tsx` |
| CV | Obligatorio («Elige un CV para continuar.»); biblioteca con `name`, `size`, `content_type`, `uploaded_at`, `in_use`; subir con FileField (PDF o .docx, 5 MB, 10 CVs) y queda elegido; biblioteca vacía con «Todavía no tienes un CV»; almacenamiento caído; «Comprobar biblioteca» tras subida incierta | `cv-picker.tsx`, `candidate-cvs/model.ts` |
| Preguntas | Tipos `open` (textarea, contador «n de L caracteres», `limits.open_answer_max_length`; el body acepta ≤ 2000) y `single_choice` (ChoiceList). Todas obligatorias. Errores «Responde esta pregunta.», «Elige una opción disponible.», «Tu respuesta supera el límite de caracteres.», «Revisa el formato de tu respuesta.» | `model.ts`, `wizard.tsx` |
| Envío | Clave de idempotencia; `questionnaire_changed` recarga las preguntas; `invalid_answers` marca campos; `cv_unavailable` vuelve a CV; sin respuesta/5xx: «Reintentar» con el mismo cuerpo | `wizard.tsx`, `feedback.ts`, `failure.ts` |
| Resultado | Éxito «Postulación enviada» + toast; `already_applied`, `not_found`, `vacancy_unavailable` (cerrada/pausada), `vacancy_not_accepting_applications`, sesión, rol empresa, cuenta pendiente | `wizard.tsx`, `unavailable-vacancy.tsx` |

## Direcciones

| Artboard | Idea | Estados |
|---|---|---|
| 01 · Una página con resumen fijo | Todo en una página (3 secciones numeradas); panel derecho fijo con la vacante, «Tu postulación» (estado por sección + «Editar») y el único «Enviar». Teléfono: barra inferior «n de 3 listas» + «Revisar y enviar» que abre una hoja con el resumen | Llenando · Sin CV · Faltan respuestas · Lista para enviar · Enviando · Enviada · Error de red · Vacante cerrada · Ya te postulaste (9) |
| 02 · Pasos con tarjeta de vacante | Los mismos 4 pasos con un stepper real (nombre, estado, pasos hechos navegables) y una tarjeta por paso; a la derecha la vacante y lo que ya elegiste; vista previa de metadatos del CV elegido. Teléfono: tira de la vacante, stepper segmentado con nombres, Atrás/Continuar fijos | 1 · Datos · Datos sin país · 2 · CV · CV biblioteca vacía · 3 · Preguntas · Preguntas errores · 4 · Resumen · Enviando · Enviada · Error de red · Vacante cerrada · Ya te postulaste (12) |
| 03 · Una pregunta a la vez | Conversacional: una decisión por pantalla con letra grande; banda de la vacante arriba y mapa vertical de pantallas (escritorio) o barra segmentada (teléfono); revisión con «Editar» por respuesta | Datos · CV · CV biblioteca vacía · Pregunta 1 · Pregunta 2 error · Pregunta 3 abierta · Revisar · Enviando · Enviada · Error de red · Vacante cerrada · Ya te postulaste (12) |

Mi recomendación: **02** si se quiere bajo riesgo (misma lógica del asistente, cambia la presentación) o **01** si se acepta
cambiar el modelo (menos clics, la más rápida para 3 preguntas). 03 brilla en teléfono pero escala mal con muchas preguntas.

## Qué se ejecutó de verdad

`node design/application-flow/_src/check.mjs [--shots]`: Chromium de Playwright y `@axe-core/playwright` tomados de
`frontend/node_modules`; recorre los 3 artboards × todos sus estados (33) × claro y oscuro = 66 corridas, viewport 1480 × 1000.

| Comprobación | Resultado final |
|---|---|
| Errores de JS en consola | 0 |
| axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, incluido contraste), página completa con los dos marcos | 0 violaciones. Al principio: contraste de los controles del artboard en claro (`--brand-decorative-strong` sobre blanco → `--primary-text`), contraste del contenido atenuado al 60 % en «Enviando» (se quitó la opacidad; el bloqueo es `inert` + `aria-busy`), y `target-size` del resumen «Subir otro CV» tapado por la barra del artboard fija (la barra dejó de ser fija) |
| Desborde horizontal | 0 en el marco de 1440 y en el de 390 (elementos fuera del marco y `scrollWidth` del teléfono) |
| Texto recortado (sin elipsis intencional) | 0 |
| Objetivos en el teléfono | todos los botones, enlaces, filas de ChoiceList y `summary` ≥ 44 px (salvo enlaces dentro de una frase, permitidos por WCAG 2.5.8) |
| Revisión visual | capturas de los estados en claro y de los principales en oscuro (`_src/shots/`, 90 PNG; se pueden borrar). Corregido tras verlas: conectores del stepper de 02 que cruzaban el paso actual; resumen de errores de 01 sin viñetas (los dos enlaces se leían como uno); barra inferior del teléfono que no llegaba al fondo cuando el contenido era corto; hueco bajo «Subir otro CV» |

No se ejecutó: lector de pantalla real, zoom al 200 %, movimiento reducido (solo el spinner anima y está dentro de
`prefers-reduced-motion: no-preference`), ni pruebas de teclado automatizadas paso a paso (se revisó el orden del DOM).

## Autorrevisión de UX y accesibilidad

| Criterio | Cómo se cumple |
|---|---|
| Contexto de la vacante siempre visible | 01: tarjeta en el panel fijo (y arriba en el teléfono); 02: tarjeta lateral fija y tira en el teléfono; 03: banda arriba y título/sueldo en la barra superior del teléfono. Logo, título, empresa, «$50,000 MXN quincenal neto», «Remoto · México», «Tiempo completo» |
| Stepper real | 02: `nav` + `ol`, paso actual con `aria-current="step"`, estado en texto («Listo», «En curso», «Pendiente», «2 por responder», «Falta tu país»), pasos hechos son botones con nombre «Datos, listo. Volver a este paso». 03: mapa con la misma semántica. 01: número/palomita por sección + estado en badge con palabra |
| Errores ligados a campos | grupo `fieldset` con `aria-describedby` al error, radios con `aria-invalid`; textarea con `aria-describedby` = contador + error y `aria-invalid`; errores con `role="alert"` e icono (no solo color). 01 añade un resumen de errores enfocable con enlaces que llevan al campo |
| Orden de foco | al cambiar de paso el foco va al encabezado del paso (`tabindex=-1`, como hoy); con errores, al resumen (01) o al primer campo inválido (02, 03, como hoy); la hoja de revisión del teléfono (01) es `role="dialog" aria-modal` con el foco en su título y Escape la cierra |
| Requerido | «Obligatoria» visible junto a cada pregunta (todas lo son en el modelo) y `required` en el control; la sección dice «Las 3 son obligatorias» |
| Botón deshabilitado | no se deshabilita «Enviar» para esconder errores: valida y lleva al campo. Solo «Continuar» en 03 sin CV usa `aria-disabled` con el motivo visible y ligado |
| Teléfono | 390 sin desborde, inputs a 16 px, filas ≥ 56 px (64 px en 03), botones de 44 px, acción principal fija abajo |
| Superficie oscura | ninguna: es un formulario (regla «Superficie oscura (hero)») |

## Autorrevisión del sistema (design/system.md)

- **Colores:** solo tokens de `globals.css` (claro y oscuro con sus valores), los de selección (`--sel`, `--on-sel`, `--edge`) y
  los de sidebar; tintes con `color-mix` de un token. Hex solo en las definiciones de tokens.
- **Componentes:** shell del candidato (inset 22 px, barra lateral 288 px), Card 24 px, Button 18 px (40/44 px), Badge
  (`info` Enviada, `review` En proceso, `neutral` Vacante cerrada, `success`, `danger`, `accent` Sugerido), chips de razón
  `rounded-full`, logo de empresa 48/64/40 px `rounded-xl`, ChoiceList (fila entera, barra de 3 px, marca final de 24 px,
  foco con contorno de 2 px distinto de la selección), FileField y tile de formato (PDF danger, Word info), StateCard
  (tile de 40 px + título + descripción + acciones), Drawer en el teléfono, spinner.

### Desviaciones (para decidir)

1. **Stepper**: el sistema no tiene uno. 02 usa una tarjeta con 4 pasos (punto de 28 px, nombre 14/500, estado 12) y el
   paso actual teñido con el patrón de fila seleccionada; en el teléfono, barras de 4 px con el nombre debajo.
2. **Panel/tarjeta lateral fija** (`position: sticky`) en 01 y 02: sin precedente fuera de Guardadas (vista previa de 400 px).
3. **Resumen de errores** de 01 (marco destructivo de 1.5 px con enlaces): patrón nuevo.
4. **Título de pregunta 26/34** en 03: mayor que el título de página del candidato (24/32 → 28/36); es intencional para la vista conversacional.
5. **Banda de vacante** de 03 a todo el ancho: es una tarjeta, no una franja oscura.
6. **CV preelegido** (01 y 03): hoy hay que tocarlo. Es una decisión de producto, no solo visual.

## Copia: reutilizada del código frente a inventada

**Reutilizada tal cual (o casi):** «Postularme», «Datos», «CV», «Preguntas», «Resumen», «Nombre completo», «Correo electrónico»,
«Selecciona el CV que recibirá el equipo.», «Revisa tus datos, tu CV y tus respuestas antes de enviar.», «Elige un CV para
continuar.», «Todavía no tienes un CV», «Sube tu CV para completar esta postulación. Se agregará a tu biblioteca y quedará
seleccionado para esta vacante.», «Subir un CV nuevo», «Arrastra un archivo o elígelo» / «Elige un archivo», «Elegir archivo»,
«PDF o Word (.docx), hasta 5 MB. 3 de 10 CVs en tu biblioteca. Cada postulación conserva su copia.», «Responde esta pregunta.»,
«Tu respuesta supera el límite de caracteres.», «n de 2000 caracteres», «Continuar», «Atrás», «Enviar postulación», «Enviando…»,
«Reintentar», «Postulación enviada», «Puedes consultarla en Mis postulaciones.», «Ya te postulaste a esta vacante», «Consulta tu
postulación en Mis postulaciones.», «Esta vacante dejó de recibir postulaciones.», «Vacante cerrada», «Ver otras vacantes»,
«Ver vacantes de Trust People Company», «No hubo respuesta del servidor», «Conservamos tus datos. Puedes reintentar de forma segura
sin duplicar la postulación.», «Esta vacante solo acepta postulantes de: México.», «Agrega tu país en tu perfil para postularte.»,
«Completar perfil», «Las preguntas cambiaron…» (no dibujado, se conserva), badges Enviada / En proceso / Vacante cerrada.

**Inventada (revisar):**
- Encabezados: «Postúlate a Software Developer», «Trust People Company · Revisa tus datos, elige tu CV y responde 3 preguntas.»,
  «Tus datos», «Tu CV», «Elige tu CV», «Sube tu CV», «Preguntas de Trust People Company», «Revisa y envía», «Revisa y envía tu
  postulación», «Revisa tu postulación», «Tu postulación», «Paso n de 4», «Antes de empezar», «¿Tus datos están al día?»,
  «¿Con qué CV te postulas?», «Sube el CV que verá la empresa», «Pregunta n de 3 · Obligatoria», «Último paso», «Qué sigue», «CV elegido».
- Ayudas: «Vienen de tu perfil de candidato.», «La empresa los verá tal cual.», «Los tomamos de tu perfil. Así los verá Trust People
  Company.», «Tu perfil indica México, así que puedes postularte.», «¿Algo cambió? Editar perfil. Se abre en una pestaña nueva; al
  volver, actualiza esta sección.», «Para cambiar algo, edita tu perfil. Volverás a este paso con tus avances.», «Sugerimos tu CV más
  reciente. Puedes elegir otro o subir uno nuevo.», «Es obligatorio. «Sugerido» es tu CV más reciente.», «¿No está aquí? Sube un CV
  nuevo», «Subir otro CV», «La empresa recibe una copia; tu biblioteca no cambia.», «Escribe con tus palabras; puedes usar varios
  párrafos.», «Escribe con tus palabras; tres o cuatro líneas bastan.», «Las 3 son obligatorias.», «Obligatoria», «Sin país en tu perfil»,
  «Sube un CV para continuar.», «Si falta algo, te llevamos directo a ese campo.», «o presiona Enter».
- Estados y badges: «Listo», «Falta», «En curso», «Pendiente», «n de 3», «2 por corregir», «2 por responder», «Falta tu país», «Sugerido»,
  «Ya lo usaste», «n de 3 listas», «Faltan 2 preguntas», «Todo listo para enviar», «Están marcadas arriba», «Revisa 2 respuestas antes de
  enviar», «Faltan 2 respuestas. Están marcadas abajo.», «Aún no lo usas en otras postulaciones», «Descargar para revisarlo», «Revisar y enviar», «Sí, continuar», «Editar», «Ir».
- Consentimiento / aviso: «Al enviar, Trust People Company recibirá tus datos, el CV que elegiste y tus respuestas. Tu CV se guarda
  como copia en esta postulación.» (el código no tiene consentimiento; es una línea informativa sin casilla).
- Resultado: «Trust People Company recibió tu postulación a Software Developer el 28 de noviembre de 2026.», los tres pasos de «Qué
  sigue», «Ver mi postulación», «Explorar más vacantes», «Te postulaste el 12 de noviembre de 2026 con «CV Desarrollo».», «No se envió tu
  postulación; tu CV sigue en tu biblioteca.»
- Datos de ejemplo: Valeria Mendoza, correo, teléfono, ubicación, nombres y fechas de CVs, las 3 preguntas y la respuesta abierta.

## Supuestos que la implementación debe confirmar

1. **Teléfono y ubicación en Datos**: hoy solo se muestran nombre y correo. El perfil ya se lee (country gate) y trae `phone` y
   `location`; mostrarlos es solo lectura, pero hay que confirmar que la empresa los ve en la ficha.
2. **«Editar perfil» sin perder avance**: el asistente guarda todo en memoria. Hace falta abrir el perfil en otra pestaña (01) o
   guardar un borrador en `sessionStorage` y volver con `?volver=` (02); 03 lo pone en la primera pantalla, donde aún no hay avance.
3. **«Sugerido»** = el CV con `uploaded_at` más reciente (no existe un CV principal en el modelo). Preelegirlo (01, 03) cambia la regla
   actual de elección explícita.
4. **«Ver mi postulación»**: el envío devuelve `id`; se necesita un enlace profundo a esa postulación en `/candidato/postulaciones`.
5. **«Ya te postulaste» con estado y fecha**: depende de los datos que P2 ya lee para el detalle de la vacante; si no hay datos, cae al
   texto actual sin badge.
6. **Toast de éxito**: se propone quitarlo (la página ya lo dice), lo que además reduce toasts en pantalla (ver S1).
7. Estados no dibujados que se conservan como hoy: carga (esqueleto con la forma del paso), sesión expirada / ingresar, cuenta de
   empresa, cuenta pendiente, almacenamiento de CVs caído, «Comprobar biblioteca», `questionnaire_changed`, `cv_unavailable`, vacante
   pausada y vacante legacy sin postulación en línea.
