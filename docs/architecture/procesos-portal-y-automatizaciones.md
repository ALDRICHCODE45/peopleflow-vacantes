# Arquitectura: procesos, portal del cliente y automatizaciones

**Estado:** propuesta (2026-12-24), sin implementar. Los contratos de cada entrega se escriben aparte en `docs/contracts/`.
**Visión de producto:** [vision-procesos-y-portal.md](../product/vision-procesos-y-portal.md).
**Base revisada:** `origin/main` en `5ff85929`, migraciones hasta la 00074.

## Decisiones del dueño del producto (2026-12-24)

| # | Decisión |
| --- | --- |
| D1 | Al aprobar el cliente, el candidato **avanza solo** y se puede deshacer |
| D2 | El cliente entra con un **enlace por correo, sin contraseña** |
| D3 | Pueden pedir una vacante y usar el portal un **cliente o un área interna** |
| D4 | Las automatizaciones de la empresa las crea **el dueño**; el responsable las apaga o ajusta en su vacante |

## 1. La decisión central

Son seis piezas chicas que se combinan. Ninguna es «el sistema de agencias».

```mermaid
flowchart LR
  A[Acción de una persona] --> H[Hecho]
  T[Reloj] --> H
  H --> P[Pendientes]
  H --> R[Reglas]
  H --> N[Avisos]
  R -->|sola| C[Casos de uso existentes]
  R -->|sugerir| P
  R -->|avisar| N
  P -->|la persona acepta| C
  C --> H
```

| Pieza | Responsabilidad única | Quién la reutiliza |
| --- | --- | --- |
| **Hecho** | Decir qué pasó, una vez, en la misma transacción | Pendientes, reglas, simulación |
| **Cliente** | Quién pide la vacante, sus contactos y sus permisos | Portal, acuerdos, condiciones, métricas |
| **Envío** | Mostrarle algo al cliente y guardar su respuesta | Visto bueno y grupos; perfil muestra si una plantilla lo pide |
| **Pendiente** | Decir qué falta y de quién depende | La bandeja, el calendario y las sugerencias de reglas |
| **Plantilla** | Describir el proceso de una empresa o de un cliente | Vacantes nuevas |
| **Regla** | Cuando, si, entonces | Todo lo anterior |

**La regla de dependencias:** el pipeline, los envíos y las entrevistas no saben que existen las reglas ni los pendientes.
Emiten hechos y ofrecen casos de uso. Así, quitar las automatizaciones no rompe nada.

## 2. Lo que ya existe y se aprovecha

| Existe | Dónde | Uso |
| --- | --- | --- |
| Captura en la misma transacción que la auditoría | `notifications/capture/capture.go` | Modelo para capturar hechos |
| Bucle con reintentos y `SKIP LOCKED` | `notifications/fanout/loop.go` | Modelo para consumirlos sin cola externa |
| Planificador de vencimientos | `notifications/schedule/` | Modelo para el reloj |
| Gancho de entrada a etapa | `applications/application/v2/stage_entry.go` | Sigue solo para la invitación psicométrica |
| Movimiento con control de versión | `applications/application/board/movement.go` | Única forma de mover, también para las reglas |
| Función fija por etapa (`kind`) | `jobs/application/pipelineconfig/config.go` | Las reglas no dependen de nombres |
| Token guardado como SHA-256, con vencimiento y revocación | migraciones 00050 y 00057 | Enlaces del portal |
| Límite de peticiones | `internal/runtime/ratelimit/` | Rutas públicas del portal |
| Documentos con versiones | migración 00064 | Documentos compartidos |
| «Necesita atención»: vencidas y candidatos detenidos | `docs/contracts/company-dashboard-v2.md` §3.2 | La bandeja la muestra, no la recalcula |

## 3. Las piezas

Todas las tablas llevan `company_id`, y toda consulta filtra por él, como hoy.

### 3.1 Hechos

