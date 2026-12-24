# Novedades del candidato · reglas para cada caso límite

Base: artboard 02 «Una columna de novedades» (elegido en L14). Estas reglas valen para la tarjeta «Novedades» completa:
«Por hacer», «Lo que pasó con tus postulaciones» y «Para ti esta semana». El artboard
`03-novedades-casos-limite.html` dibuja cada regla a 1440 (claro y oscuro), 390 y 360 con texto al 115 %.

## 1. Textos largos

- **Regla general.** Ningún texto empuja ni tapa una acción: el texto vive en una columna que se encoge
  (`minmax(0,1fr)`) y las acciones en columnas o filas propias de ancho fijo. Cuando un texto se corta, el texto completo
  sigue en la página (lo lee el lector de pantalla) y aparece entero en el destino (detalle de la vacante o de la
  postulación). No usamos `title` como única forma de leerlo: en el celular no existe.
- **Título de la vacante** («Para ti»): se parte en líneas; máximo **2 líneas en escritorio y 3 en celular**, luego «…».
- **Empresa**: siempre en su propia línea, **1 línea** con «…» (escritorio y celular). Ejemplo: «Corporativo Internacional
  de Servicios Logísticos y Aduanales del Pacífico, S.A.P.I. de C.V.» → «Corporativo Internacional de Servicios Logís…».
- **Ubicación · modalidad · sueldo**: la ubicación ocupa como máximo **1 línea** y se corta con «…»; modalidad y sueldo
  **nunca se cortan**: si no caben junto a la ubicación, bajan a la línea siguiente.
- **Eventos** («Por hacer» y «Lo que pasó»), cambio respecto a 02: la primera línea dice **qué pasó** con un texto fijo y
  corto que nunca se corta («Te respondieron en 2 días», «Mensaje nuevo», «Evaluación pendiente»). Los nombres van
  debajo: **vacante** en 1 línea (2 en celular) y **empresa · hora** en 1 línea, donde solo la empresa se corta y la hora
  nunca. En celular la hora va en su propia línea para que la empresa tenga la fila entera. Así un nombre largo nunca
  esconde lo que pasó.
- **Mensajes**: vista previa entre comillas, **1 línea en escritorio y 2 en celular**; el mensaje completo se abre con
  «Leer mensaje» en la postulación.
- **Nombre de la evaluación**: 1 línea (2 en celular) con «…»; el nombre completo está en la pantalla de la evaluación.
- **Celular**: la acción de cada evento pasa a su propia fila debajo del texto, alineada a la izquierda; la primera de
  «Por hacer» ocupa todo el ancho.

## 2. Requisitos en «Para ti»

- **Orden**: primero lo que **no cumples** (✗), luego lo que **cumples** (✓) y al final lo que **no sabemos** (?). Dentro de
  cada grupo, el orden en que la empresa los publicó (idioma, experiencia, estudios, habilidades, ubicación).
- **Cuántos se ven**: los que caben en **1 fila en escritorio** y **2 filas en celular**, nunca más de 6. Si sobran, el
  último lugar de la última fila es el botón **«+N más»**.
- **«+N más»** abre la lista completa **ahí mismo** (no lleva al detalle) y cambia a «Ver menos»; el foco se queda en el
  botón y `aria-expanded` cambia. Abierta, la lista se parte en las filas que necesite. Área táctil de 44 px.
- **0 requisitos**: no hay fila de chips ni nivel; en su lugar «La empresa no publicó requisitos». Esas vacantes van al
  final de la lista.
- **1, 3, 6, 12**: se ven completas si caben; con 12 en escritorio se ven 4 o 5 y «+8 más» o «+7 más».
- **Chip largo**: el texto visible se corta a los **28 caracteres** con «…»; el texto completo está en el chip para el
  lector de pantalla. En el ✗ con nota («3 años de experiencia · tienes 2») la nota nunca se corta; se corta la etiqueta.
- **A 360**: los chips empiezan en el borde izquierdo del contenido (bajo el logo, no bajo el título), con 6 px entre ellos;
  en celular ningún chip es más ancho que la fila menos el lugar de «+N más», así un chip largo nunca deja sola a la
  segunda fila.
- **El nivel se calcula con todos los requisitos**, no solo con los visibles: Alto = cumples todos; Medio = te falta uno;
  Bajo = te faltan dos o más. Si hay alguno «?», no hay nivel: «Agrega tu inglés para ver tu encaje» (o «Completa 2 datos
  para ver tu encaje»).
