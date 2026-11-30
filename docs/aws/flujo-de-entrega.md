# Flujo de entrega: de un PR a staging

Cómo pasa el código de una rama a la API de staging, qué bloquea un merge, cómo se revierte un deploy y qué reglas
siguen las migraciones. Fuentes: diseño §6–§8 y §7b, y los workflows en [`.github/workflows/`](../../.github/workflows/).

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
    pr -. "si tiene label e2e" .-> e2e[e2e.yml<br/>informativo]
    pr -. "si toca infra/**" .-> infra[infra.yml<br/>fmt · validate · tflint]
    ci -- "verde → merge" --> main[(main)]
    main --> ci2[ci.yml en main]
    main --> e2e2[e2e.yml en main<br/>en paralelo, no bloquea]
    ci2 -- "workflow_run: success" --> cd[deploy-staging.yml]
    cd --> stg[API staging]
```

## 1. Pull request → `ci.yml`

Corre en cada PR y en cada push a `main`, **sin acceso a AWS**. En un PR, un push nuevo cancela la corrida anterior.

| Job | Qué hace | Notas |
|---|---|---|
| `backend` | `make gate-fmt`, `gate-vet`, `gate-build`, `make test` (unit), `gate-sqlc` (diff limpio), `gate-arch` (archguard) | Go según `backend/go.mod` |
| `backend-integration` | `make test-integration-ci` contra un **Postgres desechable** (service container `postgres:16.16`) | Nunca lee `backend/.env`; usa `DRAFT_TEST_DATABASE_URL` |
| `frontend` | `pnpm install --frozen-lockfile`, `lint`, `typecheck`, `build` | El build recibe valores de ejemplo (perfil local-preview + placeholders de Cognito/NextAuth); ese build nunca se despliega |
| `frontend-unit` | `pnpm test --shard=i/5` en una matriz de 5 jobs | ~12.6k tests en ~730 archivos; de ~25–28 min en serie a 3–6.5 min por shard (L13) |
| `docker-image` | Construye la imagen arm64 del backend sin subirla | Detecta un `Dockerfile` roto antes del merge |

Según el comentario de `ci.yml`, los checks requeridos para mergear son `backend`, `backend-integration`, `frontend`,
`frontend-unit` (todos los shards) y `docker-image`. La protección de rama se configura en GitHub, no en el repo.

**Postgres fijo en 16.16**: no se usa el tag flotante `16` para que CI cambie de versión solo a propósito. Mantenerlo
alineado con la versión menor de RDS de staging (motor `16` con actualizaciones menores automáticas). Ver
[incidente del plan de geo](incidentes-y-lecciones.md#10-test-de-plan-geo-inestable).

### Workflows que no bloquean el deploy

| Workflow | Cuándo corre | Qué hace |
|---|---|---|
| `e2e.yml` | Push a `main`; PR con label `e2e`; manual | Playwright con el mock de Cognito (~20+ min, timeout 45). **Informativo** hasta corregir las fallas conocidas de `vacantes.spec`. Sube el reporte si falla. Está fuera de `ci.yml` a propósito (T14). |
| `infra.yml` | PR o push a `main` que toque `infra/**` | `terraform fmt -check`, `init -backend=false` + `validate` de `bootstrap` y `envs/staging`, `tflint`. Sin credenciales de AWS. |

## 2. Merge → `deploy-staging.yml`

Se dispara con `workflow_run` cuando **todo** `ci` termina en `main`. Solo continúa si la corrida de CI fue exitosa,
vino de un `push` a `main` y del propio repositorio (no de un fork con una rama llamada `main`). También se puede
lanzar a mano (`workflow_dispatch`). Los deploys nunca corren en paralelo (`concurrency: deploy-staging`, sin cancelar).

El job entra al environment `staging` de GitHub, de donde salen las variables (`AWS_DEPLOY_ROLE_ARN`, `ECR_REPOSITORY`,
`ECS_CLUSTER`, `ECS_SERVICE`, `ECS_TASK_FAMILY`, `ECS_CONTAINER_NAME`, `ECS_SUBNETS`, `ECS_SECURITY_GROUPS`,
`ECS_ASSIGN_PUBLIC_IP`, `API_BASE_URL`, `AWS_REGION`).

| # | Paso | Qué pasa | Si falla |
|---|---|---|---|
| 1 | Resolver commit y tag | Toma el SHA de la corrida de CI (o el de la rama); si se pasó `image_tag`, usa ese y **no construye**. Valida que el tag sea un SHA hexadecimal de 7–40 caracteres. | Termina sin tocar AWS |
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

## 5. Frontend

**Pendiente.** Con Amplify conectado, el push a `main` dispararía su propio build (diseño §7 paso 7). El rol de deploy
ya tiene permiso para `amplify:StartJob` sobre una sola app, por si se decide dispararlo desde el workflow después del
deploy de la API (orden API primero).