```text
process_events            id, company_id, type, subject_type, subject_id, vacancy_id?, participation_id?,
                          actor_kind (user | client_contact | candidate | system), actor_id?,
                          correlation_id, depth, payload, occurred_at
process_event_deliveries  event_id, consumer, attempts, next_attempt_at, processed_at, failed
                          PK (event_id, consumer)
```

- Se escriben en la transacción del cambio. Si falla la captura, no hay cambio.
- `payload` lleva solo identificadores y valores cerrados. Nunca nombres, correos ni comentarios.
- Una fila de entrega por consumidor: que las reglas fallen no frena los pendientes.
- Entrega **al menos una vez**; cada consumidor es idempotente.
- Retención propuesta: 180 días, igual que las notificaciones.

**Por qué no usar `notification_events`:** exige vacante, tiene un solo consumidor y su forma depende de los avisos. Se deja
como está, porque funciona. Migrarla solo se justifica si mantener las dos cuesta más.

**Por qué no una cola externa:** Postgres ya da la garantía que importa, que el hecho y el cambio se guarden juntos. Se revisa
si el atraso medido de los consumidores pasa de un minuto de forma sostenida.

### 3.2 Cliente

```text
clients          requester_id PK → job_draft_requesters, company_id, portal_settings, version
client_contacts  id, company_id, client_id, full_name, email, phone?, can_decide, disabled_at
                 UNIQUE (client_id, email) entre los activos
```

- **Extiende el catálogo actual, no lo reemplaza.** El identificador ya vive en los borradores y en las métricas; se conserva.
- Sirve igual para un área interna: el tipo cambia el texto, no el comportamiento. Por eso `clients` admite los dos tipos a propósito.
- Hoy `job_drafts.requester_id` no tiene llave foránea hacia el catálogo; `clients` y los envíos sí la llevan.
- Un contacto **no es un usuario**. `company_members` admite una sola empresa por usuario, y la misma persona puede ser cliente
  de dos agencias. Cada agencia tiene su propio contacto y ninguna se entera de la otra.

### 3.3 Acceso al portal

```text
client_access_links     id, contact_id, token_sha256, purpose, target_id?, expires_at, used_at, revoked_at
client_portal_sessions  id, contact_id, token_sha256, expires_at, last_seen_at, revoked_at
```

1. El correo lleva un enlace de un solo uso.
2. **Abrirlo no lo gasta.** Los filtros de correo abren enlaces solos; el uso ocurre al pulsar «Entrar».
3. Al entrar se crea una sesión propia del portal, en una cookie `HttpOnly`, `Secure` y `SameSite=Lax`.
4. Si venció, el portal manda uno nuevo **al correo registrado**, y responde lo mismo exista o no el contacto.
5. Desactivar un contacto corta sus sesiones y enlaces en el momento.

Reglas de seguridad:

- El portal vive en `/v2/portal/*`, con su propio middleware. Una sesión del portal no sirve en las rutas de la empresa, ni al revés.
- **Respuestas propias, armadas con una lista de campos permitidos.** Nunca se reutiliza la respuesta interna ocultando campos:
  así, un campo interno nuevo no se filtra solo.
- Respuestas con `no-store`; páginas con `noindex` y `Referrer-Policy: no-referrer`.
- Un recurso ajeno responde 404, no 403.

### 3.4 Envío al cliente

```text
client_submissions       id, company_id, vacancy_id, client_id, participation_id, batch_id,
                         purpose (approval), status, disclosed_fields, cv_version_ref?,
                         consent_basis, sent_by, sent_at, due_at?, first_viewed_at?,
                         decided_by_contact?, decided_at?, decision_reason?, comment?, version
client_submission_views  submission_id, contact_id, viewed_at
```

```mermaid
stateDiagram-v2
  [*] --> sent: enviar
  sent --> approved: el cliente aprueba
  sent --> rejected: el cliente rechaza con motivo
  sent --> withdrawn: la agencia lo retira
  approved --> [*]
  rejected --> [*]
  withdrawn --> [*]
```

