# Flujo de entrega: de un PR a staging

Cómo pasa el código de una rama a staging (API y frontend), qué bloquea un merge, cómo se revierte un deploy y qué
reglas siguen las migraciones. Fuentes: diseño §6–§8 y §7b, y los workflows en [`.github/workflows/`](../../.github/workflows/).

## Antes de empezar: push, pull request y merge

Tres acciones de Git/GitHub que suelen confundirse y que en este proyecto disparan cosas distintas:

| Acción | Qué es | Qué dispara aquí |
|---|---|---|
| **Push** | Subir commits de tu rama local a GitHub (`git push origin mi-rama`). No cambia `main`. | Si la rama ya tiene un PR abierto: `ci.yml` vuelve a correr sobre el PR (y cancela la corrida anterior del mismo PR). Sin PR: nada. |
| **Pull request (PR)** | Pedir que los cambios de tu rama entren a `main`. Es una propuesta: se revisa y se ve el resultado de CI. | Al abrirlo, `ci.yml` corre sobre el resultado de *combinar* tu rama con `main`, y prueba solo las áreas que cambiaste. `infra.yml` si toca `infra/**`. |
| **Merge** | Aceptar el PR: GitHub crea un commit en `main` ("Merge pull request #N"). Eso es un **push a `main`**. | Si toca `backend/**`, `deploy-staging.yml` despliega la API. Si toca `marketing/**`, se despliega el marketing. Amplify construye el frontend por su cuenta. |

**CI no se repite en `main`** (decisión del 2026-12-23, para la etapa de staging con pocos usuarios): casi siempre
repetía lo ya probado en el PR. El riesgo aceptado es que dos PRs que pasan por separado fallen juntos, y que se note
recién en staging o en el PR siguiente. Para probar `main` completo, lanzar `ci` a mano:

```sh
gh workflow run ci.yml --ref main
```

**Antes de tener clientes reales, revisar esta decisión**: volver a correr `ci` en cada push a `main` y hacer que
`deploy-staging` espere a que termine en verde.

## Estrategia de ramas y promoción (decidida en L8)

- **Trunk-based**: `main` es la única rama de larga vida y siempre debe poder desplegarse. El trabajo llega por ramas
  cortas y pull requests.
- **El pipeline decide el ambiente, no la rama**: cada merge a `main` se despliega solo a **staging**. No hay rama
  `staging` ni `develop`.
- **Build once, deploy many**: producción no vuelve a construir. Promoverá **la misma imagen** (mismo SHA / tag de ECR)
  que ya corre en staging, con un workflow `deploy-production` disparado por tag `vX.Y.Z` o a mano, protegido por el
  environment `production` con aprobadores. **Pendiente** de construir.
- **Por qué no una rama por ambiente**: el merge a la rama de producción crea un commit y un build nuevos, así que
  producción correría algo que nunca se probó en staging; además los hotfixes hay que regresarlos y las ramas divergen.
- **Matiz del frontend**: Amplify despliega ramas, no imágenes. Producción seguirá una rama `production` que solo se
  adelanta (fast-forward) a un commit ya verificado en staging. **Pendiente** de diseñar con producción.

## Vista general

```mermaid
flowchart LR
    pr[Pull request] --> ci[ci.yml<br/>checks requeridos]
    pr -. "si toca infra/**" .-> infra[infra.yml<br/>fmt · validate · tflint]
    ci -- "verde → merge" --> main[(main)]
    main -- "push que toca backend/**" --> cd[deploy-staging.yml]
    cd --> stg[API staging]
    main -- "Amplify GitHub App<br/>(no espera a CI)" --> amp[Build de Amplify]
    amp --> web[Frontend staging]
    main -- "push que toca marketing/**" --> mkt[deploy-marketing.yml]
    mkt --> mktsite[Marketing staging]
```

