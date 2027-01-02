# Arquitectura de staging

Qué recursos existen en AWS para staging, cómo viaja una petición, dónde están las fronteras de seguridad y cuánto
cuesta. Fuente: [`odd/tasks/aws-phase-design.md`](../../odd/tasks/aws-phase-design.md) §1–§3, §9–§11 y el código de
[`infra/`](../../infra/).

Región `us-east-1`. Todo recurso lleva los tags `project=peopleflow`, `env=staging`, `managed-by=terraform`.
Los nombres siguen la convención `peopleflow-staging-*` (el rol de deploy está acotado a ese prefijo).

## Diagrama

```mermaid
flowchart TB
    user([Navegador])
    gha([GitHub Actions])

    subgraph dns[Route 53]
        root[Zona raíz peopleflow.tech<br/>infra/bootstrap]
        sub[Subzona staging.peopleflow.tech<br/>infra/envs/staging]
        root -- "NS (delegación)" --> sub
    end

    subgraph vpc["VPC 10.40.0.0/16 · 2 AZ"]
        subgraph pub[Subnets públicas]
            alb[ALB HTTPS<br/>cert ACM]
            nat[NAT Gateway]
        end
        subgraph priv[Subnets privadas]
            api[ECS Fargate · servicio api<br/>2 tareas arm64]
            jobs[Tareas one-off<br/>migrate · purgas · db-admin]
            rds[(RDS Postgres 16<br/>single-AZ)]
        end
        s3ep[Endpoint gateway S3]
    end

    s3[(S3: site-media · documents · cvs)]
    cognito[Cognito user pool staging<br/>custom domain auth.staging]
    custmsg["Lambda cognito-custom-message<br/>(emails con diseño de marca)"]
    sm[Secrets Manager]
    ecr[ECR peopleflow-staging-api]
    sched[EventBridge Scheduler<br/>purgas diarias]
    cw[CloudWatch Logs + alarmas]
    sns[SNS → correo]
    budget[AWS Budgets USD 130]
    amplify["Amplify Hosting · Next.js SSR<br/>app d1bx36059ypj0t<br/>app.staging.peopleflow.tech"]
    cf["CloudFront · marketing<br/>staging.peopleflow.tech"]
    s3mkt[(S3: marketing-site)]
    github[(GitHub · rama main)]
    ses["SES · identidad staging.peopleflow.tech<br/>(envío activo desde 2026-12-02)"]

    user -- "staging.peopleflow.tech" --> cf
    cf -- "OAC SigV4" --> s3mkt
    user -- "app.staging.peopleflow.tech" --> amplify
    user -- "api.staging.peopleflow.tech" --> sub
    sub -- "alias A" --> alb
    alb -- ":8080 solo desde SG del ALB" --> api
    api -- ":5432 TLS" --> rds
    jobs --> rds
    api --> s3ep --> s3
    api -- "HTTPS saliente" --> nat --> cognito
    sm -. "secretos al arrancar" .-> api
    ecr -. "imagen" .-> api
    sched -- "RunTask" --> jobs
    api --> cw
    jobs --> cw
    cw --> sns
    budget --> sns
    gha -- "OIDC → gha-deploy-staging" --> ecr
    gha -- "register / run-task / update-service" --> api
    github -- "Amplify GitHub App: build en cada push" --> amplify
    amplify -- "fetch del servidor (SSR/BFF)" --> sub
    amplify -- "login (OAuth code)" --> cognito
    sub -. "DKIM · MAIL FROM · DMARC" .-> ses
    api -- "ses:SendEmail" --> ses
    cognito -- "pide el contenido del correo" --> custmsg
    cognito -- "correos de cuenta" --> ses
    gha -- "s3 sync" --> s3mkt
    gha -- "invalidación" --> cf
```

## Componentes

