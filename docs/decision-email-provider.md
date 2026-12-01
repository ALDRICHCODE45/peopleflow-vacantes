# Decisión: proveedor de correo transaccional

Estado: **decidido** (2026-10-24); **adaptador `ses` e infraestructura implementados** (2026-11-30, AWS T8, ver
«Seguimiento (2026-11-30)» al final). El envío real en staging se activa con `enable_ses_sending` tras verificar el
dominio y salir del sandbox.

## Decisión

| Tema | Decisión |
| --- | --- |
| Proveedor | **Amazon SES** (región de Cognito, `us-east-1`). |
| Forma de envío | **Por cola**: la API publica el evento (p. ej. «miembro invitado») → EventBridge → SQS → worker Go en Fargate envía por SES. Reintentos y fallos sin bloquear la petición del usuario. |
| Infraestructura | **Terraform** en `infra/` (SES, identidad de dominio, EventBridge, SQS, worker, IAM). |
| Dominio | **Pendiente**: todavía no hay dominio registrado. Sin dominio no se puede verificar SES ni salir del sandbox. |

Encaja con la arquitectura objetivo (`docs/architecture/peopleflow-aws-target.html`): API en ECS/Fargate,
EventBridge, SQS y workers Go.

## Por qué SES

- Misma cuenta y facturación de AWS, acceso por IAM (sin claves de terceros en la app).
- Costo bajo (~0.10 USD por 1,000 correos).
- Sirve también para Cognito: el correo por defecto de Cognito tiene un límite diario bajo; en producción Cognito
  debe enviar por SES con el mismo dominio.

## Pasos previos al primer envío real

1. Registrar el dominio y decidir quién maneja el DNS (Route 53 recomendado por estar en AWS).
2. Verificar el dominio en SES con DKIM, SPF y DMARC; definir remitente (p. ej. `no-reply@<dominio>`).
3. Pedir a AWS la salida del sandbox de SES (acceso de producción).
4. Atender rebotes y quejas (eventos de SES por SNS/EventBridge) y no reenviar a direcciones inválidas.
5. Configurar Cognito para enviar por SES.

## Desarrollo local

Sin correos reales: el backend envía a través de una interfaz (`sesv2` en producción) que en local apunta a un
simulador (LocalStack SES o Mailpit para ver los correos en el navegador).

## Usuarios de esta decisión

- Invitar miembros por correo (unidad grande diferida en `odd/tasks/frontend-backlog.md`).
- Correos de Cognito (verificación y recuperación) en producción.

## Seguimiento (2026-11-26, notificaciones etapa 2)

- **Proveedor**: sigue siendo **Amazon SES**; no cambia.
- **Forma de envío**: por ahora el transporte es **en base de datos y dentro del proceso de la API**, no por cola: la
  tabla `notification_email_deliveries` y un ciclo de envío en cada instancia (`docs/contracts/notifications-v2.md`,
  D8, D12 y D21), detrás del puerto `Mailer` (`off`, `log`, `smtp` con Mailpit en desarrollo; `ses` reservado). No hay
  EventBridge, SQS ni worker en Fargate hasta que una cola se justifique (volumen, aislamiento o reintentos que el
  ciclo en proceso no cubra); el puerto deja SES enchufable sin tocar el resto.
- **Pendiente de AWS, a la espera del visto bueno del usuario** (no se toca nada de AWS hasta entonces): dominio y
  remitente, verificación en SES (DKIM, SPF, DMARC), salida del sandbox, adaptador `ses` e ingesta de rebotes y quejas
  hacia `email_suppressions`.

## Seguimiento (2026-11-30, AWS T8: adaptador SES)

- **Adaptador**: `NOTIFICATIONS_MAILER=ses` ya existe (`backend/internal/features/notifications/email/sesmail`): SES v2
  `SendEmail` con el mensaje MIME crudo del mismo constructor que `smtp` (`email.BuildRaw`), así que `From`,
  `List-Unsubscribe`, `List-Unsubscribe-Post` (RFC 8058) y `Message-ID` son idénticos. Credenciales por la cadena por
  defecto del SDK (rol de la tarea ECS); región por `NOTIFICATIONS_SES_REGION` (obligatoria) y configuration set
  opcional por `NOTIFICATIONS_SES_CONFIGURATION_SET`. Rechazos definitivos de SES (`MessageRejected`, MAIL FROM no
  verificado, dirección inválida) → fallo permanente; throttling, 5xx y estados de cuenta → reintento. En producción
  se rechaza cualquier endpoint personalizado. Detalle: `backend/docs/notifications-mailer.md`.
- **Forma de envío**: sigue siendo en base de datos y dentro del proceso (sin cola), como en el seguimiento anterior.
- **Dominio y remitente** (decidido, L7 de `odd/tasks/aws-phase-design.md`): staging envía desde
  `PeopleFlow <no-reply@staging.peopleflow.tech>`; la identidad SES es el subdominio `staging.peopleflow.tech` (zona
  propia de staging). Producción tendrá su propia identidad con el mismo módulo.
- **Infraestructura** (`infra/modules/ses`, usado en `infra/envs/staging`): identidad de dominio con Easy DKIM (3 CNAME
  en Route 53), MAIL FROM `mail.<dominio>` (MX + SPF), DMARC `p=none` (rua opcional), configuration set con eventos
  BOUNCE/COMPLAINT hacia un tema SNS y permiso IAM `ses:SendEmail`/`ses:SendRawEmail` limitado a la identidad y al
  configuration set. Dos `apply` separados (variable `enable_ses_sending`, por defecto `false`): primero la identidad;
  después de que DKIM esté verificado y AWS conceda el acceso de producción (salida del sandbox), el cambio del API a
  `ses`. Pasos para el usuario: `infra/README.md`, sección SES.
- **Pendiente**:
  1. Ingesta de rebotes y quejas: el tema SNS existe pero no tiene suscriptor; falta el consumidor que inserte en
     `email_suppressions` (D18 de `docs/contracts/notifications-v2.md`). Mientras tanto el configuration set activa la
     lista de supresión de la cuenta SES para rebotes y quejas.
  2. **Correo de verificación de Cognito en español** (pendiente 2 de `odd/tasks/backend-handoff-pre-aws.md`): hoy
     Cognito usa su remitente por defecto y la plantilla en inglés. Seguimiento: configurar el user pool para enviar por
     SES (`email_configuration` con `email_sending_account = "DEVELOPER"`, la identidad de este dominio y el remitente
     `no-reply@<dominio>`) y la plantilla de verificación con asunto «Tu código de verificación de PeopleFlow» y cuerpo
     «Tu código de verificación es {####}.». La plantilla en español no depende de SES (Cognito la acepta también con
     su remitente por defecto); el remitente propio y salir del límite diario de Cognito sí. No se implementa en T8.