- La decisión es final. Cambiar de opinión es un envío nuevo, y la historia queda completa.
- Un solo envío abierto por participación, cliente y propósito.
- Varios candidatos comparten `batch_id`: un correo, una decisión por candidato.
- `disclosed_fields` y la versión del CV se congelan al enviar: el cliente ve lo que la agencia decidió mostrar ese día (DOC-7).
- **El rechazo del cliente no descarta al candidato.** Crea un pendiente; el descarte lo hace una persona, con motivo (PIPE-12).
- Retirar un envío corta el acceso a esos datos en el portal. No borra lo que el cliente ya haya descargado.

### 3.5 Pendientes

```text
work_items  id, company_id, type, vacancy_id?, participation_id?, submission_id?, interview_id?,
            waiting_on (member | client | candidate), assignee_user_id?,
            source (step | rule | manual), proposed_action?, due_at?, snoozed_until?,
            status (open | done | cancelled), closed_by_event_id?, dedupe_key
            UNIQUE (company_id, dedupe_key) WHERE status = 'open'
```

- Cada tipo declara en código **qué hecho lo abre y qué hecho lo cierra**. Esa tabla es el corazón de la pieza:

  | Tipo | Lo abre | Lo cierra | Depende de |
  | --- | --- | --- | --- |
  | Esperar respuesta del cliente | Envío hecho | Decisión o retiro | Cliente |
  | Agendar entrevista | Envío aprobado | Entrevista agendada | Reclutador |
  | Resolver rechazo del cliente | Envío rechazado | Descarte o cambio de etapa | Reclutador |
  | Registrar resultado de la entrevista | Terminó la entrevista | Resultado o cambio de etapa | Reclutador |

- **Un pendiente que depende del equipo tiene exactamente un responsable.** Por defecto, quien hizo la acción; si no aplica, el
  responsable de la vacante. En un equipo sin responsable aparece como «sin tomar», con un botón para tomarlo.
- Hacer, revisar y validar son tres pendientes seguidos, no tres campos de uno solo.
- Reasignar la vacante reasigna sus pendientes abiertos, con el mismo tramo de asignación.
- Los pendientes se pueden reconstruir desde los hechos retenidos. La pantalla quita el elemento al completar la acción; la base lo
  confirma en el siguiente ciclo, de unos dos segundos.

**La bandeja** es la pantalla de esta pieza, y reemplaza la idea de «Mi día» (pedido del dueño del producto, 2026-12-24). Es una consulta
sobre esta tabla, los mensajes de los envíos y «Necesita atención». No guarda nada propio.

- Cuatro vistas: por hacer, esperando, pospuestos y hechos. Se filtra por cliente.
- Cada elemento se resuelve ahí mismo, y contestar lo cierra.
- Una respuesta al cliente y una nota del equipo son dos cosas distintas en los datos, no una marca: así una nota no llega al cliente.
- La campana avisa que algo pasó y se olvida; la bandeja guarda lo que te toca hasta que se resuelve.

### 3.6 Plantillas de proceso

```text
process_templates          id, company_id, client_id?, name, is_default, current_version, archived_at
process_template_versions  template_id, version, schema_version, definition, created_by, created_at
```

- `definition` contiene etapas, subestados, datos visibles para el cliente y reglas incluidas, con un validador en Go.
- Se resuelve al crear la vacante, en este orden: elegida a mano, la del cliente, la de la empresa, la recomendada.
- **La vacante recibe una copia**, con la plantilla y la versión de origen anotadas. Cambiar la plantilla nunca altera una vacante
  en curso; así también se respetan los hitos ya alcanzados (PIPE-17).
- **Se agrega un propósito opcional a cada paso**: `internal_validation`, `client_review`, `client_interview`, `offer`,
  `start_date`, `first_day`. Hoy todas las columnas propias son `custom`, y una regla no podría distinguirlas sin mirar el nombre.
- Un paso es una etapa o un subestado de «En proceso». Se mantienen los límites actuales: tres columnas propias (PIPE-4) y 50
  subestados.