- **Lector de pantalla**: cada vacante lleva un resumen completo antes de los chips, aunque estén ocultos:
  «Encaje medio: cumples 5 de 6 requisitos. Te falta: Power BI.» · «Encaje alto: cumples los 5 requisitos.» ·
  «Encaje sin calcular: falta tu nivel de inglés. Cumples 4 de 5.»

## 3. Números, plurales, fechas y sueldo

- **Cuentas**: 0 → texto de estado vacío, nunca «0 novedades». 1 → singular. De 2 a 999 → la cifra («24 vacantes»).
  Más de 999 → «999+», y el botón dice «Ver todas» en lugar de «Ver las 1,250».
- **Plurales**: vacante nueva / vacantes nuevas, cambio / cambios, pendiente / pendientes, requisito / requisitos,
  novedad / novedades. «Hace 1 día» se escribe «ayer».
- **Fechas**: hoy → «hoy, 9:40»; ayer → «ayer, 18:05»; esta semana → «lunes 14»; antes → «10 dic»; otro año → «10 dic
  2025». Hora en 24 h, como en 02. Grupos por día: «Hoy», «Ayer», «Lunes 14», «10 dic».
- **Publicada**: «Publicada hoy», «Publicada ayer», «Publicada hace N días» (2–6), «Publicada hace 1 semana», «hace N
  semanas».
- **Vencimiento**: «vence hoy», «vence mañana», «vence el jueves 17»; ya pasado → «venció el lunes 14».
- **Sueldo**: si no se publicó, el dato no aparece (nunca «$0» ni «A convenir»). Rango «$22,000–26,000 al mes»; uno solo
  «$15,000 al mes»; grande con todas sus cifras «$185,000–220,000 al mes» (nunca «185k»); por hora «$95 por hora»; anual
  «$1,200,000 al año»; dólares «US$4,000–5,000 al mes».
- **Postulantes** (nunca la cifra exacta): «menos de 10 postulantes», «entre 10 y 24», «entre 25 y 49», «50 o más».

## 4. Eventos y combinaciones

- **Solo el último cambio de cada postulación** desde tu última visita. Si hubo más, la fila lo dice: «Último de 3
  cambios desde el lunes». El resto está en el historial de la postulación.
- **Respuesta**: «Te respondieron en 2 días» / «Te respondieron el mismo día» → «Ver postulación».
- **Paso a proceso**: «Pasaste a «En proceso»» → «Ver postulación». Si llegó junto con la respuesta, es una sola fila.
- **Cerrada con mensaje**: «Cerraron tu postulación» + vista previa → «Leer mensaje», va a «Por hacer» mientras no lo leas.
- **Cerrada sin mensaje**: «Cerraron tu postulación · sin mensaje» → «Ver parecidas», va a «Lo que pasó».
- **Mensaje nuevo** (sin cierre): «Mensaje nuevo» + vista previa → «Leer mensaje», en «Por hacer».
- **Evaluación pendiente**: en «Por hacer». **Vence hoy** → va primero, «vence hoy» con ícono de reloj y color de aviso
  (texto, no rojo). **Vencida** → sale de «Por hacer» y pasa a «Lo que pasó»: «Venció el plazo de la evaluación» →
  «Ver postulación», sin culpa ni pérdida. **Completada** → sale de «Por hacer» y no es novedad (la hiciste tú).
- **Vacante guardada que se cerró**: en «Lo que pasó»: «Cerró una vacante que guardaste» → «Ver parecidas». Si está en
  «Para ti» en ese momento, la fila dice «Ya no recibe postulaciones» y deja de ser enlace de postulación.
- **Leído / no leído**: lo no leído lleva un punto y texto en 600; al leerlo, sale de «Por hacer» y queda en «Lo que pasó»
  sin punto. «Ya lo viste» = lo abriste en cualquier dispositivo.
- **Orden de «Por hacer»**: evaluaciones por vencimiento (hoy primero), luego mensajes sin leer (el más reciente primero),
  luego el dato de perfil que más vacantes desbloquea. Solo la primera lleva botón sólido. Se ven 3; el resto con «Ver N
  pendientes más».
- **Orden de «Lo que pasó»**: por día, el más reciente arriba; dentro del día, por hora.
- **«Ver N más»**: se ven 4 cambios. El botón abre hasta 20 más ahí mismo y cambia a «Ver menos»; al abrir, el foco pasa
  al primer cambio nuevo; al cerrar, vuelve al botón. Con más de 24, al final aparece «Ver los 52 en Postulaciones».

