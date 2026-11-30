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

Índice: [primer despliegue](#primer-despliegue-orden) · [deploy manual](#deploy-manual) · [rollback](#rollback) ·
[migraciones](#correr-migraciones-a-mano) · [db-admin](#correr-db-admin) · [secretos](#rotar-secretos) ·
[escalar](#escalar-la-api) · [logs y alarmas](#logs-y-alarmas) · [drift](#revisar-drift) ·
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
| 8 | Crear el environment `staging` en GitHub (solo rama `main`) y sus variables | §7 |
| 9 | Frontend en Amplify | §8 — **Pendiente** |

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
| `nextauth-secret` | Solo frontend | **Pendiente** (Amplify). Rotarlo cierra las sesiones activas. |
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

Referencia: fijo estimado ~USD 109 + ~2–5 de uso, antes de impuestos ([tabla](arquitectura-staging.md#costo-mensual)).
Los rubros más grandes son NAT Gateway, ALB y RDS.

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