### 3.7 Reglas

```text
automation_rules  id, company_id, scope (company | client | vacancy), scope_id?, name, enabled,
                  mode (auto | suggest | notify), trigger, conditions, actions, priority, version
automation_runs   id, rule_id, rule_version, event_id, correlation_id, depth,
                  outcome (done | suggested | skipped | failed), reason, undone_at?
                  UNIQUE (rule_id, event_id)
```

**Los disparadores, condiciones y acciones son catálogos cerrados en código.** Cada entrada declara su nombre, sus parámetros, su
validador y su modo máximo. Agregar una acción es agregar una entrada, sin tocar el motor. No hay expresiones ni código escrito
por el usuario.

Garantías del motor:

1. **Misma puerta que una persona.** Cada acción llama al caso de uso existente, con todas sus validaciones: control de versión,
   confirmaciones y no saltarse etapas obligatorias (PIPE-11). Solo cambia quién autoriza: en vez de la membresía de un usuario,
   vale una regla activa de esa empresa cuyo alcance incluye la vacante. Una regla sin alcance válido no se ejecuta.
2. **Vuelve a mirar antes de actuar.** Comprueba las condiciones y la versión al ejecutar. Si alguien ya movió al candidato, la
   ejecución queda `skipped` con el motivo.
3. **No hay bucles.** Los hechos causados por una regla heredan `correlation_id` y suman `depth`. Se corta a profundidad 3, y una
   regla actúa una sola vez por participación en cada cadena.
4. **No se repite.** Una regla corre una vez por hecho. Los correos llevan clave de deduplicación.
5. **Todo se explica.** El historial dice qué regla movió al candidato y desde qué hecho.
6. **Se puede deshacer** un movimiento, si nada cambió después. Hoy solo existe recuperar de «Descartados», así que esta operación
   es nueva: un movimiento hacia atrás, enlazado al original. No borra un correo enviado ni una entrega ya cumplida (DEL-2).
7. **Se prueba antes.** La simulación corre la regla sobre los hechos retenidos y muestra qué habría hecho, sin ejecutarla.

**Sugerir no es un mecanismo nuevo:** crea un pendiente con `proposed_action`. Aceptarlo ejecuta el mismo caso de uso.

Modo máximo por acción:

| Acción | Máximo | Motivo |
| --- | --- | --- |
| Avisar al equipo, crear un pendiente | Sola | Sin consecuencias externas |
| Mover entre etapas intermedias | Sola | Se puede deshacer |
| Mover a la etapa que cuenta como entrega | Sola, con aviso al activar | DEL-1: cumple la entrega, y deshacer no la borra |
| Recordar al cliente un envío abierto | Sola | Ya se le había escrito; con tope de recordatorios |
| Enviar un candidato al cliente | Sugerir | Entrega datos personales |
| Escribirle al candidato | Sugerir | INT-3: el reclutador decide cuándo se lo contacta |
| Descartar | Sugerir | INT-22; ver también el artículo 26 en §4 |
| Mover a Placement | Sugerir | DEL-4: confirma la contratación |
| Cerrar una vacante | No disponible | VAC-8: el cierre es manual |

**Tiempo:** «pasan 2 días sin respuesta» es un hecho más. El planificador emite `submission.overdue` una vez por vencimiento, con
días hábiles y hora de la Ciudad de México. Las reglas no consultan el reloj.

**Una regla que no aplica se ve.** Si pide un paso que la vacante no tiene, aparece como «no aplica aquí»; nunca falla en silencio.

### 3.8 Entrevistas

```text
interviews              id, company_id, vacancy_id, participation_id, starts_at, ends_at, timezone,
                        location_kind, location, status, sequence, outcome?, version
interview_participants  interview_id, kind (member | client_contact | candidate), ref_id, response
calendar_links          interview_id, provider, external_id, sync_state
```