Hay **tres caminos independientes** desde `main`, y ninguno repite las pruebas: la API se despliega con `deploy-staging`
cuando el push toca `backend/`; el frontend lo construye Amplify en cada push a `main` (ver [§5](#5-frontend-amplify));
y el marketing se despliega con `deploy-marketing.yml` cuando el push toca `marketing/` (ver
[§6](#6-marketing-deploy-marketingyml)).

## 1. Pull request → `ci.yml`

Corre en cada PR, **sin acceso a AWS**. Un push nuevo cancela la corrida anterior. El job `changes` mira qué archivos
cambió el PR y solo se prueban esas áreas; lanzado a mano, prueba todo.

| Cambia | Se prueba |
|---|---|
| `backend/**` | Backend |
| `frontend/**`, `docs/psychometrics/**`, `design/screens/**` | Frontend |
| `docs/contracts/**` | Backend y frontend |
| `marketing/**` | Marketing; también frontend si toca `src/styles/` o `src/assets/fonts/` |
| El resto de `docs/`, `design/` y `.github/`, `odd/`, `infra/`, `README.md`, `AGENTS.md` | Nada (`infra.yml` revisa Terraform) |
| `ci.yml`, `.github/scripts/**` o cualquier ruta desconocida | Todo |

La lista está en [`changed-areas.sh`](../../.github/scripts/changed-areas.sh). **Si un test nuevo lee archivos de otra
área, agregar esa ruta ahí**; si no, un cambio en ese archivo no correría el test.

| Job | Qué hace | Notas |
|---|---|---|
| `backend` | `make gate-fmt`, `gate-vet`, `gate-build`, `make test` (unit), `gate-sqlc` (diff limpio), `gate-arch` (archguard) | Go según `backend/go.mod` |
| `backend-integration` | `make test-integration-ci` contra un **Postgres desechable** (service container `postgres:16.16`) | Nunca lee `backend/.env`; usa `DRAFT_TEST_DATABASE_URL` |
| `frontend` | `pnpm install --frozen-lockfile`, `lint`, `typecheck`, `build` | El build recibe valores de ejemplo (perfil local-preview + placeholders de Cognito/NextAuth); ese build nunca se despliega |
| `frontend-unit` | `pnpm test --shard=i/5` en una matriz de 5 jobs | ~12.6k tests en ~730 archivos; de ~25–28 min en serie a 3–6.5 min por shard (L13) |
| `docker-image` | Construye la imagen arm64 del backend sin subirla | Detecta un `Dockerfile` roto antes del merge |

Desde el 2026-12-21, el ruleset «main: CI en verde» de GitHub (**Settings → Rules → Rulesets**) exige estos checks para
entrar a `main`: `backend`, `backend-integration`, `frontend`, `frontend-unit` (los 5 shards), `marketing` y
`docker-image`. También impide borrar la rama y hacerle force push, y aplica a los administradores. No exige que el PR
esté al día con `main` ni la aprobación de otra persona, y e2e queda fuera por ser informativo.

La regla identifica cada check por el `name` del job: si renombras un job o cambias el número de shards, actualiza el
ruleset, o los PR se quedan esperando un check que ya no existe. Un job omitido cuenta como aprobado, pero una matriz
omitida entera no informa sus shards: por eso `frontend-unit` siempre arranca y omite sus pasos.

**Postgres fijo en 16.16**: no se usa el tag flotante `16` para que CI cambie de versión solo a propósito. Mantenerlo
alineado con la versión menor de RDS de staging (motor `16` con actualizaciones menores automáticas). Ver
[incidente del plan de geo](incidentes-y-lecciones.md#10-test-de-plan-geo-inestable).

### Workflows que no bloquean el deploy

| Workflow | Cuándo corre | Qué hace |
|---|---|---|
| `e2e.yml` | Manual, sobre cualquier rama: `gh workflow run e2e.yml --ref <rama>` | Playwright con el mock de Cognito, dividido en 5 partes en paralelo (timeout de 45 min cada una). **Informativo**: correrlo antes de una entrega importante. Sube el reporte de cada parte que falla o se corta. |
| `infra.yml` | PR o push a `main` que toque `infra/**` | `terraform fmt -check`, `init -backend=false` + `validate` de `bootstrap` y `envs/staging`, `tflint`. Sin credenciales de AWS. |

### Tests inestables (flaky) en CI

Los runners de GitHub son más lentos que una laptop, y eso destapó carreras en tests del frontend que en local siempre
pasaban: el test afirmaba algo que depende de un efecto (`useEffect`, una promesa resuelta, el pintado de un canvas)
justo después de que apareció el primer elemento. Se corrigieron en los PR #3 y #4 (primeros casos), #7 (barrido de 13
aserciones) y #10 (vista previa de PDF). Regla del proyecto:

> Después de `findBy*` o `render`, todo lo que dependa de trabajo disparado por efectos se afirma con
> `await waitFor(...)`, nunca de inmediato.

Detalle en [incidentes](incidentes-y-lecciones.md#15-carreras-en-tests-del-frontend-en-runners-lentos).

## 2. Merge → `deploy-staging.yml`

Se dispara con cada push a `main` que toca `backend/**` o el propio workflow. También se puede lanzar a mano
(`workflow_dispatch`). Los deploys nunca corren en paralelo (`concurrency: deploy-staging`, sin cancelar el que está en
curso). No espera a CI: las pruebas corrieron en el PR.

El job entra al environment `staging` de GitHub, de donde salen las variables (`AWS_DEPLOY_ROLE_ARN`, `ECR_REPOSITORY`,
`ECS_CLUSTER`, `ECS_SERVICE`, `ECS_TASK_FAMILY`, `ECS_CONTAINER_NAME`, `ECS_SUBNETS`, `ECS_SECURITY_GROUPS`,
`ECS_ASSIGN_PUBLIC_IP`, `API_BASE_URL`, `AWS_REGION`).

| # | Paso | Qué pasa | Si falla |
|---|---|---|---|
| 1 | Resolver commit y tag | Toma el SHA del push (o el de la rama); si se pasó `image_tag`, usa ese y **no construye**. Valida que el tag sea un SHA hexadecimal de 7–40 caracteres. | Termina sin tocar AWS |
| 2 | Checkout | Del SHA resuelto | — |
| 3 | Credenciales | `configure-aws-credentials` asume `gha-deploy-staging` por OIDC | Revisar trust del rol / environment |
| 4 | Login a ECR | `amazon-ecr-login` | — |
| 5 | Build y push | `buildx` arm64, push a `ECR:<sha>`, caché de GitHub Actions | Nada cambió en ECS |
| 6 | Registrar task definition | Comprueba que la imagen exista en ECR, copia la última revisión de la familia, cambia solo la imagen y registra una revisión nueva | Nada cambió en el servicio |
| 7 | Migraciones | `run-task` one-off con la revisión nueva y comando `/app/migrate up`; espera a que pare y exige exit code `0` | **El deploy se detiene**; el servicio sigue con la versión anterior |
| 8 | Deploy del servicio | `update-service` con la revisión nueva; espera `services-stable`; verifica que la revisión PRIMARY sea la nueva | Si el circuit breaker revirtió, el paso falla aunque el servicio esté estable |
| 9 | Smoke test | `GET $API_BASE_URL/readyz` hasta 10 intentos, cada 6 s | Falla el workflow; revisar logs |

Orden deliberado: **migrar antes de cambiar el código**. Por eso cada migración debe ser compatible con la versión
que todavía está corriendo (ver abajo).

### Si el deploy falla

La API sigue en la versión anterior aunque el merge ya esté hecho.

- **Falla pasajera** (red, runner): *Actions → deploy-staging → la corrida → Re-run failed jobs*.
- **Error del código o de una migración**: corregirlo en un PR nuevo; su merge vuelve a desplegar.
- **La versión nueva quedó en línea y anda mal**: [rollback](#3-rollback).

Para saber si un cambio de backend llegó a staging: *Actions → deploy-staging* debe tener una corrida exitosa con ese
SHA. Los merges que no tocan `backend/` no generan corrida.

## 3. Rollback

El rollback es **volver a desplegar una imagen anterior**; el esquema de la BD no retrocede.

1. Elegir el SHA bueno (de la lista de commits de `main` o de las imágenes en ECR; ECR conserva las últimas 30).
2. Lanzar `deploy-staging` a mano en `main` con `image_tag=<sha>` (comandos en
   [runbooks → rollback](runbooks.md#rollback)).
3. El workflow se salta el build, registra una revisión con esa imagen, corre `migrate up` de **esa** imagen (no tiene
   migraciones nuevas que aplicar) y actualiza el servicio.

Además, ECS revierte solo si las tareas nuevas no pasan el health check (circuit breaker con `rollback = true`).

> Aún no se ha hecho un rollback real en staging. La primera vez, confirmar en el log del paso de migraciones que
> `migrate up` del binario anterior termina con exit `0` frente a un esquema más nuevo.

## 4. Política de migraciones (expand/contract)

| Regla | Por qué |
|---|---|
| Toda migración debe funcionar con la **versión de la API que ya corre** | El paso 7 corre antes del 8, y un rollback usa el esquema nuevo con el código viejo |
| Cambios destructivos en **dos releases**: (1) *expand* — agregar columna/tabla nullable, el código escribe en ambas o deja de leer la vieja; (2) *contract* — borrar, en un release posterior, cuando ninguna versión en ejecución la use | Evita romper la versión anterior durante el deploy o el rollback |
| `goose down` **no** se usa en ambientes desplegados; los errores se corrigen con una migración nueva hacia adelante | El esquema solo avanza |
| Las migraciones semilla ya existentes (p. ej. `00008_jobs_seed.sql`) se quedan; los datos de prueba de staging vienen de un seeder manual, nunca de migraciones nuevas | Staging no debe depender de datos metidos por migración |
| Antes de una migración riesgosa, **snapshot manual de RDS** | [Runbook](runbooks.md#snapshot-de-rds-antes-de-una-migración-riesgosa) |

**Pendiente** (diseño §8): el checklist corto en `backend/db/migrations/README.md` y en una plantilla de PR todavía no
existe en el repositorio.

## 5. Frontend (Amplify)

El frontend no pasa por `deploy-staging`. La app de Amplify `d1bx36059ypj0t` está conectada a GitHub con la Amplify
GitHub App y tiene **build automático en la rama `main`**: cada push a `main` (es decir, cada merge) dispara un job de
Amplify que instala dependencias con `pnpm` fijado por corepack, escribe las variables en `.env.production`, corre
`pnpm build` y publica en `https://app.staging.peopleflow.tech`.

| Diferencia con la API | Consecuencia |
|---|---|
| Amplify construye en **cada** push a `main` | También cuando el merge no toca el frontend. **Regla: solo mergear PRs con CI en verde.** |
| Amplify **no** usa imágenes | No hay "build once, deploy many" para el frontend; producción seguirá una rama propia (§estrategia de ramas). |
| Las variables se leen **al construir** | Cambiar una variable de Amplify exige un build nuevo (`start-job`). |
| Orden con la API | No está garantizado: el frontend puede publicarse antes que la API nueva. Si un cambio de UI depende de un endpoint nuevo, mergear primero el cambio de API (compatible) y después el de UI. |

El rol de deploy puede `amplify:StartJob` solo sobre esa app y rama, por si más adelante se decide disparar el build
desde el workflow después del deploy de la API (orden API primero). Hoy no se usa.

Cómo seguir un build: [runbooks → builds de Amplify](runbooks.md#seguir-un-build-de-amplify).

**Primer cambio de UI por el flujo completo**: el rediseño móvil de la landing (PR #9, merge `3e385d8f`) pasó por PR
→ CI → merge → build de Amplify sin intervención manual.

## 6. Marketing (`deploy-marketing.yml`)

El sitio de marketing (Astro, `marketing/`) se despliega a S3 + CloudFront con [`deploy-marketing.yml`](../../.github/workflows/deploy-marketing.yml).

| Trigger | Qué hace |
|---|---|
| Push a `main` que toca `marketing/**` o el propio workflow | Build, `s3 sync` (assets inmutables primero, páginas con `--delete` después), invalidación `/*` |
| `workflow_dispatch` (manual, solo `main`) | Igual que arriba |
| Schedule cada 15 min | Rebuild (las vacantes abiertas se obtienen de la API en build time); sync sin invalidación (las páginas llevan `s-maxage=300`, CloudFront las renueva en ≤5 min). Si el fetch de vacantes falla, se salta el sync y la versión anterior se mantiene. |

`deploy-marketing.yml` **no espera a CI**: es independiente de `ci.yml`. Las variables de entorno de Astro vienen del
environment `staging` de GitHub (`MARKETING_SITE_BUCKET`, `MARKETING_SITE_DISTRIBUTION_ID`, etc.).

CI sí tiene un job `marketing` (test, check, build de verificación), pero su resultado no frena este deploy.

## 7. Orden de merge cuando hay dependencia frontend → API

Cuando un cambio de UI depende de un endpoint nuevo de la API, mergear primero el PR de la API (o el
PR full-stack), esperar a que `deploy-staging` termine y luego mergear el PR del frontend. Esto porque
Amplify construye en cada push sin esperar a CI ni al deploy de la API.

Ejemplo observado con el flujo anterior, que repetía CI en `main` (2026-12-21, PR #52): merge a las 23:34 UTC, `deploy-staging` inició a las 23:44
(tras ~10 min de CI en `main`) y terminó a las 23:48: ~15 min del merge a la API en línea.
Amplify construye en paralelo, así que el frontend puede estar listo antes que la API.