| Componente | Qué es en staging | Definido en |
|---|---|---|
| **Route 53 zona raíz** | `peopleflow.tech`, larga vida, `prevent_destroy`. El registrador (Hostinger) apunta a sus 4 NS desde L9. | `infra/bootstrap/dns.tf` |
| **Route 53 subzona** | `staging.peopleflow.tech`; el apply de staging escribe su delegación NS (TTL 300) en la zona raíz. Registro `api.` = alias al ALB. Los registros de `app.` (CNAME y verificación del certificado) los crea y administra **Amplify**, no Terraform. Los de SES (3 CNAME de DKIM, MX + SPF de `mail.`, `_dmarc`) los crea `modules/ses`. | `modules/dns-cert`, `envs/staging/main.tf` |
| **ACM** | Certificado `staging.peopleflow.tech` + `*.staging.peopleflow.tech`, validado por DNS en el mismo apply. | `modules/dns-cert` |
| **VPC** | `10.40.0.0/16`, AZ `us-east-1a` y `us-east-1b`; subnets públicas (ALB, NAT) y privadas (ECS, RDS). Security group por defecto bloqueado. | `modules/network` |
| **NAT Gateway** | Uno solo, en la primera subnet pública (`egress_mode = "nat_gateway"`, decisión D1, L9). Salida HTTPS de las tareas. | `modules/network` |
| **Endpoint S3 (gateway)** | Gratis; el tráfico a S3 no pasa por el NAT. | `modules/network` |
| **ALB** | Público, HTTPS con política `ELBSecurityPolicy-TLS13-1-2-2021-06`; HTTP 80 redirige a HTTPS. Target group por IP en `:8080`, health check `GET /readyz` (200, cada 15 s). | `modules/alb` |
| **ECR** | `peopleflow-staging-api`: tags inmutables (SHA de git), escaneo al subir, conserva las últimas 30 imágenes. | `modules/ecr` |
| **ECS Fargate (API)** | Cluster `peopleflow-staging`, servicio `api`, 2 tareas de 0.25 vCPU / 0.5 GB en **arm64** (Graviton), en subnets privadas sin IP pública. Sistema de archivos de solo lectura con `/tmp` escribible. Rolling deploy (100 %/200 %) con circuit breaker y rollback automático. | `modules/ecs-service` |
| **Imagen** | Una sola imagen distroless (`backend/Dockerfile`) con `api`, `migrate`, `geoimport` y las tres purgas, más los CSV del catálogo geográfico en `/app/db/geo` (~500 KB, solo lectura); corre como `nonroot`. | [`backend/Dockerfile`](../../backend/Dockerfile) |
| **RDS PostgreSQL 16** | `db.t4g.micro`, gp3 20 GB (autoescala hasta 50), una sola AZ, cifrado, `rds.force_ssl=1`, backups 7 días, deletion protection, Performance Insights 7 días, actualizaciones menores automáticas. Contraseña maestra administrada por RDS. | `modules/rds` |
| **S3** | Tres buckets privados: `site-media`, `documents` y `cvs` (`peopleflow-staging-<tipo>-<cuenta>`). SSE-S3, versionado, acceso público bloqueado, ciclo de vida para versiones viejas. Los CVs se guardan aquí (`CV_STORAGE=s3`, T7). | `modules/s3-bucket` |
| **Cognito** | User pool **nuevo** de staging (el pool de desarrollo «User pool - shqlba» no se toca). Login por correo, cliente web con secreto y flujo `code`. Dominio personalizado `auth.staging.peopleflow.tech` (`cognito_custom_domain_enabled`); trigger custom message activo (emails con diseño de marca). | `modules/cognito` |
| **Secrets Manager** | `db-app` (DSN de la API), `notifications-unsubscribe-keys`, `audit-proxy-secret`, `nextauth-secret`; además el secreto maestro que administra RDS. Terraform crea los contenedores, **nunca los valores**. | `envs/staging/secretsmanager.tf` |
| **EventBridge Scheduler** | Tres purgas diarias en UTC: `notifications-purge` 03:15, `audit-purge` 03:30, `psychometric-purge` 03:45. Usan la última revisión de la task definition de la API. | `envs/staging/jobs.tf` |
| **Catálogo geográfico** | Las migraciones crean las tablas geo **vacías**. Los datos (249 países, 32 estados, 2,478 municipios, 31,867 códigos postales) se cargan con la tarea one-off `geoimport` (output `geo_import_command`), que usa la task definition de la API. Es idempotente: una transacción, upserts, nunca borra. Fuentes en `backend/db/geo/sources.json` (CLDR/pycountry, INEGI, SEPOMEX). | `envs/staging/outputs.tf`, [`backend/db/geo/`](../../backend/db/geo/) |
| **Tarea `db-admin`** | Tarea one-off con `psql` (imagen `postgres:16-alpine`) que crea el rol `peopleflow_app` y lo hace dueño de la BD. Solo la corre el operador. | `envs/staging/jobs.tf` |
| **CloudWatch** | Logs `/peopleflow/staging/api` y `/peopleflow/staging/jobs`, 14 días. Alarmas: ALB 5xx, API 5xx, latencia p95, hosts no sanos, hosts sanos bajos, CPU/memoria de ECS, CPU/almacenamiento/conexiones de RDS. Regla de EventBridge para tareas one-off o programadas que terminan con exit ≠ 0. | `modules/observability` |
| **SNS** | Tópico `peopleflow-staging-alarms` → correo (hay que confirmar la suscripción). | `modules/observability` |
| **AWS Budgets** | `peopleflow-monthly`, USD 130 para **toda la cuenta**: correo al 80 % real y al 100 % pronosticado. | `infra/bootstrap/budget.tf` |
| **Amplify Hosting** | App `d1bx36059ypj0t`, plataforma `WEB_COMPUTE` (Next.js SSR), raíz del monorepo `frontend/`, rama `main` con build automático en cada push. Clona el repo con la **Amplify GitHub App** (instalada solo para este repositorio). Dominio `app.staging.peopleflow.tech`; Amplify crea sus propios registros en la subzona (`manage_dns_records = false`). Variables no secretas a nivel app (Terraform); las secretas (`NEXTAUTH_SECRET`, `COGNITO_CLIENT_SECRET`, `AUDIT_PROXY_SECRET`) a nivel rama, cargadas a mano (Terraform las ignora). El build escribe las variables en `.env.production` porque el SSR de Amplify solo ve lo que existe al construir. | `modules/amplify`, `envs/staging/main.tf` |
| **SES** | Identidad de dominio `staging.peopleflow.tech` **verificada** (Easy DKIM, MAIL FROM `mail.staging.peopleflow.tech`, DMARC `p=none`), configuration set `peopleflow-staging` (TLS obligatorio, supresión de rebotes y quejas) y tópico SNS `peopleflow-staging-ses-events`. Remitente `PeopleFlow <no-reply@staging.peopleflow.tech>`. **Envío activo** desde 2026-12-02 (`enable_ses_sending = true`, `NOTIFICATIONS_MAILER=ses`). Cognito también envía a través de SES (`cognito_email_via_ses = true`). Pendiente: ingestión de rebotes/quejas (suscripción al tópico SNS). | `modules/ses`, [`infra/README.md` §9](../../infra/README.md) |
| **Lambda custom message** | `peopleflow-staging-cognito-custom-message` (Go, arm64): renderiza cada correo de Cognito (verificación, código, olvidé contraseña, cambio de email) con el diseño de marca. Flag `cognito_custom_message_enabled`. Errores y triggers desconocidos caen al template estándar de Cognito. | `envs/staging/custom_message.tf`, [`infra/README.md` §9e](../../infra/README.md) |
| **Custom OAuth domain** | `auth.staging.peopleflow.tech` sobre el user pool (cert ACM + alias Route 53). Flag `cognito_custom_domain_enabled` (activo en staging). Necesario para sign-in social. | `envs/staging/main.tf`, [`infra/README.md` §9f](../../infra/README.md) |
| **Lambda PreSignUp** | `peopleflow-staging-cognito-presignup` (Go, arm64): vincula una cuenta social a la nativa existente si ambos emails están verificados. Flag `cognito_pre_sign_up_enabled` (default `false`, **off** en staging: Google sign-in pausado en espera de cuenta Google de empresa). | `envs/staging/pre_sign_up.tf`, [`infra/README.md` §9g](../../infra/README.md) |
| **CloudFront + S3 (marketing)** | Sitio estático Astro en `https://staging.peopleflow.tech`: bucket privado con OAC (SigV4), CloudFront Function para www → apex y directory index. HTML con caching corto (invalidación en cada deploy); `/_astro/*` inmutable 1 año. Security headers (HSTS, CSP, nosniff). Deploy: `deploy-marketing.yml` (s3 sync + invalidación). Flag `marketing_site_enabled` / `marketing_site_dns_enabled`. | `modules/static-site`, `envs/staging/marketing_site.tf`, [`infra/README.md` §12](../../infra/README.md) |
| **Media directa (presigned PUT)** | El hero video (≤ 20 MiB) y las imágenes del sitio de carreras suben directo del navegador a S3 con un presigned PUT (la API lo emite y completa la subida con validación). Bucket `site-media` con CORS para `https://app.<dominio>` y lifecycle que expira `pending/` en 1 día. El video se sirve a través del proxy frontend `/media/sitios/[id]` en rangos de 2 MiB (Amplify cap de respuesta). | [`infra/README.md` §11](../../infra/README.md), [`frontend/src/app/media/sitios/[id]/route.ts`](../../frontend/src/app/media/sitios/%5Bid%5D/route.ts) |