- La entrevista vive en PeopleFlow. El calendario es una copia detrás de una interfaz `CalendarProvider`.
- **Primero, invitación `.ics` por correo:** funciona con los calendarios comunes y no pide permisos a nadie.
- **El calendario es otra vista de lo mismo:** entrevistas, fechas límite y pendientes con fecha. Se agenda desde «Por agendar», que
  sale de las aprobaciones, y propone los días que el cliente eligió al responder (`availability_days` en el envío).
- Mover una entrevista avisa a otras personas, así que siempre se confirma. Las invitaciones salen un minuto después de agendar.
- De Google solo se lee ocupado o libre, y solo lo ve su dueño. Es opcional.
- En computadora, semana; en el celular, agenda por día. Motor por evaluar en la entrega 3: `react-big-calendar` (MIT, admite React 19),
  detrás de un componente propio y con `date-fns`, que ya usamos. `shadcn-ui-big-calendar` es una capa de estilos sobre él, hecha
  con React 18 y `moment`. Hay que medir cuánto pesa: declara `moment`, `luxon`, `lodash` y `globalize`.
- **Después, Google Calendar.** Puede exigir que Google verifique la aplicación; el permiso exacto y su clasificación se confirman
  antes de comprometer una fecha. Los tokens se guardan cifrados.
- Invitar al candidato es contactarlo, así que lo confirma una persona.

### 3.9 Acuerdos, documentos y condiciones

```text
client_agreements  id, client_id, vacancy_id?, topic, body, said_by_contact?, agreed_on, document_id?, supersedes_id?
document_shares    id, document_version_id, client_id, shared_by, shared_at, revoked_at?
commercial_terms   id, client_id, vacancy_id?, version, fee_kind, fee_value, credit_days, guarantee_days, currency
placement_billing  participation_id, terms_snapshot, salary_amount, salary_basis, client_amount, status
```

- Un acuerdo no se edita: uno nuevo reemplaza al anterior, y así se responde qué se dijo al principio.
- Se comparte **una versión** de un documento. Subir otra no la publica sola.
- Las condiciones se congelan al llegar a Placement. El dinero se guarda en centavos enteros, con su moneda.

## 4. Datos personales

Lectura del texto vigente de la [LFPDPPP](http://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf) (última reforma: 14 de noviembre de
2025). **No es asesoría legal: un abogado tiene que validarlo antes de la entrega 1.**

| Lo que dice la ley | Efecto en el diseño |
| --- | --- |
| Comunicar datos a un tercero es una transferencia (art. 2, XX) | Cada envío guarda qué datos se dieron, a quién y cuándo |
| El tratamiento requiere consentimiento, con excepciones (arts. 7, 9 y 36) | `consent_basis` es obligatorio en cada envío |
| Los datos financieros piden consentimiento expreso (art. 7) | El sueldo actual y el esperado van ocultos por defecto |
| Al tercero se le comunica el aviso y sus finalidades (art. 35) | El portal lo muestra antes de los primeros datos |
| Una cancelación se comunica a quien recibió los datos (art. 24) | Los envíos dicen a qué clientes hay que avisar |
| Alguien es identificable también de forma indirecta (art. 2, V) | La vista sin datos no incluye empresas, fechas exactas ni textos libres |
| Puede oponerse a evaluaciones automatizadas que lo afecten (art. 26, II) | Ninguna regla descarta ni contrata sola |

**Vista sin datos personales:** puesto profesional, rango de experiencia, habilidades del catálogo, estado y etapa visible. Nada más.

**Bloqueo conocido:** el aviso de privacidad publicado es provisional, y no hay registro de aceptación. La entrega 1 puede
construirse, pero **no debe usarse con candidatos reales** hasta resolver los dos.

## 5. Cómo se organiza el código

Backend, una carpeta por pieza en `backend/internal/features/`, con las capas de siempre:

