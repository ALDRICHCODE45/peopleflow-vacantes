# PeopleFlow en AWS — documentación de staging

Esta carpeta explica el primer ambiente en AWS de PeopleFlow (**staging**): qué existe, cómo llega el código hasta
ahí, cómo se opera y qué aprendimos al levantarlo. Está escrita para el equipo que está aprendiendo AWS y Terraform
con este proyecto.

> Estado al 2026-12-21: **staging está completo y en línea**. El frontend corre en Amplify en
> `https://app.staging.peopleflow.tech` (Next.js SSR) y la API en `https://api.staging.peopleflow.tech`; el
> sitio de marketing (Astro) en `https://staging.peopleflow.tech` (S3 + CloudFront). El login con
> el pool de Cognito de staging funciona (dominio personalizado `auth.staging.peopleflow.tech`), SES
> envía correos desde 2026-12-02 y el Lambda de custom message aplica el diseño de marca. La API se
> despliega sola en cada merge a `main` con CI en verde, Amplify construye el frontend en cada push
> a `main`, y `deploy-marketing.yml` despliega el marketing en cada push que toca `marketing/`
> (más un rebuild programado cada 15 min para las vacantes abiertas). El primer cambio de UI que
> recorrió el flujo completo (PR → CI → merge → deploy) fue el rediseño móvil de la landing (PR #9, `3e385d8f`).
> Pendiente: **ingestión de rebotes/quejas SES** ([`infra/README.md` §9e](../../infra/README.md)) y **producción**.

## Qué existe hoy

| Pieza | Estado | Dónde se define |
|---|---|---|
| Cuenta AWS, región `us-east-1` | Activa | — |
| Bootstrap: bucket de state, OIDC de GitHub, rol `gha-deploy-staging`, zona raíz `peopleflow.tech`, presupuesto USD 130 | Aplicado | [`infra/bootstrap/`](../../infra/bootstrap/) |
| Ambiente staging: VPC + NAT, ALB + ACM, ECS Fargate (API), RDS Postgres 16, S3, Cognito, SES, Secrets Manager, CloudFront (marketing), purgas diarias, alarmas | Aplicado, API corriendo | [`infra/envs/staging/`](../../infra/envs/staging/) |
| CI (`ci.yml`), e2e (`e2e.yml`), checks de Terraform (`infra.yml`) | Activos en GitHub | [`.github/workflows/`](../../.github/workflows/) |
| CD API (`deploy-staging.yml`) | Activo | [`deploy-staging.yml`](../../.github/workflows/deploy-staging.yml) |
| Frontend en Amplify (`app.staging.peopleflow.tech`, app `d1bx36059ypj0t`, `WEB_COMPUTE`) | En línea; build automático en cada push a `main` (PR #3, #5) | [`modules/amplify`](../../infra/modules/amplify/), [`infra/README.md` §8](../../infra/README.md) |
| Login con el user pool de Cognito de staging | Funciona en `app.staging.peopleflow.tech` | [`modules/cognito`](../../infra/modules/cognito/) |
| Catálogo geográfico (países, estados, municipios, códigos postales) | Cargado con la tarea one-off `geoimport` (PR #6) | [`infra/README.md` §6b](../../infra/README.md) |
| SES: identidad `staging.peopleflow.tech` (DKIM, MAIL FROM, DMARC) | Verificada | [`modules/ses`](../../infra/modules/ses/), [`infra/README.md` §9](../../infra/README.md) |
| SES: envío real de correo | **Activo** desde 2026-12-02 (`enable_ses_sending = true`, `NOTIFICATIONS_MAILER=ses`); acceso a producción de la cuenta: sin verificar en el repo ([runbook](runbooks.md#ses-estado-y-etapa-2)) | [`infra/README.md` §9](../../infra/README.md) |
| Cognito custom message Lambda | **Activo** (`cognito_custom_message_enabled`) | [`infra/README.md` §9e](../../infra/README.md) |
| Cognito custom domain (`auth.staging`) | **Activo** (`cognito_custom_domain_enabled`) | [`infra/README.md` §9f](../../infra/README.md) |
| Cognito PreSignUp Lambda (social linking) | **Off** en staging (`cognito_pre_sign_up_enabled = false`); Google sign-in pausado (falta cuenta Google de empresa) | [`infra/README.md` §9g](../../infra/README.md), [`odd/tasks/social-idps.md`](../../odd/tasks/social-idps.md) |
| Sitio de marketing (Astro, S3 + CloudFront) | **Activo** en `https://staging.peopleflow.tech` | [`infra/README.md` §12](../../infra/README.md), [`deploy-marketing.yml`](../../.github/workflows/deploy-marketing.yml) |
| CD marketing (`deploy-marketing.yml`) | **Activo**: push a `main` que toca `marketing/`, manual y schedule cada 15 min | [`deploy-marketing.yml`](../../.github/workflows/deploy-marketing.yml) |
| Media directa (presigned PUT a S3) | **Activo**: hero video e imágenes; `pending/` con lifecycle de 1 día | [`infra/README.md` §11](../../infra/README.md) |
| Dev seed eliminado en staging | **Hecho** (`infra/ops/remove-dev-seed.sql` vía db-admin) | [`infra/README.md` §10](../../infra/README.md) |
| Ingestión de rebotes/quejas SES | **Pendiente** (tópico SNS existe, falta suscripción) | [`infra/README.md` §9e](../../infra/README.md) |
| Producción | **Pendiente** (mismo código de Terraform, otro root) | Diseño §2 y §7b |

## Por dónde empezar

| Si quieres… | Lee |
|---|---|
| Entender qué hay en AWS y cuánto cuesta | [Arquitectura de staging](arquitectura-staging.md) |
| Saber qué pasa desde un PR hasta que el código corre en staging | [Flujo de entrega](flujo-de-entrega.md) |
| Hacer algo en el ambiente (deploy, rollback, migración, secretos, logs, emergencias) | [Runbooks](runbooks.md) |
| Aprender Terraform con los ejemplos reales de este proyecto | [Aprendizaje de Terraform](aprendizaje-terraform.md) |
| Ver qué falló al levantar staging y cómo se arregló | [Incidentes y lecciones](incidentes-y-lecciones.md) |

Fuentes de verdad (esta carpeta las resume, no las sustituye):

- Diseño y decisiones: [`odd/tasks/aws-phase-design.md`](../../odd/tasks/aws-phase-design.md) (specs S1–S6, log L1–L19).
- Comandos de instalación paso a paso: [`infra/README.md`](../../infra/README.md).
- Guía visual del bootstrap: [`docs/architecture/terraform-bootstrap-explicado.html`](../architecture/terraform-bootstrap-explicado.html).
- Diagrama objetivo: [`docs/architecture/peopleflow-aws-target.html`](../architecture/peopleflow-aws-target.html).

## Reglas del juego

- **Solo una persona ejecuta comandos contra AWS** (S3): el dueño de la cuenta, con sus credenciales (`AWS_PROFILE`).
  Los agentes escriben y validan Terraform sin conexión y entregan los comandos exactos.
- **GitHub no guarda llaves de AWS** (S4): los workflows asumen un rol con OIDC.
- **Ningún secreto vive en Git ni en el state de Terraform** cuando se puede evitar: los valores se cargan directo a
  Secrets Manager (ver [runbooks](runbooks.md#rotar-secretos)).
- **Staging se parece a producción** (S1): misma topología, mismos módulos, mismo pipeline; solo cambian tamaños
  (tabla en [arquitectura](arquitectura-staging.md#staging-vs-producción)).

## Glosario

| Término | Qué significa aquí |
|---|---|
| **ACM** | AWS Certificate Manager. Emite el certificado TLS de `staging.peopleflow.tech` y `*.staging.peopleflow.tech`. |
| **ALB** | Application Load Balancer. Recibe HTTPS público y reparte a las tareas de la API. |
| **Amplify Hosting** | Servicio que construye y sirve el frontend Next.js (SSR, plataforma `WEB_COMPUTE`) desde la rama `main` de GitHub. |
| **Amplify GitHub App** | App de GitHub (`aws-amplify-us-east-1`) con la que Amplify clona el repositorio. Debe instalarse **antes** de crear la app de Amplify. |
| **Apply** | `terraform apply`: ejecuta los cambios de un plan en AWS. |
| **Bootstrap** | Root de Terraform que se aplica una vez y crea lo que los demás necesitan (bucket de state, OIDC, zona raíz). |
| **Circuit breaker** | Mecanismo de ECS que revierte solo un deploy cuyas tareas nuevas no pasan el health check. |
| **Cognito (user pool)** | Servicio de identidad. Staging tiene su propio pool, separado del de desarrollo. |
| **DKIM / DMARC / MAIL FROM** | Registros DNS que prueban que el correo de `staging.peopleflow.tech` es legítimo: firma (DKIM), política (DMARC) y dominio de rebote propio (MAIL FROM). |
| **Drift** | Diferencia entre lo que dice Terraform y lo que realmente existe en AWS (por un cambio manual, por ejemplo). |
| **ECR** | Registro de imágenes Docker de AWS. Repositorio `peopleflow-staging-api`, tags = SHA de git, inmutables. |
| **ECS / Fargate** | Servicio de contenedores. Fargate los corre sin que administremos servidores. Cluster `peopleflow-staging`, servicio `api`. |
| **Egress** | Tráfico de salida a internet. En staging sale por un NAT Gateway (decisión D1, L9). |
| **EventBridge Scheduler** | Cron administrado. Lanza las tres purgas diarias como tareas de ECS. |
| **Expand/contract** | Forma de cambiar el esquema de BD en dos releases para que la versión anterior siga funcionando. |
| **Flaky test** | Test que a veces pasa y a veces falla sin cambios de código; en este repo casi siempre por una carrera con el render. |
| **IAM role** | Identidad con permisos que una persona, un servicio o un workflow "asume" temporalmente. |
| **NAT Gateway** | Permite que las tareas en subnets privadas salgan a internet sin ser alcanzables desde afuera. |
| **OIDC** | Protocolo con el que GitHub Actions demuestra a AWS quién es y obtiene credenciales temporales. |
| **Plan** | `terraform plan`: la lista de cambios que Terraform haría, sin hacerlos. |
| **RDS** | Postgres administrado por AWS. Instancia `peopleflow-staging`, `db.t4g.micro`, una sola AZ. |
| **Route 53** | DNS de AWS. Zona raíz `peopleflow.tech` y subzona `staging.peopleflow.tech`. |
| **Secrets Manager** | Guarda secretos (DSN de la BD, llaves); ECS los inyecta como variables al arrancar la tarea. |
| **SES** | Simple Email Service. Envía el correo de notificaciones. Una cuenta nueva empieza en *sandbox* (solo destinatarios verificados). |
| **Security group (SG)** | Firewall por recurso: define quién puede hablar con quién y en qué puerto. |
| **SNS** | Servicio de notificaciones. Las alarmas mandan correo a través de un tópico SNS. |
| **State** | Archivo donde Terraform recuerda qué recursos creó. Vive en S3, con candado nativo. |
| **Task definition** | "Receta" de una tarea ECS: imagen, CPU/memoria, variables, secretos. Cada cambio crea una revisión nueva. |
| **tfvars** | Archivo con los valores de las variables de un ambiente (`staging.tfvars`). Está en `.gitignore`. |
| **Trunk-based** | Una sola rama larga (`main`) siempre desplegable; los ambientes los decide el pipeline, no las ramas. |
| **VPC / subnet** | Red privada en AWS (`10.40.0.0/16`) dividida en subnets públicas y privadas en dos zonas (AZ). |