## Camino de una petición

### Una página del frontend

1. El navegador resuelve `app.staging.peopleflow.tech` (registro que administra Amplify en la subzona) y llega a
   Amplify Hosting, que termina TLS con su propio certificado.
2. Next.js renderiza en el servidor (SSR). Si la página necesita datos, el servidor de Next.js llama a
   `PEOPLEFLOW_API_BASE_URL` (`https://api.staging.peopleflow.tech`): sigue el camino de la API de abajo.
3. El login redirige a `auth.staging.peopleflow.tech` (dominio personalizado de Cognito, flujo `code`); al volver, NextAuth crea la sesión con
   `NEXTAUTH_SECRET`. Solo `https://app.staging.peopleflow.tech` está registrado como callback: la URL
   `*.amplifyapp.com` no sirve para probar el login.

### Una llamada a la API

1. El navegador resuelve `api.staging.peopleflow.tech`: `.tech` → NS de la zona raíz en Route 53 → delegación NS a la
   subzona → registro alias `A` hacia el ALB.
2. El ALB termina TLS con el certificado de ACM (si llega por HTTP 80, responde redirect a HTTPS).
3. El ALB reenvía a una IP de tarea sana del target group, puerto `8080`. Solo el security group del ALB puede entrar ahí.
4. La API valida el token de Cognito (JWKS, `IDENTITY_JWT_MODE=jwks`); las llamadas salientes a Cognito pasan por el NAT.
5. La API consulta RDS por `5432` con TLS (`sslmode=require`) usando el rol `peopleflow_app`.
6. Si la petición toca archivos (CVs, documentos, media), la API usa S3 a través del endpoint gateway.
7. Cada línea de log JSON termina en CloudWatch Logs; las métricas del ALB/ECS/RDS alimentan las alarmas.

