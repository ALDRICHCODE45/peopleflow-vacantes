# Incidentes y lecciones al levantar staging

Lo que falló (o casi falla) entre el diseño (2026-11-29), el primer deploy automático de la API (2026-11-30) y el
estado actual de staging (2026-12-21), cómo se arregló y qué nos llevamos. Evidencia: el log L1–L19 de
[`odd/tasks/aws-phase-design.md`](../../odd/tasks/aws-phase-design.md) y los commits en `main` (`git show --stat <sha>`).

Cada incidente sigue el mismo formato: **síntoma** (lo que se vio), **causa**, **arreglo** (con commit o PR) y
**lección**.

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
| 12 | El apply de Amplify fallaba: registros DNS «already exists» | Primer apply real de Amplify | Amplify administra sus registros (`manage_dns_records = false`) | `dbff7dcb` (PR #5) |
| 13 | `terraform plan` fallaba sin el token de GitHub | Plans después de crear la app | Pasar `null` en vez de `""` | `aaa547eb` (PR #5) |
| 14 | Todos los builds de Amplify: `Permission denied (publickey)` | Primer build | Instalar la Amplify GitHub App y recrear la app; ignorar drift de `repository` | `eaea7f2d`, `f43a2ace` (PR #5) |
| 15 | Tests del frontend que fallaban solo en CI | CI de PRs y de `main` | `await waitFor(...)` tras efectos | PR #3 `f10f3d5e`, PR #4 `e0d0d281`, PR #7 `90587ce9` + `52bf8a54`, PR #10 `38c81572` |
| 16 | Catálogo geográfico vacío: «No pudimos cargar estados» | Primer uso de la UI en staging | `geoimport` en la imagen + tarea one-off | `a6b72a95` (PR #6) |
| 17 | «Tasks can not be blank» / outputs vacíos | Operación desde la terminal | Correr Terraform en su root; `apply` para registrar outputs nuevos; `init` tras módulo nuevo | (operación, sin commit) |
| 18 | Un merge no siempre despliega; Amplify publica aunque CI falle | Merges del 2026-12-01 en `main` | Solo mergear PRs en verde; re-run en `main` | (proceso, sin commit) |
| 19 | Build de Amplify sin memoria (OOM) | Amplify console | Ajustar `NODE_OPTIONS --max-old-space-size` en la config de build | PR #16 |
| 20 | Lambda zip obsoleto con un binario del mismo tamaño | Revisión del build del Lambda | Borrar y recrear el zip en `make lambda-custommessage` | PR #22 |
| 21 | Upload de hero video fallaba: body cap de Amplify (~4–6 MB) | Staging, usuario intentó subir video de fondo | Presigned PUT directo a S3 (browser → S3) | PR #28, PR #29 |
| 22 | `POST .../complete` respondía 500 sin causa en log | Staging, después de que el PUT a S3 exitoso | Fargate montaba `/tmp` como root; el contenedor `nonroot` no podía escribir. Fix: `VOLUME ["/tmp"]` en Dockerfile | PR #30 |
| 23 | Video 413 al servirlo por Amplify | Staging, reproducción de hero video | Proxy frontend `/media/sitios/[id]` con rangos de 2 MiB | PR #31 |
| 24 | PR apilado mergeado en su base en vez de en `main` | PR #51 mergeado en `feat/brand-unify` 10 min después de que #50 aterrizó en `main` | Recuperado con PR #53. Lección: retargetear el hijo a `main` antes de mergear, o mergear el hijo primero | PR #53 |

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

### 12. Registros DNS duplicados de Amplify

- **Síntoma**: el primer apply con `enable_amplify = true` falló al crear los CNAME de `app.staging.peopleflow.tech` y
  de la verificación del certificado: el registro ya existía («already exists»).
- **Causa**: cuando la zona de Route 53 está en la **misma cuenta**, Amplify crea y administra esos registros por sí
  mismo al asociar el dominio. El módulo intentaba crear una segunda copia.
- **Arreglo** (`dbff7dcb`, PR #5): variable `manage_dns_records` en `modules/amplify`, por defecto `false`; solo se usaría
  con una zona en otra cuenta o en otro proveedor.
- **Lección**: antes de declarar un recurso en Terraform, saber qué crea el servicio por su cuenta. Dos dueños del
  mismo registro terminan en conflicto.

### 13. Token de GitHub vacío

- **Síntoma**: después de crear la app y revocar el token, `terraform plan` fallaba al validar `access_token`.
- **Causa**: la variable del token queda en `""` y el provider rechaza una cadena vacía (longitud 1–4096), aunque el
  atributo esté en `ignore_changes`.
- **Arreglo** (`aaa547eb`, PR #5): `access_token = var.github_access_token != "" ? var.github_access_token : null`.
- **Lección**: "no definido" en Terraform es `null`, no `""`. `ignore_changes` evita el diff, pero no la validación del
  valor.

### 14. Amplify no podía clonar el repositorio

- **Síntoma**: cada build de Amplify fallaba al clonar con `Permission denied (publickey)` / «Unable to clone
  repository».
- **Causa**: la app se creó **antes** de instalar la Amplify GitHub App (`aws-amplify-us-east-1`). Sin la GitHub App,
  Amplify usa el método viejo: una llave SSH de deploy que no tenía acceso. El orden correcto está en la guía de AWS
  "Setting up the Amplify GitHub App for CloudFormation, CLI, and SDK deployments".
- **Intento que no funcionó**: `aws amplify update-app --access-token` reconectó el repositorio, pero **no migra** la
  app a la GitHub App (esa migración solo existe en la consola). Efecto colateral: AWS guardó la URL del repositorio en
  minúsculas, y Terraform quería cambiarla de vuelta (lo cual pediría otro token).
- **Arreglo**:
  1. Instalar la Amplify GitHub App solo para este repositorio. El regreso a la consola de AWS mostró «Bad request»,
     pero la instalación sí quedó hecha (se confirma en *GitHub → Settings → Applications*).
  2. Token **clásico** con solo `admin:repo_hook`, revocado justo después del apply.
  3. Recrear la app: `terraform apply -var-file=staging.tfvars -replace='module.amplify[0].aws_amplify_app.this'`.
     Resultado: app `d1bx36059ypj0t`.
  4. Con el id nuevo: variables secretas de rama con `aws amplify update-branch` y acotar `staging_amplify_app_id` en
     el bootstrap.
  5. `ignore_changes = [access_token, repository]` en el módulo (`eaea7f2d`) y el orden documentado en
     `infra/README.md` §8 (`f43a2ace`), ambos en PR #5.
- **Lección**: en integraciones con terceros el **orden** de los pasos importa tanto como los pasos. Y
  `terraform apply -replace=<dirección>` es la herramienta para recrear un solo recurso sin tocar el resto.

### 15. Carreras en tests del frontend en runners lentos

- **Síntoma**: tests de Vitest que en local siempre pasaban fallaban de vez en cuando en CI (en PRs y en `main`), sin
  relación con el cambio del PR. Un fallo en `main` dejaba **sin deploy** un merge ya hecho.
- **Causa**: el test esperaba el primer elemento (`findBy*` o `render`) y afirmaba de inmediato algo que depende de
  trabajo posterior: un efecto que carga datos, una acción que se resuelve, el pintado de un canvas. En una laptop ese
  trabajo ya terminó; en un runner de GitHub (más lento y con 5 shards en paralelo) aún no.
- **Arreglo** (sin tocar código de producción, solo tests):
  - PR #3 `f10f3d5e` (pipeline) y PR #4 `e0d0d281` (configuración de la base de talento): los primeros casos.
  - PR #7 `90587ce9` + `52bf8a54`: barrido de **13 aserciones** en 9 archivos con el mismo patrón.
  - PR #10 `38c81572`: la vista previa de PDF de CVs espera el pintado del canvas.
- **Regla**: después de `findBy*`/`render`, todo lo que dependa de efectos se afirma con `await waitFor(...)`.
- **Lección**: "en mi máquina pasa" no prueba nada sobre carreras. Re-correr un job fallido destraba el deploy
  (ver 18), pero el arreglo es el test.

### 16. Catálogo geográfico vacío en staging

- **Síntoma**: en staging los selectores de ubicación mostraban «No pudimos cargar estados»; `/v2/geo/countries`
  respondía `{"items":[]}`.
- **Causa**: las migraciones crean las tablas geo **vacías**. En desarrollo los datos se habían cargado aparte desde
  los CSV de `backend/db/geo/`, pero la imagen no traía ni el importador ni los CSV.
- **Arreglo** (`a6b72a95`, PR #6): la imagen incluye `/app/geoimport` y `/app/db/geo` (~500 KB), y Terraform expone el
  output `geo_import_command` (tarea one-off con la task definition de la API). Carga en staging: **249 países, 32
  estados, 2,478 municipios y 31,867 códigos postales**. Es idempotente.
- **Tropiezo**: el output nuevo no apareció hasta correr `terraform apply` (ver 17).
- **Pendiente**: el archivo de códigos postales viene de SEPOMEX (`backend/db/geo/sources.json`). Falta revisar el
  aviso de redistribución de esos datos y el riesgo de publicarlos si el repositorio es público: **decisión del usuario
  pendiente**.
- **Lección**: "migraciones aplicadas" no significa "datos de referencia cargados". Un ambiente nuevo necesita una
  lista explícita de cargas de catálogo, y la imagen debe traer todo lo que esas cargas usan.

### 17. Outputs vacíos y «Tasks can not be blank»

- **Síntoma**: `TASK=$(eval "$(terraform output -raw geo_import_command)")` dejaba `TASK` vacío y el siguiente
  `aws ecs wait tasks-stopped` fallaba con «Tasks can not be blank».
- **Causas** (dos, independientes):
  - Terraform se corrió **fuera** de `infra/envs/staging`: sin state, `terraform output` no devuelve nada.
  - Un output **nuevo** solo se guarda en el state cuando corre un `apply`; antes, `terraform output` no lo conoce.
- **Arreglo**: correr siempre dentro de `infra/envs/staging` o `infra/bootstrap`; `terraform apply -var-file=staging.tfvars`
  después de un `git pull` que agrega outputs; y `terraform init` cuando aparece un **módulo nuevo** (por ejemplo
  `modules/ses`), o `plan` falla pidiendo instalarlo.
- **Lección**: en scripts, validar que una variable no esté vacía antes de usarla; un error de AWS lejano suele venir
  de un valor vacío más arriba.

### 18. Merge ≠ deploy, y Amplify no espera a CI

> Desde el 2026-12-23 `ci` ya no corre en `main` y el deploy no depende de él; ver
> [flujo de entrega](flujo-de-entrega.md#2-merge--deploy-stagingyml).

- **Síntoma**: un PR ya mergeado no llegó a la API de staging porque la corrida de `ci` en `main` falló por un test
  inestable; al re-correr el job fallido y quedar en verde, el deploy arrancó solo. Amplify, en cambio, construye el
  frontend de cualquier push a `main`, con o sin CI en verde.
- **Causa**: `deploy-staging` depende de la corrida de `ci` **en `main`** (`workflow_run`), no de la del PR. Si esa
  corrida falla (por ejemplo, un test inestable, ver 15), el deploy se omite. Amplify, en cambio, construye en cada
  push a `main` sin mirar CI.
- **Arreglo**: re-correr el job fallido en `main`; al quedar verde, `workflow_run` dispara el deploy solo. Regla de
  proceso: **solo mergear PRs con CI en verde**.
- **Lección**: con dos caminos de entrega (API por GitHub Actions, frontend por Amplify) hay que saber qué vigila
  cada uno. Explicación de push/PR/merge en [flujo de entrega](flujo-de-entrega.md#antes-de-empezar-push-pull-request-y-merge).

### 19. Build de Amplify sin memoria (OOM)

- **Síntoma**: el build de Amplify fallaba con una señal de out-of-memory al correr `pnpm build` del frontend.
- **Causa**: el heap por defecto de Node (~2 GB) se agota en el chequeo de tipos de `next build`, aunque el host
  Standard de Amplify tiene 8 GB.
- **Arreglo** (PR #16): `NODE_OPTIONS=--max-old-space-size=6144 pnpm build` en `infra/modules/amplify/main.tf`.
- **Lección**: que el host tenga memoria no significa que Node la use; el límite del heap se configura aparte.

### 20. Lambda zip obsoleto

- **Síntoma**: tras cambiar el código Go del Lambda y reconstruirlo, el zip podía conservar el binario anterior.
- **Causa**: el binario lleva una fecha fija para que el zip sea reproducible, y `zip -FS` decide si actualiza por fecha
  y tamaño: si el binario nuevo pesaba lo mismo, dejaba el viejo.
- **Arreglo** (PR #22): `make lambda-custommessage` borra el zip y lo crea de nuevo ([`backend/Makefile`](../../backend/Makefile)).
- **Lección**: si fijas las fechas para tener builds reproducibles, no uses herramientas que detectan cambios por fecha.
  Y reconstruye el zip antes del plan: Terraform solo ve el archivo local (`source_code_hash`).

### 21. Upload de hero video bloqueado por body cap de Amplify

- **Síntoma**: el usuario no podía subir un video de fondo en staging (MP4, ~14.7 MB). La petición `POST .../media`
  fallaba o se truncaba.
- **Causa**: Amplify `WEB_COMPUTE` limita request bodies a ~4–6 MB. El flujo original pasaba el archivo por la API.
- **Arreglo** (PR #28, PR #29): presigned PUT directo del navegador a S3, con la API emitiendo el URL y completando la
  subida con validación. Bucket CORS para `https://app.<dominio>`, lifecycle `pending/` de 1 día
  ([`infra/README.md` §11](../../infra/README.md)).
- **Lección**: cualquier archivo que supere unos pocos MB debe ir directo a S3 en un entorno Amplify.

### 22. Upload complete 500: `/tmp` root-owned en Fargate

- **Síntoma**: `POST /v2/me/company/site/media/uploads/{id}/complete` respondía 500 en ~100–140 ms sin causa en el log,
  después de que el PUT a S3 había sido exitoso.
- **Causa**: Fargate monta `/tmp` con el dueño `root`; la imagen distroless corre como `nonroot` (uid 65532) y no podía
  escribir archivos temporales ahí (el paso `complete` descarga, valida y re-sube el archivo).
- **Arreglo** (PR #30): `VOLUME ["/tmp"]` en [`backend/Dockerfile`](../../backend/Dockerfile): al declararlo en
  la misma ruta del montaje, Fargate copia al volumen el `/tmp` de la imagen con sus permisos (`1777`, escribible por
  cualquier usuario).
- **Lección**: en imágenes distroless con `readonlyRootFilesystem`, declarar `VOLUME` para cada ruta escribible que
  necesite el usuario no-root.

### 23. Video 413 al servirse por Amplify

- **Síntoma**: el hero video del sitio de carreras devolvía 413 al reproducirse en el navegador.
- **Causa**: Amplify `WEB_COMPUTE` también limita **response** bodies (~5.7 MB): el video completo supera ese límite
  y Amplify responde 413 con el body vacío.
- **Arreglo** (PR #31): proxy frontend [`frontend/src/app/media/sitios/[id]/route.ts`](../../frontend/src/app/media/sitios/%5Bid%5D/route.ts)
  que sirve el video en rangos de hasta 2 MiB (`MAX_CHUNK`). El navegador pide el siguiente rango automáticamente
  después de cada 206.
- **Lección**: en Amplify WEB_COMPUTE, archivos grandes deben servirse en byte ranges; nunca asumir que el response body
  no tiene límite.

### 24. PR apilado mergeado en su rama base en vez de en `main`

- **Síntoma**: PR #51 se mergeó en `feat/brand-unify` (su rama base) ~10 minutos después de que PR #50 (que era
  `feat/brand-unify`) ya había aterrizado en `main`. Los cambios de #51 no llegaron a `main`.
- **Causa**: mergear #50 no cambió la base de #51, que seguía apuntando a `feat/brand-unify` y se mergeó ahí.
  GitHub solo cambia la base del PR hijo cuando se borra la rama base después de mergearla.
- **Arreglo**: PR #53, abierto desde la misma `feat/brand-unify` hacia `main`, llevó los cambios.
- **Lección**: antes de mergear un PR apilado, retargetear el hijo a `main`. O mergear el hijo
  primero en la base y después la base en `main`.

## Otras lecciones del camino

| Tema | Lección | Evidencia |
|---|---|---|
| Región de la AWS CLI | Al cargar los secretos, `aws secretsmanager put-secret-value` falló con `NoRegion`: la CLI no tenía región por defecto (Terraform sí, por variable; STS no la exige). Se resolvió con `aws configure set region us-east-1`. Los comandos de `infra/README.md` asumen esa configuración | Sesión del 2026-11-29 (paso 19) |
| DNS: registros CAA de Cloudflare | No copiarlos a Route 53: omiten `amazon.com` y bloquearían el certificado de ACM | `infra/README.md` §2b (`e72c31b2`) |
| Cambio de NS | No aplicar staging hasta que `dig NS peopleflow.tech +short` muestre solo los NS de Route 53; si no, la validación de ACM se queda esperando | `infra/README.md` §2d |
| Egress vs presupuesto | Elegir NAT Gateway (más parecido a producción) subió el fijo a ~USD 109; se agregó un presupuesto de USD 130 con alertas. En enero de 2027 se decidió quitarlo de staging y dejarlo obligatorio en producción | L9, `a462d029`; L20 |
| Pruebas de integración | Solo contra BD desechable; nunca leer `backend/.env` en CI | T3 `2b283643`, T3b `ab314405` |
| Disco efímero | Fargate pierde su disco en cada deploy: los CVs pasaron a S3 | T7 `f19a018f` |
| Secretos | Terraform crea los contenedores de Secrets Manager, el operador carga los valores; así no llegan al state | `envs/staging/secretsmanager.tf` |
| SES en dos etapas | Una cuenta SES nueva está en *sandbox* (solo destinatarios verificados, 200/día): primero la identidad con el envío apagado, después pedir producción y recién entonces `enable_ses_sending = true`. La identidad quedó verificada (DKIM, MAIL FROM, DMARC) el 2026-12-01; la solicitud sigue en `PENDING` | PR #8 (`1157ef9d`), `infra/README.md` §9 |
| Mínimo privilegio sobre Amplify | El bootstrap arranca con `staging_amplify_app_id = "*"` (la app no existe aún); en cuanto existe se acota a `d1bx36059ypj0t`. Si la app se recrea, hay que repetirlo | `infra/bootstrap/github_oidc.tf` |
| Variables de Next.js en Amplify | El SSR de Amplify solo ve las variables que existen al construir; el build las escribe en `.env.production`. Cambiar una variable exige un build nuevo | `modules/amplify` (PR #3, `ea8610a1`) |
| Consola de Amplify | Mostró «We couldn't load your Amplify plan» para el usuario IAM; no afectó builds ni deploys. Sin investigar | Sesión del 2026-12-01 |
| Primer cambio de UI de punta a punta | El rediseño móvil de la landing (PR #9) fue el primer cambio de interfaz que recorrió PR → CI → merge → Amplify sin pasos manuales | `3e385d8f` |
