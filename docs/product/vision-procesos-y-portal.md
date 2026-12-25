# Visión: el proceso de cada agencia, y su cliente adentro

**Estado:** visión para validar (2026-12-24). El dueño del producto autorizó diseñarla; todavía no autoriza construirla.
**Origen:** [ideas en conversación](ideas-agencias-portal-y-automatizaciones.md), con sus citas.
**Diseño técnico:** [arquitectura](../architecture/procesos-portal-y-automatizaciones.md).

## En una frase

PeopleFlow se adapta a cómo trabaja cada agencia, mete a su cliente en el proceso y deduce lo que pasó de lo que la gente
hace, sin pedirle a nadie que lo reporte.

## Para quién

1. **Primero, agencias de reclutamiento.** Tienen un cliente externo que decide y que tarda en contestar.
2. **Después, empresas que contratan para sí mismas.** Su «cliente» es un área interna; usan las mismas piezas.

## Los principios

| Principio | Qué significa al diseñar |
| --- | --- |
| Deduce, no pregunta | Si el sistema puede saberlo, no hay un campo para llenarlo |
| Uno con el proceso | Un pendiente nace de un paso y se cierra cuando el paso ocurre |
| Flexible, no un molde | Ninguna regla de una agencia queda escrita en el código |
| Sirve sin configurar | Todo trae un valor recomendado; configurar es opcional |
| Siempre hay un responsable | Cada caso dice de quién depende: reclutador, cliente o candidato |
| Las personas deciden sobre personas | Ninguna regla descarta ni contrata sola |

## Cómo se vive

**El reclutador** abre su bandeja y ve lo que depende de él, no una lista que tuvo que escribir. Contesta ahí mismo, sin buscar la
vacante ni al candidato. El calendario muestra lo mismo por fecha, y agenda desde lo que el cliente aprobó. Manda tres candidatos al cliente
desde el pipeline y sabe si los vio. Cuando el cliente contesta, el candidato avanza y aparece el siguiente paso.

**El cliente** recibe un correo, entra sin contraseña y ve a los candidatos que le mandaron. Aprueba o rechaza con un motivo,
desde el teléfono, en un minuto. Más adelante ve también sus vacantes, sus documentos y los tiempos.

**El dueño** elige una plantilla, la ajusta y deja de perseguir reportes: los tiempos son ciertos porque nadie los captura a mano.

## La prueba de las tres agencias

Un diseño entra solo si funciona para las tres. Son perfiles supuestos; faltan entrevistas con agencias reales.

| | Chica: una persona hace todo | Mediana: ventas y reclutamiento | De volumen |
| --- | --- | --- | --- |
| Plantilla | La recomendada, sin tocarla | Perfil muestra, validación interna y visto bueno | Sin visto bueno por candidato |
| Envío al cliente | Uno por uno | En grupo, con validación previa | Grupos grandes, a menudo sin datos personales |
| Pendientes | Todos son suyos | Uno por paso, con un responsable | Por excepción: solo lo atrasado |
| Automatizaciones | Recordar al cliente | Avanzar al aprobar y pedir la entrevista | Mover y avisar en cantidad |
| Portal | Solo aprobar | Aprobar, documentos y tiempos | Sobre todo avance y cobertura |
| Riesgo si fallamos | Lo siente como trabajo extra | No refleja su proceso y vuelve al correo | Tiene que hacer clic mil veces |

**Lo que esta prueba obliga a respetar:** el visto bueno es opcional, la validación interna es opcional, todo envío acepta uno
o varios candidatos y ninguna pantalla supone que haya más de un usuario.

## El proceso conocido, con las piezas que ya existen

El recorrido de la agencia que se conoce por dentro entra **sin subir el límite de tres columnas propias**, porque los subestados
de «En proceso» admiten hasta 50:

| Paso real | Cómo se representa |
| --- | --- |
| Levantamiento con el cliente | Datos y acuerdos de la vacante |
| Perfil muestra en 24 horas | Paso opcional de una plantilla. No entra en la entrega 1: hoy solo se conoce una agencia que lo hace |
| Búsqueda | Nuevos, Screening, Screening OK |
| Validación interna | Columna propia |
| Visto bueno del cliente | Columna propia + envío al cliente |
| Entrevista con el cliente | Columna propia + entrevista |
| Oferta, fecha de ingreso, primer día | Subestados de «En proceso» |
| Placement | Placement: recién aquí cuenta como contratado |
| Cobro y garantía | Condiciones comerciales |

## Lo que no es

- No es un gestor de tareas de uso general. El uso libre llega al final, si alguien lo pide.
- No es un constructor de flujos con ramas y cajas. Son reglas de una línea: cuando, si, entonces.
- No emite facturas fiscales. Guarda condiciones, cobros y garantía.
- No es un portal público. Todo acceso del cliente es privado y se puede cortar.

## Orden de entrega

Cada entrega sirve sola y deja una pieza que usa la siguiente.

| # | Entrega | Dolor que quita |
| --- | --- | --- |
| 1 | Visto bueno del cliente por enlace, con recordatorios | Clientes que no contestan |
| 2 | Bandeja: pendientes y mensajes en un solo lugar | «Pensé que lo llamabas vos» |
| 3 | Entrevistas y calendario: invitación por correo; después, Google Calendar opcional | Entrevistas olvidadas |
| 4 | Plantillas de proceso por empresa y por cliente | Un sistema que no se parece a la agencia |
| 5 | Automatizaciones configurables | Etapas sin mover |
| 6 | Portal completo: vacantes, documentos, acuerdos y tiempos | Reportes y acuerdos perdidos |
| 7 | Condiciones comerciales, cobros y garantía | «¿Cuánto dijo el cliente al principio?» |

Las automatizaciones van quintas a propósito: un motor de reglas sin hechos confiables ni acciones útiles no tiene qué mover.
Las entregas 1 a 4 construyen justo eso.

## Cómo sabremos que funciona

- **Respuesta del cliente:** horas entre el envío y la decisión, y qué parte contesta sin que lo llamen.
- **Etapas al día:** qué parte de los movimientos ocurre el mismo día del hecho, y no juntos al final.
- **Adopción sin configurar:** qué parte de las agencias usa la plantilla recomendada casi sin cambios.

## Lo que todavía es una apuesta

- Que las agencias elijan PeopleFlow por el conjunto y no por el portal, que otros ya ofrecen.
- Que el cliente prefiera un enlace antes que contestar por correo o WhatsApp.
- Que tres perfiles supuestos representen al mercado.

**Se comprueba barato:** hay prototipos que se pueden usar en `design/client-approval/`. Mostrarlos a agencias reales no es un
requisito, porque será difícil: los prueba primero el dueño del producto, que trabajó en una.