## Fronteras de seguridad

| Frontera | Cómo se cumple |
|---|---|
| Red | Solo el ALB es público. Tareas de ECS y RDS en subnets privadas, sin IP pública (`assignPublicIp=DISABLED`). |
| SG del ALB | Entrada 443 y 80 desde internet; salida solo al puerto `8080` dentro de la VPC. |
| SG de las tareas | Entrada `8080` **solo** desde el SG del ALB; salida 443 (APIs de AWS, Cognito) y 5432 solo dentro de la VPC. |
| SG de RDS | Entrada 5432 solo desde el SG de las tareas. `publicly_accessible = false`. |
| TLS hacia la BD | `rds.force_ssl=1`; la app usa `sslmode=require` (cifra, no verifica la CA; la imagen no trae el bundle de RDS). |
| GitHub → AWS | OIDC, sin llaves guardadas. El rol `gha-deploy-staging` solo confía en el subject `repo:<owner>/<repo>:environment:staging`; el environment `staging` de GitHub solo acepta la rama `main`. |
| Mínimo privilegio del deploy | El rol puede: subir a **un** repositorio ECR, correr tareas solo de la familia `peopleflow-staging-api` en el cluster de staging, actualizar servicios de ese cluster, pasar solo los dos roles de la API, iniciar builds de **una** app Amplify (`d1bx36059ypj0t`), y sync/invalidar **un** bucket y distribución de marketing. No puede tocar `db-admin` ni el secreto maestro, ni leer logs. |
| Rol de la tarea API | Leer/escribir objetos en los tres buckets; leer solo los secretos que se le inyectan (rol de ejecución). |
| Secretos fuera del state | Contraseña maestra administrada por RDS (`manage_master_user_password`); los demás valores se cargan con `aws secretsmanager put-secret-value`. Excepción conocida: el secreto del cliente web de Cognito **sí** está en el state. |
| Datos | Buckets con acceso público bloqueado y SSE; RDS cifrado; staging usa solo datos sintéticos, nunca copias de producción. |
| Amplify ↔ GitHub | La Amplify GitHub App está instalada solo en este repositorio. El token clásico (`admin:repo_hook`) se usó únicamente en el apply que creó la app y se revocó enseguida; Terraform ya no lo necesita. |
| Deploy → Amplify | `gha-deploy-staging` solo puede `StartJob`/`GetJob`/`GetBranch` en `apps/d1bx36059ypj0t/branches/main` (variable `staging_amplify_app_id` del bootstrap, que empezó en `"*"`). |
| SES | Con `enable_ses_sending = true` (activo), el rol de la API tiene `ses:SendEmail` / `ses:SendRawEmail` solo sobre la identidad y el configuration set de staging. |
| Rol `gha-ci-plan` | No existe (`create_ci_plan_role = false`); habilitarlo es una decisión consciente porque podría leer el state. |

