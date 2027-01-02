# Runbooks de staging

Comandos para operar staging. **Los ejecuta solo el dueño de la cuenta** con sus credenciales (S3); los agentes no
corren comandos de AWS. La instalación completa paso a paso está en [`infra/README.md`](../../infra/README.md); aquí
se resume y se agregan las operaciones del día a día.

## Antes de cualquier comando

```sh
export AWS_PROFILE=<tu-perfil>
export AWS_REGION=us-east-1          # los comandos de abajo no pasan --region
aws sts get-caller-identity          # confirma cuenta y usuario antes de tocar nada
cd infra/envs/staging                # casi todos los comandos usan `terraform output` de este root
```

> **Correr Terraform solo dentro de `infra/envs/staging` o `infra/bootstrap`.** Fuera de esos directorios
> `terraform output` no encuentra state y devuelve vacío; los comandos que lo usan fallan de formas confusas (por
> ejemplo, `TASK=$(eval "$(terraform output -raw geo_import_command)")` queda vacío y el siguiente
> `aws ecs wait tasks-stopped` responde «Tasks can not be blank»). Si un
> `git pull` trae un **módulo nuevo** (por ejemplo `modules/ses`), correr `terraform init` otra vez antes de `plan`.
> Un **output nuevo** solo aparece después de un `terraform apply` (aunque no cambie ningún recurso).

Nombres fijos de staging (útiles cuando no se quiere leer outputs):

| Recurso | Nombre |
|---|---|
| Cluster ECS / servicio | `peopleflow-staging` / `api` |
| Familia de la task definition de la API | `peopleflow-staging-api` |
| Repositorio ECR | `peopleflow-staging-api` |
| Instancia RDS | `peopleflow-staging` |
| Log groups | `/peopleflow/staging/api` (API, migrate, purgas), `/peopleflow/staging/jobs` (`db-admin`) |
| Prefijo de alarmas | `peopleflow-staging-` |
| Presupuesto | `peopleflow-monthly` |
| App de Amplify / rama | `d1bx36059ypj0t` / `main` |
| Identidad SES / configuration set | `staging.peopleflow.tech` / `peopleflow-staging` |