## 5. Estados

- **Primera visita** (no hay última visita): el título es «Novedades de tu búsqueda». «Lo que pasó» explica qué aparecerá
  ahí; «Para ti» muestra las más recientes sin ✓ ni ✗ y una sola invitación a completar el perfil.
- **Perfil incompleto, dato por dato** (una sola invitación a la vez, la que más vacantes desbloquea):
  experiencia → los requisitos de años salen con «?»; habilidades → las habilidades salen con «?»; idiomas → el idioma sale
  con «?»; estudios → los estudios salen con «?»; ubicación → no filtramos por ciudad y se listan remotas y de todo el país,
  con «Agrega tu ciudad para ver vacantes cerca de ti». Texto: «Agrega tu nivel de inglés · verás tu encaje en +12
  vacantes».
- **Nada nuevo**: cada grupo con su texto tranquilo («Sin cambios desde el lunes»). Si los tres están vacíos, la tarjeta
  se resume en una sola línea con lo que sigue abierto y un enlace.
- **Cargando**: el encabezado ya tiene su texto; cada grupo muestra esqueletos con la misma altura que sus filas
  (3 eventos, 2 vacantes). `aria-busy="true"` y «Cargando novedades» para el lector de pantalla. Sin ruedita.
- **Falla un bloque**: solo ese grupo cambia a «No pudimos cargar tus vacantes para ti.» + «Reintentar»; los demás
  se ven normales. La línea del encabezado omite la cifra que no tenemos.
- **Sin conexión**: arriba de la tarjeta, «Sin conexión. Ves lo que cargamos a las 9:40.»; guardar queda en pausa
  (`aria-disabled`, «Necesitas conexión para guardar») y «Reintentar» aparece al volver la conexión.
- **50 o más**: el encabezado dice la cifra real hasta 999 («52 cambios»); la lista nunca pasa de 24 filas en el
  dashboard y remite a Postulaciones.
- **Movimiento reducido**: sin pulso en esqueletos, sin animación al abrir «Ver más» ni al aparecer el aviso.

## 6. Interacciones

- **Guardar desde «Para ti»** (optimista): el ícono se rellena al instante, `aria-pressed="true"` y el nombre cambia a
  «Quitar de guardadas: Analista de Datos Jr». Si falla, el ícono vuelve a como estaba y aparece un aviso: «No pudimos
  guardar «Analista de Datos Jr».» + «Reintentar». Quitar funciona igual, con «Deshacer» en el aviso.
- **Estados de cada control**: reposo, encima (fondo `--muted`), foco (anillo de 2 px del color de marca, separado
  2 px), presionado (fondo `--muted` más oscuro), deshabilitado (texto atenuado y motivo escrito).
- **Áreas táctiles**: todo lo que se toca mide al menos 44 × 44 px, incluidos «+N más», guardar y «Cómo se calcula».
- **«Cómo se calcula»**: en escritorio, ventana flotante pegada al botón; en celular (menos de 640 px), hoja que sube
  desde abajo con título, botón «Cerrar» de 44 px y fondo atenuado. En ambos, Escape o «Cerrar» la cierra y el foco
  vuelve al botón.
- **Toda la fila de la vacante es enlace** (el título se estira), pero guardar, «+N más» y «Agrega tu…» quedan encima y
  tienen su propia acción.

## 7. Lector de pantalla y teclado

- **Orden del foco**: Postulaciones (encabezado) → acciones de «Por hacer» en orden → acciones de «Lo que pasó» →
  «Ver N más» → «Cómo se calcula» → «Ver las 7» → por cada vacante: título, «Agrega tu…» si existe, guardar, «+N más».
- **Nombres**: cada vacante es un `article` nombrado por su título; su resumen de encaje va primero. Cada evento lee
  «qué pasó, vacante, empresa, cuándo» y su acción lleva el nombre de la vacante («Leer mensaje de Analista de
  Cobranza»). Los grupos por día son listas con nombre («Hoy»).
- **Avisos** (guardado, error) en una región `aria-live="polite"`.

## Preguntas abiertas

1. ¿Las empresas tienen un nombre corto o comercial? Con él, los nombres largos casi nunca se cortarían.
2. Con muchos requisitos (12), ¿«te faltan dos o más» sigue siendo «Bajo», o debería ser proporcional?
3. ¿Horas en 24 h (como 02) o «9:40 a. m.»?
4. ¿El sueldo anual se muestra anual o lo pasamos a mensual?