## Costo mensual

> **Cambio decidido el 2027-01-02 (L20), pendiente de aplicar:** staging deja el NAT Gateway y sus tareas salen a internet
> con IP pública (`egress_mode = "public_subnets"`). Baja el fijo de ~109 a ~79 USD. **Producción sí lleva NAT** (ver
> [Staging vs producción](#staging-vs-producción)). Cómo se aplica: [runbook](runbooks.md#quitar-el-nat-de-staging). Hasta
> entonces, el diagrama y la tabla describen lo que está encendido hoy.

Estimación orientativa del diseño §3, `us-east-1`, on-demand, **antes de impuestos**. Decisión L9: NAT Gateway, a
sabiendas de que supera el tope original de ~USD 100 (S2).

| Concepto | USD/mes |
|---|---|
| ALB (base ~16.4 + pocos LCU) | ~20 |
| IPv4 públicas del ALB (2 AZ × 3.65) | ~7 |
| Fargate arm64, 2 × 0.25 vCPU / 0.5 GB, 24/7 | ~14 |
| RDS db.t4g.micro single-AZ + 20 GB gp3 + backups | ~16 |
| Amplify Hosting (builds + poco tráfico SSR; ya activo) | ~5 |
| CloudWatch logs + alarmas | ~5 |
| Secrets Manager (~5 secretos) | ~2 |
| Route 53, ECR, S3 (buckets de datos), Scheduler, llaves KMS por defecto | ~3 |
| NAT Gateway (incluye IPv4 y datos); sin él, ~7 por las IPv4 públicas de las 2 tareas | ~37 |
| SES | por correo enviado |
| CloudFront + S3 (marketing) | por peticiones, transferencia y almacenamiento |
| Lambda (custom message) | por invocación y duración |
| **Fijo estimado** (sin los tres renglones por uso) | **~109** |
| Uso variable (tráfico, datos por NAT, almacenamiento) | +~2–5 |

El presupuesto de AWS Budgets (USD 130) cubre la cuenta completa y avisa por correo antes de pasarse. Cómo revisarlo:
[runbooks → costos](runbooks.md#costos-y-presupuesto).

Apagado para ahorrar (anotado en `infra/README.md`): access logs del ALB, VPC flow logs, exportación de logs de RDS,
Container Insights.

## Staging vs producción

Las únicas diferencias permitidas (diseño §2, actualizado con L7, L9 y L20). Todo lo demás —módulos, imagen, task
definitions, pipeline, alarmas, forma de IAM— es idéntico: producción será otro root en `infra/envs/` con otro `.tfvars`.

| Perilla | Staging | Producción (**Pendiente**) |
|---|---|---|
| RDS | `db.t4g.micro`, single-AZ, backups 7 días | `db.t4g.small` o mayor, Multi-AZ, 14–30 días |
| RDS Proxy | No | Solo si el número de conexiones lo exige |
| Egress (`egress_mode`) | `public_subnets`: las tareas tienen IP pública y solo el ALB puede entrarles (L20; por aplicar) | **`nat_gateway`, obligatorio**: tareas en subnets privadas, sin IP pública; uno compartido o uno por AZ |
| Tareas de la API | 2 × 0.25 vCPU / 0.5 GB | 2–4 × 0.5 vCPU / 1 GB con autoescalado |
| Retención de logs | 14 días | 90 días |
| Dominio | `app.` / `api.staging.peopleflow.tech` (subzona) | Zona raíz `peopleflow.tech` directamente |
| Datos | Sintéticos | Reales |
| Cómo llega el código | Cada merge a `main` | Promoción de la **misma imagen** ya probada en staging (tag `vX.Y.Z` o dispatch, con aprobadores) |

### Al crear producción, no copies el `.tfvars` de staging

Staging está ahorrando a propósito. Producción guarda datos personales de candidatos reales, así que antes de su primer
`apply` se revisa esta lista:

- [ ] `egress_mode = "nat_gateway"`. En `infra/envs/production/variables.tf` esta variable va **sin `default`**: quien
      no la escriba recibe un error, y no una red de staging.
- [ ] `terraform plan` muestra `aws_nat_gateway.this[0]` y el servicio de la API con `assign_public_ip = false`.
- [ ] En el ambiente `production` de GitHub, `ECS_SUBNETS` son las subnets **privadas** y `ECS_ASSIGN_PUBLIC_IP` es `DISABLED`.
- [ ] RDS Multi-AZ, backups de 14 a 30 días y protección contra borrado.
- [ ] Logs de 90 días, y decidir si se encienden los access logs del ALB y los VPC flow logs, hoy apagados por costo.
- [ ] Su propio presupuesto con alertas: el fijo estimado con NAT, Multi-AZ y tareas más grandes es mayor que el de staging.

El código es el mismo: el módulo `network` ya sabe hacer las dos cosas, y staging tuvo NAT desde su inicio hasta que se
aplique L20, así que esa forma de red ya está probada con esta API.

## Pendientes conocidos

Resumen de [`infra/README.md` → Open TODOs](../../infra/README.md) y diseño §12:

- SES: ingestión de rebotes/quejas (suscripción al tópico SNS `peopleflow-staging-ses-events`). **Pendiente** ([runbook](runbooks.md#ses-estado-y-etapa-2)).
- Lambda post-confirmation de Cognito (`backend/cmd/postconfirmation`). **Pendiente.**
- Google sign-in (PreSignUp Lambda listo, `cognito_pre_sign_up_enabled = false`): espera cuenta Google de empresa. **Pendiente.**
- `AUDIT_TRUSTED_PROXY_HOPS` está en `"0"`: falta medir si la API registra la IP del visitante o una de AWS detrás de
  Amplify (`docs/decision-frontend-hosting.md` §7). **Pendiente.**
- Aviso de redistribución de los datos de SEPOMEX (códigos postales) y riesgo si el repositorio es público:
  **decisión del usuario pendiente**.
- La consola de Amplify muestra «We couldn't load your Amplify plan» para el usuario IAM. No afectó builds ni deploys;
  sin investigar.
- Roles de BD separados para migrar y para servir (hoy la API es dueña del esquema).
- Health check de contenedor `/healthz` (la imagen distroless no tiene shell; hoy la señal es `/readyz` del ALB).
- Límites de rate en memoria: con 2 tareas cada límite es por tarea (×2 efectivo). Aceptado en staging.
- Simulacro de restauración de backups (diseño §11).