| Módulo | Puede llamar a | No conoce |
| --- | --- | --- |
| `processevents` | Nadie | A sus consumidores |
| `clients` | Nadie | El portal |
| `submissions` | `clients`, `applications` por interfaz | Pendientes y reglas |
| `clientportal` | `clients`, `submissions` por interfaz | Las rutas de empresa |
| `interviews` | `clients`, `applications` por interfaz | El proveedor de calendario concreto |
| `workitems` | Hechos | Las reglas |
| `processtemplates` | La configuración del pipeline, por interfaz | Vacantes en curso |
| `automations` | Hechos y casos de uso, por interfaz | Los detalles de cada módulo |

`archguard` vigila estas fronteras; cada módulo nuevo agrega su regla en su primer PR.

Frontend: un grupo de rutas `(portal)` con su propio diseño y sesión, y una carpeta por pieza en `src/features/`. El portal no
importa nada de las carpetas de la empresa; lo común vive en `src/components/`.

**Permisos:** las reglas de empresa las crea el dueño, y el responsable las apaga o ajusta en su vacante (D4). **Propuesto, sin
decidir:** enviar al cliente, el equipo de la vacante; contactos y portal, el dueño y los responsables; plantillas, el dueño. Todo
queda auditado.

## 6. Cambios a lo que ya existe

| Cambio | Entrega | Cuidado |
| --- | --- | --- |
| `actor_type` de auditoría acepta un contacto del cliente | 1 | El CHECK está en la base y el vocabulario, en código |
| REQ-1 (área por defecto) y REQ-5 (contacto sin confirmar) | 1 | Actualizar las reglas de negocio |
| `participation_stage_history.actor_kind` acepta `system` | 1 (por D1) | Hoy un CHECK exige `recruiter` para mover, y el código escribe ese valor fijo |
| El historial muestra movimientos sin usuario | Junto con el anterior | `board/store.go` une con `users` por el autor: **un movimiento del sistema desaparecería del historial sin dar error** |
| Autorización de un autor que no es usuario | Junto con el anterior | El caso de uso exige membresía y equipo. Se agrega un tipo de autor explícito, nunca un usuario ficticio |
| Propósito opcional en etapas y subestados | 4 | Lo guardado sigue siendo válido, pero el decodificador rechaza claves desconocidas: hay que ampliarlo y subir `schema_version` |
| INT-3 e INT-22 | Ninguna | El modo máximo por acción los respeta |

INT-4 rechazó llevar una bitácora de contactos externos. `consent_basis` no lo es: registra por qué se pueden compartir los datos, no
las llamadas.

## 7. Entrega 1 en detalle: visto bueno por enlace

Es la rebanada más chica que prueba la apuesta de punta a punta. Cada fila es un PR.

| PR | Contenido | Riesgo |
| --- | --- | --- |
| 1a | Contrato `client-approval-v1.md` y cambios a las reglas de negocio | Bajo |
| 1b | `clients` y contactos, con su pantalla | Bajo |
| 1c | `submissions`: enviar, retirar, versiones y auditoría | Alto: datos personales |
| 1d | Acceso: enlaces, sesión, límite de peticiones y revocación | Alto: seguridad |
| 1e | Página del cliente: ver, aprobar y rechazar | Alto: datos personales |
| 1f | Enviar desde el pipeline, estado «lo vio» y respuesta | Medio |
| 1g | Correos y hasta dos recordatorios, con tope | Medio |
| 1h | Avance al aprobar: autor `system`, historial y deshacer | Alto: historial y métricas |

**Cómo avanza en la entrega 1**, sin motor de reglas todavía:

- Pasa a la etapa siguiente, y solo si el candidato sigue en la etapa desde la que se lo envió.
- Nunca entra a Placement: ahí se avisa al reclutador para que confirme (DEL-4).
- **La decisión del cliente se guarda siempre.** El movimiento va en un punto de guardado de la misma transacción; si no se puede
  mover, la aprobación queda y el reclutador ve el motivo.
- En la entrega 5 este comportamiento pasa a ser una regla de la plantilla recomendada, con el mismo resultado.

**Queda afuera:** hechos, pendientes, plantillas, reglas y la vista sin datos personales. Los hechos entran en la entrega 2, cuando
tienen su primer consumidor.

