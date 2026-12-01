# Seguir el proyecto en otra máquina (laptop)

Guía para continuar en otra computadora exactamente donde quedó el trabajo del 2026-10-28:
backend en `feat/vacancy-checklist-backend` y frontend en `feat/vacancy-checklist` (incluye
`chore/backlog-small-fixes`), con la misma base de datos y los mismos archivos subidos.

El dump de la base (migración 48) y el tar de CVs/imágenes **sí viajan con el clone**: están
commiteados en `.transfer/` de la rama `feat/vacancy-checklist-backend` (decisión del usuario:
repo privado, datos solo de prueba). El resto de `.transfer/` sigue ignorado por git.

Lo que **no** viaja con `git clone` y hay que llevar a mano (USB o nube privada; **nunca** al
repo ni dentro de `.transfer/`, porque tiene credenciales):

| Qué | Dónde está hoy |
| --- | --- |
| `backend/.env` | `peopleflow-vacantes/backend/.env` |
| `frontend/.env` y `frontend/.env.local` | `peopleflow-vacantes-frontend/frontend/` |
| Sesión de Playwright (opcional) | `peopleflow-vacantes-frontend/frontend/.playwright-auth/` |

## A. En esta máquina, antes de salir

```bash
cd ~/Desktop/workspace/peopleflow-vacantes

# 1. Subir las tres ramas (main ya está en GitHub).
git push -u origin chore/backlog-small-fixes feat/vacancy-checklist feat/vacancy-checklist-backend

# 2. Juntar los .env en una carpeta FUERA del repo y llevarla por USB o nube privada.
mkdir -p ~/peopleflow-env && chmod 700 ~/peopleflow-env
cp backend/.env ~/peopleflow-env/backend.env
cp ../peopleflow-vacantes-frontend/frontend/.env ~/peopleflow-env/frontend.env
cp ../peopleflow-vacantes-frontend/frontend/.env.local ~/peopleflow-env/frontend.env.local
cp -r ../peopleflow-vacantes-frontend/frontend/.playwright-auth ~/peopleflow-env/playwright-auth   # opcional
ls -la ~/peopleflow-env
```

Integridad esperada en la laptop (`sha256sum .transfer/*`):

- `peopleflow_vacancies-2026-10-28.dump` → `c6cde855f193f92d526e83d67e73c587a319391f5bd1da839e14d75ae7596e21`
- `cv_temporal-2026-10-28.tar.gz` → `848df8dd88c4d3e8f6ec040c75faa45ac43031817429df7a98f0daa2e6870905`

## B. En la laptop

Requisitos: git con tu llave SSH de GitHub, Docker, Go 1.26.1, Node 22 (el frontend exige
`>=22 <23`) y Corepack (trae pnpm 10.34.5).

```bash
# 1. Clonar: el worktree principal es el backend.
mkdir -p ~/Desktop/workspace && cd ~/Desktop/workspace
git clone git@github.com:ALDRICHCODE45/peopleflow-vacantes.git peopleflow-vacantes
cd peopleflow-vacantes
git switch feat/vacancy-checklist-backend

# 2. Worktree del frontend, en su rama (una rama no puede estar en dos worktrees).
git worktree add ../peopleflow-vacantes-frontend feat/vacancy-checklist

# 3. El dump y el tar llegaron con el clone: verificar.
sha256sum .transfer/*.dump .transfer/*.tar.gz

# 4. Archivos .env (copiá ~/peopleflow-env desde tu USB o nube privada).
cp ~/peopleflow-env/backend.env backend/.env
cp ~/peopleflow-env/frontend.env ../peopleflow-vacantes-frontend/frontend/.env
cp ~/peopleflow-env/frontend.env.local ../peopleflow-vacantes-frontend/frontend/.env.local
cp -r ~/peopleflow-env/playwright-auth ../peopleflow-vacantes-frontend/frontend/.playwright-auth   # opcional

# 5. Base de datos: Postgres 16 vacío y restaurar el dump.
#    NO corras `make db-migrate` antes: el dump ya trae el esquema y goose en la versión 48.
#    Si el puerto 5432 está ocupado por otro Postgres, detenelo primero.
cd backend
docker compose up -d
docker compose ps        # esperá «healthy»
docker exec -i peopleflow-vacancies pg_restore -U admin -d peopleflow_vacancies \
  --no-owner --no-acl --exit-on-error < ../.transfer/peopleflow_vacancies-2026-10-28.dump
docker exec peopleflow-vacancies psql -U admin -d peopleflow_vacancies -Atc \
  "select max(version_id) from goose_db_version"     # → 48

# 6. CVs e imágenes del sitio (la API corre en modo disco: comparten CV_STORAGE_ROOT).
mkdir -p ~/Documents && tar -C ~/Documents -xzf ../.transfer/cv_temporal-2026-10-28.tar.gz
echo "$HOME/Documents/cv_temporal"   # poné esta ruta absoluta en CV_STORAGE_ROOT de backend/.env

# 7. API Go en :8080 (carga backend/.env).
go run ./cmd/api
#    en otra terminal:
curl -s localhost:8080/healthz && curl -s localhost:8080/readyz

# 8. Frontend en :3000 (otra terminal).
cd ~/Desktop/workspace/peopleflow-vacantes-frontend/frontend
corepack enable
pnpm install
pnpm dev
```

