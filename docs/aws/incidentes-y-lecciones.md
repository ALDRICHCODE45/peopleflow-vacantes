# Incidentes y lecciones al levantar staging

Lo que falló (o casi falla) entre el diseño (2026-11-29) y el primer deploy automático (2026-11-30), cómo se arregló
y qué nos llevamos. Evidencia: el log L1–L15 de [`odd/tasks/aws-phase-design.md`](../../odd/tasks/aws-phase-design.md)
y los commits en `main` (`git show --stat <sha>`).

## Resumen

| # | Qué pasó | Dónde se detectó | Arreglo | Commit |
|---|---|---|---|---|
| 1 | La API no arrancaba: faltaban `IDENTITY_JWT_CACHE_TTL` / `IDENTITY_JWT_FETCH_TIMEOUT` | Smoke local de la imagen (L6) | Variables agregadas a la task definition | `55759816` |
| 2 | El log de arranque no decía por qué fallaba | Mismo smoke (L6) | Clasificación segura del fallo + etapa en purgas (T10) | `c99853c1` |
| 3 | Un PR de fork con rama `main` podía disparar el deploy | Verificación independiente (L6) | Condición estricta en `deploy-staging.yml` + validar `image_tag` | `eb3ca894` |
| 4 | Rol de deploy con permisos de más | Verificación independiente (L6) | Acotado a la familia de la API; rol de plan opcional | `500018e8` |
| 5 | `terraform plan` nunca quedaba en "No changes" | Plans de staging | `apply_method` de `rds.force_ssl`; ARN de familia conocido al planear | `a114aeeb` |
| 6 | El servicio ECS apuntaba a una imagen inexistente (`:bootstrap`) | Primer arranque | Apuntarlo a la última revisión con `update-service` | `e15c9829` |
| 7 | `gate-arch` fallaba por `backend/Dockerfile` | CI del PR #1 | Quitar Docker de los non-goals de archguard | `e20357a0` |
| 8 | `pnpm build` fallaba en CI | CI del PR #1 | Variables de build de ejemplo | `a16c04ae` |
| 9 | Tests unitarios del frontend: 20–28 min | CI del PR #1 (L11) | 5 shards en paralelo (T12) | `d1519704` |
| 10 | Test de plan geo inestable | CI run `46375624274` (L13) | Sembrar datos + `ANALYZE`; fijar Postgres 16.16 (T13) | `187cfc8f` |
| 11 | e2e retrasaba el deploy 18+ min | CI de `main` tras el merge (L15) | e2e en su propio workflow (T14) | `f0385ae1` |

## Detalle

### 1–2. Variables de JWT faltantes y un log que no explicaba nada

- **Síntoma**: la imagen corrida en local con la configuración de staging salía de inmediato.
- **Causa**: el verificador de JWT exige `IDENTITY_JWT_CACHE_TTL` e `IDENTITY_JWT_FETCH_TIMEOUT`; el Terraform de
  staging no los definía. Además el mensaje de error no nombraba la variable.
- **Arreglo**: `10m` y `5s` en `infra/envs/staging/main.tf` (`55759816`). Después (T10, `c99853c1`) la API escribe al
  morir una línea JSON con `"msg":"server failed"`, una `classification` y un `reason` seguro que nombra la variable
  **sin** imprimir su valor; las purgas dicen en qué etapa fallaron
  ([`backend/docs/runtime-startup-failures.md`](../../backend/docs/runtime-startup-failures.md)).
- **Lección**: probar la imagen con la configuración real **antes** de subirla a AWS. En ECS lo único que queda de una
  tarea muerta es lo que imprimió en CloudWatch: los errores de arranque deben ser accionables y no filtrar secretos.

### 3. Deploy disparable desde un fork

- **Causa**: `workflow_run` con `branches: [main]` filtra por el **nombre** de la rama de la corrida de CI. Un PR desde
  un fork cuya rama se llame `main` pasaba el filtro.
- **Arreglo** (`eb3ca894`): el job solo corre si la corrida de CI fue `success`, de un `push`, en `main` y del propio
  repositorio. El `image_tag` manual se valida como SHA (7–40 hex) porque se reutiliza en scripts.
- **Lección**: los triggers `workflow_run` y las entradas de `workflow_dispatch` son superficie de ataque; validarlos
  explícitamente. La regla del environment `staging` (solo `main`) es la segunda barrera.

### 4. Rol de deploy demasiado amplio

- **Arreglo** (`500018e8`): `ecs:RunTask` solo para la familia `peopleflow-staging-api` en el cluster de staging,
  `iam:PassRole` solo para los dos roles de la API; así la familia `db-admin` y el secreto maestro quedan fuera de
  alcance. El rol `gha-ci-plan` pasó a ser opcional (`create_ci_plan_role`, apagado) porque podría leer el state.
- **Lección**: escribir permisos contra nombres concretos y revisar "¿qué más podría hacer este rol?".

### 5. Diffs perpetuos