**Aceptación:**

- Un cliente aprueba desde el teléfono sin crear una cuenta.
- Abrir el enlace desde un filtro de correo no lo gasta.
- Un contacto nunca ve otro cliente, otra agencia ni un envío retirado.
- Ninguna respuesta del portal contiene un campo fuera de `disclosed_fields`; una prueba lo comprueba campo por campo.
- Dos decisiones a la vez guardan una sola, y la segunda persona ve lo que pasó.
- El avance automático aparece en el historial con su motivo, y deshacerlo devuelve al candidato a su etapa anterior.

### 7.1 Lo que las pantallas agregaron (2026-12-24)

Pantallas en `design/client-approval/`. Cada punto sale de un problema visto al usarlas. El dueño del producto
aprobó cuatro: los 10 minutos, preguntar sin decidir, que enviar mueva de etapa y que decida el primero. El resto sigue propuesto:

| Punto | Qué cambia |
| --- | --- |
| **10 minutos para cambiar la respuesta** | La decisión se guarda al instante, pero avanzar y avisar ocurre al terminar ese plazo (`effective_at`). La reclutadora recibe un aviso por los tres, no tres avisos |
| **Preguntar sin decidir** | El cliente puede escribirle a la reclutadora y dejar el envío abierto. Pide una tabla `submission_messages`. Sin esto, una duda termina en WhatsApp |
| **Enviar mueve a la etapa del cliente** | Propone la etapa que sigue y se puede elegir otra: quedarse o regresar. Saltarse etapas aparece bloqueado con su motivo, porque el pipeline no lo permite (`ErrStageSkip`, PIPE-11). Si vienen de etapas distintas, cada quien pasa a la que le sigue |
| **Los días del cliente** | Al terminar de aprobar, toca los días en que puede entrevistar. Es un dato, no un texto que haya que interpretar |
| **Lo que pediste** | Usa la lista de requisitos de la vacante (`vacancy-checklist-v1.md`): cumple, no cumple o por confirmar. Sus notas hoy son internas: la reclutadora las revisa y decide si se muestran |
| **Decide el primero** | Con varios contactos, la primera respuesta vale; los demás ven quién respondió |
| **Reabrir el mismo correo siempre funciona** | Con sesión, entra directo. Sin sesión, ofrece un enlace nuevo. Las aplicaciones de correo usan su propio navegador, con cookies aparte |
| **Los correos al cliente no nombran candidatos** | Un correo se reenvía con facilidad; los nombres se ven solo dentro del portal |
| **El CV se muestra como páginas dentro del portal** | Un PDF incrustado no se lee bien en teléfonos, y así no hace falta descargarlo |

## 8. Alternativas descartadas

| Alternativa | Por qué no |
| --- | --- |
| Motor de flujos completo (BPMN, Temporal) | Potencia que nadie pidió; difícil de configurar para una agencia chica |
| Reglas con expresiones o código del usuario | Difíciles de validar, de explicar y de asegurar |
| Clientes como usuarios de Cognito | Obliga a crear contraseña y choca con una empresa por usuario |
| Plantilla enlazada en vivo a las vacantes | Un cambio alteraría procesos en curso y sus métricas |
| Empezar por el motor de reglas | Sin envíos, entrevistas ni hechos, no tendría qué automatizar |

## 9. Riesgos

| Riesgo | Cómo se controla |
| --- | --- |
| Demasiada configuración | Una opción nueva entra cuando dos agencias distintas la necesitan |
| Fuga de datos en el portal | Respuestas propias, pruebas por campo y revisión independiente de 1c, 1d y 1e |
| El cliente contrata por fuera de la agencia | El contacto del candidato va oculto por defecto, también en los datos del envío |
| **El CV trae teléfono y correo adentro** | Ocultar los campos no alcanza. En la entrega 1 se avisa antes de adjuntarlo; ocultarlo dentro del archivo es otro proyecto |
| Correos marcados como spam | Tope de recordatorios y baja por contacto |