Abrí `http://localhost:3000/empresa/login` y entrá con Cognito como siempre: `NEXTAUTH_URL`
sigue siendo `http://localhost:3000`, así que las URLs de Cognito no cambian.

## C. Comprobar que quedó igual

- `/empresa/vacantes`: aparece «Software Developer» con sus 4 candidatos.
- `/empresa/vacantes/01a13ce2-ddaf-73e7-848c-367979b20ead/configuracion/checklist`: el checklist
  de 16 criterios.
- En el pipeline, la ficha de un candidato descarga su CV (prueba de que `CV_STORAGE_ROOT` quedó bien).
- Revisión pendiente del checklist: paso 91 de `docs/employer-manual-test.md` y el ítem 3 de
  `docs/pending-user-review.md`.

## Notas

- `peopleflow-vacantes-frontend` es un worktree del mismo clone: commits, ramas y stash se
  comparten. Abrí una sesión del agente en cada carpeta (backend y frontend) como acá.
- MinIO (`backend/docker-compose.minio.yml`, `backend/docs/site-media.md`) solo hace falta con
  `SITE_MEDIA_STORAGE=s3`; hoy la API usa modo disco y no lo necesita.
- Cuando apruebes el checklist, las dos ramas se mergean a `main` en el worktree principal
  (backend) y el push lo hacés vos.

## D. Fase AWS: operar staging desde cualquier máquina

Regla de oro: **si algo existe solo en una máquina, no existe.** El código va a GitHub, el state de Terraform a S3
(con bloqueo) y los archivos locales de Terraform a una nota segura de Bitwarden.

### Qué ya vive fuera de la máquina

| Qué | Dónde | En la otra máquina |
|---|---|---|
| Código, workflows, Terraform, docs | GitHub | `git clone` / `git pull` |
| State de Terraform (bootstrap y staging) | Bucket `peopleflow-tfstate-<cuenta>` con lockfile | `terraform init -backend-config=backend.hcl` |
| Valores secretos de la app | AWS (servicio de secretos) | no se tocan |
| Contexto del proyecto | `odd/tasks/aws-phase-design.md`, `docs/aws/`, `infra/README.md` | llegan con el repo |

### Qué hay que llevar a mano (no está en git)

- **Archivos de Terraform ignorados por git** (no contienen claves, pero sin ellos Terraform no arranca):
  `terraform.tfvars` y `backend.hcl` de `infra/bootstrap`, y `staging.tfvars` y `backend.hcl` de `infra/envs/staging`.
  Guardalos como nota segura en Bitwarden y mantenelos iguales en todas las máquinas.
- **Credenciales de AWS**: no copies tu carpeta de configuración de AWS. En cada máquina, `aws configure` con su propia
  clave, más `aws configure set region us-east-1` y `aws configure set cli_pager ""`. Mejora pendiente: IAM Identity
  Center (`aws sso login`), credenciales temporales y sin claves permanentes en disco.
- **GitHub**: `gh auth login` y una clave SSH propia de esa máquina.

### Herramientas

Terraform >= 1.10 (`brew install hashicorp/tap/terraform`), AWS CLI v2, `jq`, `openssl`, Docker con buildx
(`docker-buildx`), `gh`, Go 1.26, Node 22 + pnpm.

### Antes de dejar una máquina

1. `git status` en cada worktree: commit y push de las ramas en curso (aunque sean borradores).
2. Ningún `terraform apply` a medias y ningún `*.tfplan` pendiente (borrá los que queden).
3. Pedile al agente un resumen de la sesión (qué quedó en curso y el próximo paso).

### Al llegar a la otra máquina

```sh
cd peopleflow-vacantes && git pull
cd infra/bootstrap && terraform init -backend-config=backend.hcl && terraform plan    # No changes
cd ../envs/staging && terraform init -backend-config=backend.hcl \
  && terraform plan -var-file=staging.tfvars                                         # No changes
aws sts get-caller-identity                                                            # cuenta correcta
```

Si un plan no dice `No changes`, la máquina tiene código o variables distintas: frená y revisalo antes de aplicar.

### Reglas

- Nunca correr Terraform en dos máquinas a la vez (el lockfile lo impide, pero no dependas de eso).
- Los comandos de Terraform se corren dentro de `infra/bootstrap` o `infra/envs/staging`; fuera de esas carpetas los
  outputs salen vacíos.