Ver [aprendizaje → diffs perpetuos](aprendizaje-terraform.md#diffs-perpetuos-y-drift). **Lección**: un plan limpio
después del apply es requisito; si no, los cambios reales se esconden entre los falsos.

### 6. El servicio apuntaba a `:bootstrap`

- **Causa**: el servicio ignora cambios de `task_definition` (el CD es dueño de la revisión). Se creó con la primera
  revisión, cuya imagen `:bootstrap` nunca existió; aplicar con otro `api_image_tag` registró revisiones nuevas, pero el
  servicio no las tomó.
- **Arreglo** (`e15c9829`): `aws ecs update-service --task-definition <familia> --desired-count 2` y luego
  `api_desired_count = 2` en el tfvars para que el plan quede limpio.
- **Lección**: `ignore_changes` tiene efecto también la primera vez; documentar quién es dueño de cada atributo.

### 7. archguard bloqueaba el Dockerfile

- **Causa**: el gate de arquitectura tenía Docker como "non-goal" bloqueado de una fase anterior.
- **Arreglo** (`e20357a0`): Docker sale de la lista (la imagen ya es una meta de la fase AWS); Terraform y workers
  siguen vetados dentro de `backend/`.
- **Lección**: los guardrails de una fase deben revisarse cuando cambia el alcance.

### 8. El build de Next.js necesita variables

- **Causa**: el frontend valida sus variables de servidor al cargar los módulos, así que `pnpm build` falla sin ellas.
- **Arreglo** (`a16c04ae`): en CI el build usa el perfil local-preview (orígenes `127.0.0.1`) y placeholders evidentes
  para Cognito y NextAuth; ese build nunca se despliega. Los valores reales vivirán en Amplify.
- **Lección**: en Next.js la configuración se lee en **build** y no solo en runtime; en Amplify, cambiar una variable
  exige reconstruir ([`docs/decision-frontend-hosting.md`](../decision-frontend-hosting.md)).

### 9. Tests del frontend lentos

- **Contexto**: ~12.6k tests en ~730 archivos corren en serie (`--no-file-parallelism`) en un runner de 4 núcleos.
- **Arreglo** (`d1519704`): matriz `frontend-unit` de 5 shards; cada shard sigue en serie internamente. Resultado: 3–6.5
  min por shard en vez de ~28 min (L13).

### 10. Test de plan geo inestable

- **Síntoma**: `TestPublicGeoSearchIndexCapability` falló en CI (el planner eligió `vacancy_public_company_idx`), pasó
  en otra corrida y en local.
- **Primera hipótesis (descartada)**: diferencia de versión menor de Postgres.
- **Causa real** (L14): cuando autoanalyze corre sobre la tabla de proyección **vacía**, todas las estimaciones bajan a
  `rows=1` y el otro índice empata o gana en costo. Reproducido en 16.14 y 16.16.
- **Arreglo** (`187cfc8f`): el test siembra 256 proyecciones en su transacción (que se revierte) y corre `ANALYZE`; la
  aserción no cambió. Además, CI fija `postgres:16.16` para que las actualizaciones sean deliberadas.
- **Lección**: un test que asume un plan de ejecución necesita estadísticas realistas; un re-run "porque es flaky" solo
  compra tiempo.

### 11. e2e en el camino del deploy

- **Causa**: `deploy-staging` espera a que **todo** el workflow `ci` termine. El job e2e (informativo, 20+ min) estaba
  dentro de `ci.yml`, así que retrasaba cada deploy.
- **Mitigación del día** (L15): con los checks requeridos en verde se canceló la corrida y se lanzó el deploy a mano: run
  `46384665213` exitoso (OIDC, build/push, task definition, migración, rolling deploy, smoke 200). El deploy por
  `workflow_run` de la corrida cancelada se omitió, como estaba diseñado.
- **Arreglo** (`f0385ae1`): e2e se mudó a `e2e.yml`, que corre en paralelo y no bloquea.
- **Lección**: con `workflow_run`, el workflow disparador debe contener solo lo que debe bloquear el deploy.

## Otras lecciones del camino

| Tema | Lección | Evidencia |
|---|---|---|
| Región de la AWS CLI | Al cargar los secretos, `aws secretsmanager put-secret-value` falló con `NoRegion`: la CLI no tenía región por defecto (Terraform sí, por variable; STS no la exige). Se resolvió con `aws configure set region us-east-1`. Los comandos de `infra/README.md` asumen esa configuración | Sesión del 2026-11-29 (paso 19) |
| DNS: registros CAA de Cloudflare | No copiarlos a Route 53: omiten `amazon.com` y bloquearían el certificado de ACM | `infra/README.md` §2b (`e72c31b2`) |
| Cambio de NS | No aplicar staging hasta que `dig NS peopleflow.tech +short` muestre solo los NS de Route 53; si no, la validación de ACM se queda esperando | `infra/README.md` §2d |
| Egress vs presupuesto | Elegir NAT Gateway (más parecido a producción) subió el fijo a ~USD 109; se agregó un presupuesto de USD 130 con alertas | L9, `a462d029` |
| Pruebas de integración | Solo contra BD desechable; nunca leer `backend/.env` en CI | T3 `2b283643`, T3b `ab314405` |
| Disco efímero | Fargate pierde su disco en cada deploy: los CVs pasaron a S3 | T7 `f19a018f` |
| Secretos | Terraform crea los contenedores de Secrets Manager, el operador carga los valores; así no llegan al state | `envs/staging/secretsmanager.tf` |