Índice: [primer despliegue](#primer-despliegue-orden) · [deploy manual](#deploy-manual) · [rollback](#rollback) ·
[migraciones](#correr-migraciones-a-mano) · [catálogo geo](#cargar-o-refrescar-el-catálogo-geográfico) ·
[db-admin](#correr-db-admin) · [secretos](#rotar-secretos) · [Amplify](#seguir-un-build-de-amplify) ·
[SES](#ses-estado-y-etapa-2) · [deploy de la API fallido](#el-deploy-de-la-api-falló) · [escalar](#escalar-la-api) · [logs y alarmas](#logs-y-alarmas) · [drift](#revisar-drift) ·
[costos](#costos-y-presupuesto) · [emergencias](#emergencias)

## Primer despliegue (orden)

Ya se hizo una vez (L9–L15). Sirve para recrear staging o como plantilla de producción. Detalle en `infra/README.md`.

| # | Paso | Sección de `infra/README.md` |
|---|---|---|
| 1 | `infra/bootstrap`: `terraform init` → `plan -out` → `apply` (state local la primera vez) | §1 |
| 2 | Migrar el state del bootstrap al bucket: `cp backend.hcl.example backend.hcl` y `terraform init -migrate-state -backend-config=backend.hcl` | Open TODOs (último punto), `bootstrap/backend.tf` |
| 3 | Inventariar el DNS actual y cambiar los NS en el registrador a los 4 de Route 53; verificar con `dig NS peopleflow.tech +short` | §2b–§2d |
| 4 | `infra/envs/staging`: `init -backend-config=backend.hcl`, `plan -var-file=staging.tfvars -out=staging.tfplan`, `apply staging.tfplan` con `api_desired_count = 0`; confirmar el correo de SNS | §3 |
| 5 | Cargar los valores de los secretos y el DSN de `db-app`; correr `db-admin` | §4 |
| 6 | Construir y subir la primera imagen; poner `api_image_tag = "<SHA>"` y aplicar | §5 |
| 7 | Correr la primera migración; apuntar el servicio a la última revisión con `--desired-count 2`; poner `api_desired_count = 2`; el plan debe quedar sin cambios | §6 |
| 7b | Cargar el catálogo geográfico (tarea `geoimport`) | §6b |
| 8 | Crear el environment `staging` en GitHub (solo rama `main`) y sus variables | §7 |
| 9 | Frontend en Amplify: **primero** instalar la Amplify GitHub App, luego `enable_amplify = true` + apply con token, variables secretas de rama, acotar el bootstrap al app id | §8 |
| 10 | SES: identidad, esperar DKIM, pedir acceso a producción, activar envío (`enable_ses_sending = true`) | §9a–§9d |
| 11 | Cognito custom message Lambda (`cognito_custom_message_enabled`) | §9e |
| 12 | Custom OAuth domain (`cognito_custom_domain_enabled`) | §9f |
| 13 | Sitio de marketing (`marketing_site_enabled`, `marketing_site_dns_enabled`) | §12 |
| 14 | Eliminar dev seed en staging (`infra/ops/remove-dev-seed.sql` vía db-admin) | §10 |

Estado al 2026-12-21: pasos 1–14 hechos. Pendiente: ingestión de rebotes/quejas SES (suscripción al tópico SNS).

Hasta el paso 7 las purgas nocturnas fallan (no hay imagen) y llega un correo por cada una: es esperado.

## Deploy manual

Redesplegar el `main` actual (construye la imagen otra vez si hace falta):

```sh
gh workflow run deploy-staging.yml --ref main
gh run watch "$(gh run list --workflow deploy-staging.yml --limit 1 --json databaseId -q '.[0].databaseId')"
```

También desde GitHub: *Actions → deploy-staging → Run workflow* con rama `main`. Otra rama no funciona: el environment
`staging` solo acepta `main`.

Ver qué imagen corre ahora:

```sh
TD=$(aws ecs describe-services --cluster peopleflow-staging --services api \
  --query 'services[0].taskDefinition' --output text)
aws ecs describe-task-definition --task-definition "$TD" \
  --query 'taskDefinition.containerDefinitions[0].image' --output text     # …/peopleflow-staging-api:<SHA>
```

## Rollback

```sh
# Últimas 10 imágenes en ECR (la más nueva al final)
aws ecr describe-images --repository-name peopleflow-staging-api \
  --query 'sort_by(imageDetails,&imagePushedAt)[-10:].[imagePushedAt,imageTags[0]]' --output table

gh workflow run deploy-staging.yml --ref main -f image_tag=<SHA-bueno>
```

El workflow no construye, registra una revisión con esa imagen, corre su `migrate up` y actualiza el servicio. El
esquema **no** retrocede: por eso las migraciones siguen expand/contract ([flujo de entrega](flujo-de-entrega.md#4-política-de-migraciones-expandcontract)).
Si el problema es una migración, la corrección es otra migración hacia adelante.

## Correr migraciones a mano

Normalmente las corre el CD. A mano (usa la última revisión de la familia de la API):

```sh
CLUSTER=$(terraform output -raw ecs_cluster_name)
TASK=$(eval "$(terraform output -raw migrate_command)")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" \
  --query 'tasks[0].containers[0].exitCode'                    # debe ser 0
```

Si sale distinto de 0, el log está en `/peopleflow/staging/api` (el binario `migrate` imprime una línea JSON
`{"command","stage","error"}` y sale con código 3; ver [`backend/docs/runtime-startup-failures.md`](../../backend/docs/runtime-startup-failures.md)).

## Cargar o refrescar el catálogo geográfico

Las migraciones crean las tablas geo vacías. Sin este paso `/v2/geo/countries` responde `{"items":[]}` y la UI muestra
«No pudimos cargar estados» (eso pasó en staging; ver [incidentes](incidentes-y-lecciones.md#16-catálogo-geográfico-vacío-en-staging)).
Requiere una imagen que ya traiga `/app/geoimport` (desde PR #6, `a5db63c4`).

```sh
CLUSTER=$(terraform output -raw ecs_cluster_name)
TASK=$(eval "$(terraform output -raw geo_import_command)")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" \
  --query 'tasks[0].containers[0].exitCode'                    # 0
aws logs tail /peopleflow/staging/api --since 15m --filter-pattern '"imported"'
curl -fsS "$(terraform output -raw api_url)/v2/geo/countries/MX/states"   # 32 estados
```

Resultado esperado (carga del 2026-12-01): `countries=249 states=32 municipalities=2478` y 31,867 códigos postales.

- Si `terraform output geo_import_command` no existe: el output es nuevo y todavía no está en el state. Correr
  `terraform apply -var-file=staging.tfvars` (no cambia recursos, solo registra outputs) y repetir.
- Es **idempotente** (una transacción, upserts, nunca borra): se puede repetir sin miedo. Volver a correrlo cuando
  cambie `backend/db/geo` y la imagen nueva ya esté desplegada.
- Si un refresco deja fuera códigos importados antes, sale con exit 1 (`orphan check refused import`). Revisar esos
  códigos antes de repetir con `-allow-orphans` (los viejos se conservan).

## Correr db-admin

Crea o re-asigna contraseña al rol `peopleflow_app` desde el secreto `db-app` y lo hace dueño de la BD. Es idempotente.

```sh
CLUSTER=$(terraform output -raw ecs_cluster_name)
TASK=$(eval "$(terraform output -raw db_admin_command)")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" \
  --query 'tasks[0].containers[0].exitCode'                    # 0
aws logs tail /peopleflow/staging/jobs --log-stream-name-prefix db-admin --since 15m
```

## Rotar secretos

Helpers (los mismos de `infra/README.md` §4 y §8):

```sh
S() { terraform output -json secret_arns | jq -r ".$1"; }
G() { aws secretsmanager get-secret-value --secret-id "$(S "$1")" --query SecretString --output text; }
redeploy() {
  aws ecs update-service --cluster peopleflow-staging --service api --force-new-deployment > /dev/null
  aws ecs wait services-stable --cluster peopleflow-staging --services api
}
```

ECS inyecta los secretos **al arrancar** cada tarea: después de cambiar un valor que usa la API hay que forzar un
deploy nuevo (`redeploy`). Las purgas toman el valor nuevo en su siguiente ejecución.

| Secreto | Lo usa | Cómo rotarlo |
|---|---|---|
| `db-app` (DSN de la API) | API, migrate, purgas, `db-admin` | Ver abajo. |
| `notifications-unsubscribe-keys` | API | Lista `kid:base64key`; **la primera firma y todas verifican**. Anteponer una llave nueva y conservar la anterior. |
| `audit-proxy-secret` | API y BFF de Next.js | Cambiar en Secrets Manager, `redeploy`, y (cuando exista Amplify) actualizar la variable de rama y reconstruir. Hay una ventana breve en que no coinciden. |
| `nextauth-secret` | Solo frontend (variable de rama de Amplify) | Cambiar en Secrets Manager, volver a cargar las variables de rama y reconstruir ([Amplify](#variables-secretas-de-la-rama)). Rotarlo cierra las sesiones activas. |
| Maestro de RDS | Solo `db-admin` | Lo administra y rota RDS; no hay que hacer nada. |
| Secreto del cliente web de Cognito | Frontend | Lo genera Terraform y está en el state. Procedimiento de rotación **Pendiente**. |

**`db-app`** (genera la contraseña local y la manda directo a Secrets Manager):

```sh
PW=$(openssl rand -hex 32)
jq -n --arg u "$(terraform output -raw db_app_username)" --arg pw "$PW" \
      --arg dsn "$(terraform output -raw db_app_dsn_template)" \
      '{username: $u, password: $pw, dsn: ($dsn | sub("PASSWORD"; $pw))}' \
  | aws secretsmanager put-secret-value --secret-id "$(S db_app)" --secret-string file:///dev/stdin
unset PW
# correr db-admin (sección anterior) para cambiar la contraseña del rol, y enseguida:
redeploy
```

Entre `db-admin` y el final de `redeploy`, las conexiones **nuevas** de las tareas viejas fallan: hacerlo en un
momento tranquilo.

**`notifications-unsubscribe-keys`** (de `k1` a `k2`):

```sh
NEW=$(openssl rand -base64 32)
printf 'k2:%s,%s' "$NEW" "$(G notifications_unsubscribe_keys)" | aws secretsmanager put-secret-value \
  --secret-id "$(S notifications_unsubscribe_keys)" --secret-string file:///dev/stdin
unset NEW
redeploy
```

Quitar `k1` en otra rotación, cuando ya no importen los enlaces de baja firmados con ella.

**`audit-proxy-secret`**:

```sh
openssl rand -hex 32 | tr -d '\n' | aws secretsmanager put-secret-value \
  --secret-id "$(S audit_proxy)" --secret-string file:///dev/stdin
redeploy
```

## Seguir un build de Amplify

Amplify construye solo en cada push a `main` (no espera a CI). Para ver en qué va:

```sh
APP_ID=d1bx36059ypj0t
aws amplify list-jobs --app-id "$APP_ID" --branch-name main --max-results 5 \
  --query 'jobSummaries[].[jobId,status,commitId,startTime]' --output table
JOB=<jobId>
aws amplify get-job --app-id "$APP_ID" --branch-name main --job-id "$JOB" \
  --query 'job.steps[].[stepName,status,logUrl]' --output table
```

`logUrl` es un enlace temporal al log de cada paso (`curl -s "<logUrl>" | tail -50`). En la consola: *Amplify → Apps
→ la app → rama `main` → Deployments*. La consola puede mostrar «We couldn't load your Amplify plan» con el usuario
IAM; no impidió ver ni correr builds.

Lanzar un build a mano (después de cambiar variables, por ejemplo):

```sh
aws amplify start-job --app-id "$APP_ID" --branch-name main --job-type RELEASE
```

| Síntoma en el log | Causa probable | Acción |
|---|---|---|
| `Permission denied (publickey)` / «Unable to clone repository» | La app se creó antes de instalar la Amplify GitHub App y quedó clonando con llave SSH | [Recrear la app](#recrear-la-app-de-amplify) |
| `NEXTAUTH_SECRET: must be a non-empty string` | Faltan las variables secretas de rama | [Cargarlas](#variables-secretas-de-la-rama) y `start-job` |
| El build pasa pero el login falla en `*.amplifyapp.com` | Esa URL no es callback de Cognito | Probar solo en `https://app.staging.peopleflow.tech` |

### Variables secretas de la rama

Terraform maneja las variables no secretas (a nivel app) e **ignora** las de la rama. Las secretas se cargan así (helpers
`S`/`G` de [rotar secretos](#rotar-secretos)):

```sh
aws amplify update-branch --app-id "$APP_ID" --branch-name main --environment-variables \
  "NEXTAUTH_SECRET=$(G nextauth),AUDIT_PROXY_SECRET=$(G audit_proxy),COGNITO_CLIENT_SECRET=$(terraform output -raw cognito_web_client_secret)" > /dev/null
aws amplify start-job --app-id "$APP_ID" --branch-name main --job-type RELEASE
```

`--environment-variables` **reemplaza** el conjunto completo de variables de la rama: pasar siempre las tres. La
salida se manda a `/dev/null` porque la respuesta incluye los valores.

### Recrear la app de Amplify

Solo si la app quedó conectada por llave SSH (síntoma de arriba) o hay que reconectarla desde cero.
`aws amplify update-app --access-token` **no** migra la conexión (la migración a la GitHub App solo existe en la
consola), así que se recrea:

1. Confirmar que la **Amplify GitHub App** (`aws-amplify-us-east-1`) está instalada con *Only select repositories* →
   este repo (*GitHub → Settings → Applications → Installed GitHub Apps*). Si al instalarla el regreso a AWS muestra
   «Bad request», no importa: lo que cuenta es que aparezca en esa lista.
2. Crear un token **clásico** con **solo `admin:repo_hook`** y la expiración más corta.
3. Recrear:

   ```sh
   export TF_VAR_amplify_github_access_token=<token>
   terraform apply -var-file=staging.tfvars -replace='module.amplify[0].aws_amplify_app.this'
   unset TF_VAR_amplify_github_access_token
   ```

4. **Revocar el token** en GitHub de inmediato.
5. La app tiene un **id nuevo** (`terraform output -raw amplify_app_id`): cargar otra vez las
   [variables secretas de rama](#variables-secretas-de-la-rama) y lanzar un build.
6. Acotar el rol de deploy al id nuevo ([abajo](#acotar-el-rol-de-deploy-a-la-app-de-amplify)).
7. Esperar a que el dominio `app.staging.peopleflow.tech` aparezca como *Available* en la consola (Amplify crea sus
   propios registros en Route 53).

Después, `terraform plan -var-file=staging.tfvars` debe quedar sin cambios aunque el token ya no exista (el módulo pasa
`null` y ignora `access_token` y `repository`).

### Acotar el rol de deploy a la app de Amplify

El bootstrap empieza con `staging_amplify_app_id = "*"` porque la app aún no existe. Cuando ya existe:

```sh
cd ../../bootstrap
# terraform.tfvars: staging_amplify_app_id = "d1bx36059ypj0t"
terraform plan                     # solo cambia la política de gha-deploy-staging
terraform apply
cd ../envs/staging
```

Con eso `gha-deploy-staging` solo puede `StartJob`/`GetJob`/`GetBranch` en `apps/d1bx36059ypj0t/branches/main`. Ya se
hizo para la app actual; repetirlo si la app se recrea.

## SES: estado y etapa 2

Estado al 2026-12-21:

| Qué | Estado |
|---|---|
| Identidad `staging.peopleflow.tech` | Verificada: `verified=True`, DKIM `SUCCESS`, MAIL FROM `mail.staging.peopleflow.tech` `SUCCESS`; DMARC `p=none` publicado |
| Acceso a producción (salir del sandbox) | **Concedido**: `ProductionAccessEnabled = true`, comprobado el 2026-12-21 |
| Envío desde la API | **Activo** desde 2026-12-02: `enable_ses_sending = true` → `NOTIFICATIONS_MAILER=ses` |
| Cognito envía a través de SES | **Activo** (`cognito_email_via_ses = true`) |
| Custom message Lambda | **Activo** (`cognito_custom_message_enabled`): emails de Cognito con diseño de marca |
| Ingestión de rebotes/quejas | **Pendiente**: el tópico SNS `peopleflow-staging-ses-events` existe pero no tiene suscriptor |

Revisar:

```sh
aws sesv2 get-email-identity --email-identity staging.peopleflow.tech \
  --query '{verified:VerifiedForSendingStatus,dkim:DkimAttributes.Status,mailFrom:MailFromAttributes.MailFromDomainStatus}'
aws sesv2 get-account --query '{production:ProductionAccessEnabled,review:Details.ReviewDetails.Status,quota:SendQuota}'
```

Rollback: `enable_ses_sending = false`, apply y deploy (regresa a `log`, detalle en [`infra/README.md` §9d](../../infra/README.md)).

## El deploy de la API falló

`deploy-staging` corre con cada merge que toca `backend/**` ([flujo de entrega](flujo-de-entrega.md#si-el-deploy-falla)).

```sh
gh run list --workflow deploy-staging.yml --limit 3
gh run view <run-id> --log-failed
gh run rerun <run-id> --failed              # solo si la falla fue pasajera (red, runner)
gh workflow run ci.yml --ref main           # prueba main completo si se sospecha de dos PRs juntos
```

Si la falla es del código o de una migración, corregirla con otro PR. Ojo: Amplify ya publicó el frontend de ese merge.

## Escalar la API

La cantidad de tareas la maneja Terraform (`api_desired_count`); solo la task definition se ignora.

```sh
# 1. Editar staging.tfvars: api_desired_count = 3
terraform plan -var-file=staging.tfvars -out=staging.tfplan    # debe cambiar solo desired_count (y el umbral de la alarma si pasa de/a 0)
terraform apply staging.tfplan
```

Para cambiar CPU/memoria u otra opción de la task definition: **primero** poner `api_image_tag` con el SHA que corre hoy
([deploy manual](#deploy-manual) muestra cómo verlo); Terraform registra su propia revisión con esa imagen. El servicio
toma esa revisión en el siguiente deploy del CD.

## Logs y alarmas

```sh
aws logs tail /peopleflow/staging/api --since 30m --follow                  # API, migrate y purgas
aws logs tail /peopleflow/staging/api --since 1h --filter-pattern '"server failed"'   # API que no arranca
aws logs tail /peopleflow/staging/jobs --since 1d                           # db-admin

aws cloudwatch describe-alarms --alarm-name-prefix peopleflow-staging- --state-value ALARM \
  --query 'MetricAlarms[].[AlarmName,StateReason]' --output table

aws ecs describe-services --cluster peopleflow-staging --services api \
  --query 'services[0].{desired:desiredCount,running:runningCount,events:events[:5].message}'
```

Cuando la API no arranca, escribe una sola línea JSON con `"msg":"server failed"` y un `classification`
(`config_invalid`, `database_unavailable`, …). Las purgas fallidas escriben `<nombre> purge failed: <etapa>` y además
llega un correo por la regla de tareas fallidas. Referencia: [`backend/docs/runtime-startup-failures.md`](../../backend/docs/runtime-startup-failures.md).

## Revisar drift

Después de cualquier cambio manual, y de vez en cuando:

```sh
terraform plan -var-file=staging.tfvars                 # esperado: "No changes."
terraform -chdir=../../bootstrap plan                   # bootstrap (usa terraform.tfvars)
```

Si aparece un cambio que nadie hizo en código: o se lleva el cambio al código/tfvars (p. ej. `api_desired_count`), o
se deja que Terraform lo regrese con `apply`. Ver [aprendizaje → drift](aprendizaje-terraform.md#diffs-perpetuos-y-drift).

## Costos y presupuesto

```sh
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
aws budgets describe-budget --account-id "$ACCOUNT" --budget-name peopleflow-monthly \
  --query 'Budget.{limite:BudgetLimit.Amount,actual:CalculatedSpend.ActualSpend.Amount,pronostico:CalculatedSpend.ForecastedSpend.Amount}'

# Gasto del mes por servicio (Cost Explorer cobra cada llamada a la API; no la automatices)
aws ce get-cost-and-usage \
  --time-period Start=$(date +%Y-%m-01),End=$(date -d tomorrow +%Y-%m-%d) \
  --granularity MONTHLY --metrics UnblendedCost \
  --group-by Type=DIMENSION,Key=SERVICE \
  --query 'ResultsByTime[0].Groups[].[Keys[0],Metrics.UnblendedCost.Amount]' --output table
```

Referencia: fijo estimado ~USD 109 con NAT, ~79 [sin él](#quitar-el-nat-de-staging), + ~2–5 de uso, antes de impuestos ([tabla](arquitectura-staging.md#costo-mensual)).
Los rubros más grandes son NAT Gateway, ALB y RDS.

## Quitar el NAT de staging

Decisión L20 (2027-01-02). Ahorra unos 30 USD al mes antes de impuestos. Solo staging: [producción sí lo lleva](arquitectura-staging.md#al-crear-producción-no-copies-el-tfvars-de-staging).

**Qué cambia.** Hoy las tareas de la API viven en subnets privadas y salen a internet por el NAT Gateway. Pasan a las
subnets públicas, con IP pública. Nadie puede entrarles desde internet: su security group solo acepta al ALB, igual que
hoy. La base de datos no se mueve: sigue en las subnets privadas. El dominio, los datos y las contraseñas no cambian.

**Por qué en dos pasos.** Si se quita el NAT mientras las tareas viejas todavía salen por él, la API se queda unos
minutos sin Cognito ni correos. Primero se mueven las tareas; cuando están sanas, se quita.

Antes de empezar: que no haya un deploy corriendo, y no hagas merge de cambios del backend hasta terminar el paso 4.

```sh
cd infra/envs/staging
terraform plan        # 0. Antes de tocar nada: debe decir "No changes". Si no, detente y revisa el drift primero.
```

Si el paso 0 quiere cambiar alguna `aws_ecs_task_definition`, pon en tu `staging.tfvars` el `api_image_tag` del commit que
está desplegado (`infra/README.md` §7) y repite.

**1. Cambia una línea** en tu `staging.tfvars`:

```hcl
egress_mode = "public_subnets"
```

**2. Mueve las tareas** (la API y las purgas diarias):

```sh
terraform plan -target=module.api -target=module.purge -out=mover.tfplan
```

Lee el plan antes de aplicarlo. Debe **modificar** `module.api.aws_ecs_service.this` y los horarios de `module.purge`
(subnets y `assign_public_ip`), y terminar con **`0 to destroy`**. Terraform avisa que `-target` es para casos especiales:
este es uno. Si quiere destruir algo, detente.

```sh
terraform apply mover.tfplan
CLUSTER=$(terraform output -json github_environment_variables | jq -r .ECS_CLUSTER)
SERVICE=$(terraform output -json github_environment_variables | jq -r .ECS_SERVICE)
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE" && echo lista
curl -fsS https://api.staging.peopleflow.tech/readyz; echo
```

Entra a staging con tu cuenta: iniciar sesión prueba la salida a Cognito. Si `services-stable` falla o el login no
funciona, regresa `egress_mode = "nat_gateway"` y repite este paso: el NAT sigue encendido.

**3. Quita el NAT:**

```sh
terraform plan -out=nat.tfplan     # destruye 3: aws_eip.nat, aws_nat_gateway.this y aws_route.private_nat. Nada más.
terraform apply nat.tfplan
```

**4. Díselo a GitHub.** El deploy corre las migraciones en una tarea aparte, con la red que dicen estas dos variables. Con
las de antes esa tarea se quedaría sin salida y **el siguiente deploy fallaría**:

```sh
terraform output -json github_environment_variables | jq -r '.ECS_SUBNETS, .ECS_ASSIGN_PUBLIC_IP'
R=ALDRICHCODE45/peopleflow-vacantes
gh variable set ECS_SUBNETS          --env staging -R "$R" --body "$(terraform output -json github_environment_variables | jq -r .ECS_SUBNETS)"
gh variable set ECS_ASSIGN_PUBLIC_IP --env staging -R "$R" --body ENABLED
```

**5. Comprueba un deploy completo**, con la misma imagen que ya está: [Deploy manual](#deploy-manual). Las purgas corren
solas de madrugada; revisa al día siguiente que no haya una alarma.

**6. Presupuesto (opcional).** Con ~79 USD fijos, una alerta de 130 avisa tarde. En `infra/bootstrap`, bájala a 100.

**Regresar.** `egress_mode = "nat_gateway"` y un solo `terraform apply`, sin `-target`: crea el NAT y mueve las tareas.
Mientras el NAT termina de crearse puede haber unos minutos sin salida. Después, el paso 4 con los valores nuevos.

## Emergencias

### Detener la API

```sh
aws ecs update-service --cluster peopleflow-staging --service api --desired-count 0 > /dev/null
aws ecs wait services-stable --cluster peopleflow-staging --services api
```

Efectos: el ALB responde 503; la alarma de hosts sanos se dispara (su umbral sale de `api_desired_count` del tfvars).
Las purgas programadas siguen corriendo. Es **drift**: el siguiente `terraform apply` la vuelve a 2 salvo que también
se ponga `api_desired_count = 0` en `staging.tfvars`. Para volver: `--desired-count 2` (o `apply` con el tfvars en 2).

### Snapshot de RDS antes de una migración riesgosa

```sh
SNAP=peopleflow-staging-pre-$(date +%Y%m%d-%H%M)
aws rds create-db-snapshot --db-instance-identifier peopleflow-staging --db-snapshot-identifier "$SNAP"
aws rds wait db-snapshot-available --db-snapshot-identifier "$SNAP"
```

Luego mergear el cambio. Los snapshots manuales no expiran solos y cuestan almacenamiento: borrarlos cuando ya no se
necesiten. Además existen backups automáticos con recuperación a un punto en el tiempo (7 días). El procedimiento de
restauración aún no se ha ensayado (**Pendiente**, diseño §11).
