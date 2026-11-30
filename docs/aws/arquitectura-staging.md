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
    cognito[Cognito user pool staging]
    sm[Secrets Manager]
    ecr[ECR peopleflow-staging-api]
    sched[EventBridge Scheduler<br/>purgas diarias]
    cw[CloudWatch Logs + alarmas]
    sns[SNS → correo]
    budget[AWS Budgets USD 130]
    amplify["Amplify (Pendiente)<br/>app.staging.peopleflow.tech"]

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
    user -. "Pendiente" .-> amplify
    amplify -. "fetch del servidor" .-> alb
```

## Componentes

| Componente | Qué es en staging | Definido en |
|---|---|---|
| **Route 53 zona raíz** | `peopleflow.tech`, larga vida, `prevent_destroy`. El registrador (Hostinger) apunta a sus 4 NS desde L9. | `infra/bootstrap/dns.tf` |
| **Route 53 subzona** | `staging.peopleflow.tech`; el apply de staging escribe su delegación NS (TTL 300) en la zona raíz. Registro `api.` = alias al ALB. | `modules/dns-cert`, `envs/staging/main.tf` |
| **ACM** | Certificado `staging.peopleflow.tech` + `*.staging.peopleflow.tech`, validado por DNS en el mismo apply. | `modules/dns-cert` |
| **VPC** | `10.40.0.0/16`, AZ `us-east-1a` y `us-east-1b`; subnets públicas (ALB, NAT) y privadas (ECS, RDS). Security group por defecto bloqueado. | `modules/network` |
| **NAT Gateway** | Uno solo, en la primera subnet pública (`egress_mode = "nat_gateway"`, decisión D1, L9). Salida HTTPS de las tareas. | `modules/network` |
| **Endpoint S3 (gateway)** | Gratis; el tráfico a S3 no pasa por el NAT. | `modules/network` |
| **ALB** | Público, HTTPS con política `ELBSecurityPolicy-TLS13-1-2-2021-06`; HTTP 80 redirige a HTTPS. Target group por IP en `:8080`, health check `GET /readyz` (200, cada 15 s). | `modules/alb` |
| **ECR** | `peopleflow-staging-api`: tags inmutables (SHA de git), escaneo al subir, conserva las últimas 30 imágenes. | `modules/ecr` |
| **ECS Fargate (API)** | Cluster `peopleflow-staging`, servicio `api`, 2 tareas de 0.25 vCPU / 0.5 GB en **arm64** (Graviton), en subnets privadas sin IP pública. Sistema de archivos de solo lectura con `/tmp` escribible. Rolling deploy (100 %/200 %) con circuit breaker y rollback automático. | `modules/ecs-service` |
| **Imagen** | Una sola imagen distroless (`backend/Dockerfile`) con `api`, `migrate` y las tres purgas; corre como `nonroot`. | [`backend/Dockerfile`](../../backend/Dockerfile) |
| **RDS PostgreSQL 16** | `db.t4g.micro`, gp3 20 GB (autoescala hasta 50), una sola AZ, cifrado, `rds.force_ssl=1`, backups 7 días, deletion protection, Performance Insights 7 días, actualizaciones menores automáticas. Contraseña maestra administrada por RDS. | `modules/rds` |
| **S3** | Tres buckets privados: `site-media`, `documents` y `cvs` (`peopleflow-staging-<tipo>-<cuenta>`). SSE-S3, versionado, acceso público bloqueado, ciclo de vida para versiones viejas. Los CVs se guardan aquí (`CV_STORAGE=s3`, T7). | `modules/s3-bucket` |
| **Cognito** | User pool **nuevo** de staging (el pool de desarrollo «User pool - shqlba» no se toca). Login por correo, cliente web con secreto y flujo `code`, dominio prefijo `peopleflow-staging`. | `modules/cognito` |
| **Secrets Manager** | `db-app` (DSN de la API), `notifications-unsubscribe-keys`, `audit-proxy-secret`, `nextauth-secret`; además el secreto maestro que administra RDS. Terraform crea los contenedores, **nunca los valores**. | `envs/staging/secretsmanager.tf` |
| **EventBridge Scheduler** | Tres purgas diarias en UTC: `notifications-purge` 03:15, `audit-purge` 03:30, `psychometric-purge` 03:45. Usan la última revisión de la task definition de la API. | `envs/staging/jobs.tf` |
| **Tarea `db-admin`** | Tarea one-off con `psql` (imagen `postgres:16-alpine`) que crea el rol `peopleflow_app` y lo hace dueño de la BD. Solo la corre el operador. | `envs/staging/jobs.tf` |
| **CloudWatch** | Logs `/peopleflow/staging/api` y `/peopleflow/staging/jobs`, 14 días. Alarmas: ALB 5xx, API 5xx, latencia p95, hosts no sanos, hosts sanos bajos, CPU/memoria de ECS, CPU/almacenamiento/conexiones de RDS. Regla de EventBridge para tareas one-off o programadas que terminan con exit ≠ 0. | `modules/observability` |
| **SNS** | Tópico `peopleflow-staging-alarms` → correo (hay que confirmar la suscripción). | `modules/observability` |
| **AWS Budgets** | `peopleflow-monthly`, USD 130 para **toda la cuenta**: correo al 80 % real y al 100 % pronosticado. | `infra/bootstrap/budget.tf` |
| **Amplify** | **Pendiente.** Módulo listo (`enable_amplify = false`); pasos en [`infra/README.md` §8](../../infra/README.md). | `modules/amplify` |
| **SES** | **Pendiente** (T8). Mientras tanto `NOTIFICATIONS_MAILER=log` y Cognito usa su remitente por defecto. | — |

## Camino de una petición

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
| Mínimo privilegio del deploy | El rol puede: subir a **un** repositorio ECR, correr tareas solo de la familia `peopleflow-staging-api` en el cluster de staging, actualizar servicios de ese cluster, pasar solo los dos roles de la API, iniciar builds de una app Amplify. No puede tocar `db-admin` ni el secreto maestro, ni leer logs. |
| Rol de la tarea API | Leer/escribir objetos en los tres buckets; leer solo los secretos que se le inyectan (rol de ejecución). |
| Secretos fuera del state | Contraseña maestra administrada por RDS (`manage_master_user_password`); los demás valores se cargan con `aws secretsmanager put-secret-value`. Excepción conocida: el secreto del cliente web de Cognito **sí** está en el state. |
| Datos | Buckets con acceso público bloqueado y SSE; RDS cifrado; staging usa solo datos sintéticos, nunca copias de producción. |
| Rol `gha-ci-plan` | No existe (`create_ci_plan_role = false`); habilitarlo es una decisión consciente porque podría leer el state. |

## Costo mensual

Estimación orientativa del diseño §3, `us-east-1`, on-demand, **antes de impuestos**. Decisión L9: NAT Gateway, a
sabiendas de que supera el tope original de ~USD 100 (S2).

| Concepto | USD/mes |
|---|---|
| ALB (base ~16.4 + pocos LCU) | ~20 |
| IPv4 públicas del ALB (2 AZ × 3.65) | ~7 |
| Fargate arm64, 2 × 0.25 vCPU / 0.5 GB, 24/7 | ~14 |
| RDS db.t4g.micro single-AZ + 20 GB gp3 + backups | ~16 |
| Amplify Hosting (**Pendiente**, aún no se cobra) | ~5 |
| CloudWatch logs + alarmas | ~5 |
| Secrets Manager (~5 secretos) | ~2 |
| Route 53, ECR, S3, Scheduler, llaves KMS por defecto | ~3 |
| NAT Gateway (incluye IPv4 y datos) | ~37 |
| **Fijo estimado** | **~109** |
| Uso variable (tráfico, datos por NAT, almacenamiento) | +~2–5 |

El presupuesto de AWS Budgets (USD 130) cubre la cuenta completa y avisa por correo antes de pasarse. Cómo revisarlo:
[runbooks → costos](runbooks.md#costos-y-presupuesto).

Apagado para ahorrar (anotado en `infra/README.md`): access logs del ALB, VPC flow logs, exportación de logs de RDS,
Container Insights.

## Staging vs producción

Las únicas diferencias permitidas (diseño §2, actualizado con L7 y L9). Todo lo demás —módulos, imagen, task
definitions, pipeline, alarmas, forma de IAM— es idéntico: producción será otro root en `infra/envs/` con otro `.tfvars`.

| Perilla | Staging | Producción (**Pendiente**) |
|---|---|---|
| RDS | `db.t4g.micro`, single-AZ, backups 7 días | `db.t4g.small` o mayor, Multi-AZ, 14–30 días |
| RDS Proxy | No | Solo si el número de conexiones lo exige |
| Egress | 1 NAT Gateway | NAT por AZ o uno compartido |
| Tareas de la API | 2 × 0.25 vCPU / 0.5 GB | 2–4 × 0.5 vCPU / 1 GB con autoescalado |
| Retención de logs | 14 días | 90 días |
| Dominio | `app.` / `api.staging.peopleflow.tech` (subzona) | Zona raíz `peopleflow.tech` directamente |
| Datos | Sintéticos | Reales |
| Cómo llega el código | Cada merge a `main` | Promoción de la **misma imagen** ya probada en staging (tag `vX.Y.Z` o dispatch, con aprobadores) |

## Pendientes conocidos

Resumen de [`infra/README.md` → Open TODOs](../../infra/README.md) y diseño §12:

- Frontend en Amplify y sus variables secretas de rama. **Pendiente.**
- SES (T8) y la Lambda post-confirmation de Cognito (`backend/cmd/postconfirmation`). **Pendiente.**
- Roles de BD separados para migrar y para servir (hoy la API es dueña del esquema).
- Health check de contenedor `/healthz` (la imagen distroless no tiene shell; hoy la señal es `/readyz` del ALB).
- Límites de rate en memoria: con 2 tareas cada límite es por tarea (×2 efectivo). Aceptado en staging.
- Simulacro de restauración de backups (diseño §11).
