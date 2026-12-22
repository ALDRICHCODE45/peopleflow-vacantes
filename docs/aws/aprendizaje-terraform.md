# Aprendizaje de Terraform con PeopleFlow

Notas de lo que aprendimos al levantar staging, con ejemplos reales de [`infra/`](../../infra/). Complementa la guía
visual [`docs/architecture/terraform-bootstrap-explicado.html`](../architecture/terraform-bootstrap-explicado.html)
(state, bootstrap y OIDC con dibujos). Nota: esa guía se escribió antes de migrar el state del bootstrap; hoy ese
state **ya vive en S3** (ver [más abajo](#4-bootstrap-el-huevo-y-la-gallina)).

## 1. El modelo declarativo

En Terraform no se escriben pasos ("crea esto, luego aquello"); se describe **cómo debe quedar** la infraestructura.
Terraform compara esa descripción con lo que recuerda (el *state*) y con lo que hay en AWS, y calcula la diferencia.

```hcl
# infra/envs/staging/main.tf — "quiero un registro A api.<dominio> que apunte al ALB"
resource "aws_route53_record" "api" {
  zone_id = module.dns.zone_id
  name    = local.api_domain
  type    = "A"
  alias {
    name                   = module.alb.dns_name
    zone_id                = module.alb.zone_id
    evaluate_target_health = true
  }
}
```

El orden de creación sale de las **referencias**: como el registro usa `module.alb.dns_name`, Terraform crea primero
el ALB. Solo cuando no hay referencia directa se usa `depends_on` (el servicio ECS depende del ALB porque el target
group debe estar unido al listener antes).

## 2. Piezas del lenguaje

| Pieza | Qué es | Ejemplo en el repo |
|---|---|---|
| **Provider** | Plugin que habla con una API (AWS). Se fija versión y se configura región, cuenta permitida y tags por defecto. | `envs/staging/versions.tf`: `hashicorp/aws ~> 6.0`, `allowed_account_ids`, `default_tags` |
| **Resource** | Algo que Terraform crea y administra. | `aws_db_instance.this` en `modules/rds` |
| **Data source** | Algo que Terraform **solo lee**, no administra. | `data "aws_route53_zone" "parent"` lee la zona raíz que es del bootstrap; `data "aws_caller_identity"` lee el id de la cuenta |
| **Variable** | Entrada del root o módulo; los valores por ambiente van en `.tfvars`. | `egress_mode`, `api_desired_count`, `domain_name` |
| **Local** | Valor calculado para no repetir. | `local.name = "peopleflow-${var.environment}"` |
| **Output** | Valor que el root expone después del apply. | `migrate_command`, `secret_arns`, `github_environment_variables` |
| **Module** | Carpeta reutilizable de recursos con sus variables y outputs. | `modules/network`, `modules/ecs-service`, … |
| **Lockfile** | `.terraform.lock.hcl` fija la versión exacta y hashes de los providers. Va en Git. | `infra/envs/staging/.terraform.lock.hcl` |

`allowed_account_ids` es un seguro barato: el provider se niega a correr si las credenciales son de otra cuenta.

## 3. El state

El state es la **memoria** de Terraform: relaciona `aws_route53_zone.root` del código con el id real de la zona en AWS.
Sin él, el siguiente apply intentaría crear todo otra vez.

| Dónde | Problema |
|---|---|
| Sin state | Terraform no sabe qué es suyo |
| En la laptop | Si se pierde el disco se pierde la memoria; CI no lo puede leer; dos personas pueden aplicar a la vez |
| **En S3 (lo que usamos)** | Versionado (se puede volver atrás), cifrado, privado, y con **candado** |

El candado: con Terraform ≥ 1.10 el backend S3 crea un archivo `<key>.tflock` junto al state (`use_lockfile = true`).
Si alguien está aplicando, el otro recibe un error de lock en vez de pisarlo. Ya no hace falta la tabla de DynamoDB que
se usaba antes.

```hcl
# infra/envs/staging/backend.tf — bucket, key y región vienen de backend.hcl (git-ignored)
terraform {
  backend "s3" {
    use_lockfile = true
    encrypt      = true
  }
}
```

**Cuidado**: el state puede contener secretos. El de staging contiene el secreto del cliente web de Cognito. Por eso
nunca va a Git, el bucket es privado y los demás secretos se cargan fuera de Terraform.

## 4. Bootstrap: el huevo y la gallina

Queremos el state en un bucket S3, pero el bucket también es infraestructura que queremos crear con Terraform. ¿Dónde
guarda Terraform el state del bucket si el bucket aún no existe?

Solución en dos tiempos (commit `0d9a4111`):

1. `infra/bootstrap` se aplicó la primera vez con **state local** y creó el bucket (además del OIDC, el rol de deploy
   y la zona raíz).
2. Después se agregó `backend.tf` y se **migró** el state al bucket que el mismo bootstrap creó:

   ```sh
   cd infra/bootstrap
   cp backend.hcl.example backend.hcl        # nombre del bucket
   terraform init -migrate-state -backend-config=backend.hcl
   ```

   `-migrate-state` copia el state local al backend nuevo. La key `bootstrap/terraform.tfstate` queda fuera de
   `envs/*` para que un futuro rol de solo lectura de CI no pueda leerla.

Recursos de larga vida (bucket de state, zona raíz) llevan `lifecycle { prevent_destroy = true }`: Terraform se niega a
borrarlos aunque alguien lo pida por error.

## 5. El ciclo: init, plan, apply

```sh
terraform init -backend-config=backend.hcl              # descarga providers, conecta el backend
terraform plan -var-file=staging.tfvars -out=staging.tfplan
terraform apply staging.tfplan                          # aplica exactamente lo que se revisó
```

| Opción | Para qué |
|---|---|
| `-backend-config=backend.hcl` | Valores del backend que no van en Git (nombre del bucket con el id de cuenta) |
| `-var-file=staging.tfvars` | Valores del ambiente. `terraform.tfvars` se carga solo (por eso el bootstrap no lo pasa); `staging.tfvars` hay que pasarlo explícito |
| `-out=archivo.tfplan` | Guarda el plan. `apply archivo.tfplan` no vuelve a calcular ni pregunta: aplica lo revisado, nada más |
| `-chdir=<dir>` | Correr en otro root sin `cd` (`terraform -chdir=infra/bootstrap output`) |
| `output -raw` / `-json` | Leer outputs para usarlos en scripts (`$(terraform output -raw ecs_cluster_name)`) |

Variables sensibles que no deben quedar en archivos se pasan por entorno: `TF_VAR_amplify_github_access_token`.

## 6. Leer un plan

| Símbolo | Significa | Riesgo |
|---|---|---|
| `+` | crear | bajo |
| `~` | modificar en sitio | revisar qué atributo |
| `-` | destruir | **alto** |
| `-/+` | destruir y volver a crear (reemplazo) | **alto** si es un recurso con datos |
| `+/-` | crear el nuevo antes de destruir el viejo (`create_before_destroy`) | medio |
| `# forces replacement` | el atributo marcado no se puede cambiar en sitio; causa el `-/+` | leer siempre |
| `(known after apply)` | el valor lo decide AWS al crear (ids, ARNs) | normal en `+`; sospechoso si aparece en un recurso que no debería cambiar |

Hábitos:

- Leer el resumen `Plan: X to add, Y to change, Z to destroy` **antes** de los detalles. Un `destroy` inesperado detiene todo.
- Un `-/+` sobre `aws_db_instance` o un bucket significa pérdida de datos. Parar y preguntar.
- Después de un apply, el siguiente `plan` debe decir `No changes.` Si no, hay un diff perpetuo o drift (abajo).

## 7. Módulos

Cada root (`bootstrap`, `envs/staging`, en el futuro `envs/production`) llama a los mismos módulos con otros valores.
Así se cumple S1: staging y producción comparten código y solo cambian los `.tfvars`.

```hcl
module "db" {
  source         = "../../modules/rds"
  identifier     = local.name
  instance_class = var.db_instance_class   # staging: db.t4g.micro; producción: más grande
  multi_az       = var.db_multi_az         # staging: false
  # …
}
```

Un módulo expone solo lo que otros necesitan (`outputs.tf`): `module.api.task_security_group_id` se usa para abrir el
puerto 5432 en el SG de RDS.

## Diffs perpetuos y drift

**Diff perpetuo**: el plan siempre muestra un cambio aunque nadie toque nada, porque el código y lo que AWS guarda nunca
coinciden. Dos casos reales (commit `a114aeeb`):

| Caso | Causa | Arreglo |
|---|---|---|
| `rds.force_ssl` en el parameter group | AWS guarda el parámetro con `apply_method = "pending-reboot"`; el código no lo decía, así que Terraform quería "cambiarlo" en cada plan | Declarar `apply_method = "pending-reboot"` |
| ARN de la familia de la task definition (usado por las purgas) | `arn_without_revision` es *known after apply* cada vez que la task definition se reemplaza, y arrastraba un `~` en los tres schedules | Construir el ARN con valores conocidos al planear: partición, región, cuenta y nombre de familia |

**Drift**: alguien cambió algo fuera de Terraform. Caso real: para arrancar la API se usó
`aws ecs update-service --desired-count 2` (commit `e15c9829`). Si `staging.tfvars` siguiera en `0`, el siguiente
apply la apagaría. Regla: después de un cambio manual, **llevar el valor al código** y confirmar que `plan` no muestra
cambios.

## 8. `ignore_changes`: infraestructura vs releases

¿Quién decide qué versión de la imagen corre? Si fueran Terraform **y** el CD, cada uno desharía al otro: el CD registra
la revisión 42 y el siguiente `terraform apply` regresaría el servicio a la suya.

```hcl
# modules/ecs-service/main.tf
resource "aws_ecs_service" "this" {
  task_definition = aws_ecs_task_definition.this.arn
  desired_count   = var.desired_count
  # …
  lifecycle {
    ignore_changes = [task_definition]   # el CD decide la revisión; Terraform, todo lo demás
  }
}
```

Consecuencias:

- Terraform sigue siendo dueño de `desired_count`, red, health checks, etc.
- El CD copia **la última revisión** de la familia y solo cambia la imagen; así hereda cualquier cambio de Terraform
  (variables, CPU, secretos).
- Al cambiar opciones de la task definition en Terraform, poner antes `api_image_tag` en el SHA desplegado: Terraform
  registra su propia revisión con esa imagen.
- La primera vez, el servicio apuntaba a la revisión `:bootstrap` (imagen inexistente) y hubo que apuntarlo a mano a la
  última revisión (`infra/README.md` §6).

## 9. Confianza OIDC

El rol `gha-deploy-staging` no tiene llaves. Su *trust policy* dice: "acepto tokens firmados por GitHub si la audiencia
es `sts.amazonaws.com` **y** el subject es exactamente `repo:<owner>/<repo>:environment:staging`".

```hcl
# infra/bootstrap/github_oidc.tf (resumido)
condition {
  test     = "StringEquals"
  variable = "token.actions.githubusercontent.com:sub"
  values   = ["repo:${var.github_repository}:environment:staging"]
}
```

Lo que aprendimos:

- El subject por *environment* significa que **cualquier** job que entre al environment `staging` puede asumir el rol.
  Lo que lo limita a `main` es la regla del environment en GitHub (*Deployment branches: main*). Las dos piezas son
  necesarias.
- Los permisos del rol se escriben contra los **nombres** de los recursos (`peopleflow-staging-*`), por eso la
  convención de nombres se documenta en `envs/staging/main.tf` y no se puede cambiar a la ligera.
- Algunas acciones (`ecs:RegisterTaskDefinition`) no aceptan restricción por recurso; se compensa limitando `iam:PassRole`
  a los dos roles de la API y `ecs:RunTask` a su familia.

## 10. Validar sin AWS

Lo que corre en `infra.yml` y lo que los agentes corren sin credenciales:

```sh
terraform fmt -check -recursive
terraform init -backend=false && terraform validate
tflint --recursive --config "$PWD/.tflint.hcl"
```

`validate` revisa sintaxis y tipos; **no** sabe si AWS aceptará los valores. Eso solo lo dice `plan`, que requiere
credenciales y lo corre el dueño de la cuenta.

## 11. Lo que nos enseñaron Amplify, SES y el catálogo geo

Casos reales del 2026-12-01 (detalle en [incidentes 12–17](incidentes-y-lecciones.md#12-registros-dns-duplicados-de-amplify)):

| Concepto | Qué pasó | Regla |
|---|---|---|
| `terraform apply -replace=<dirección>` | La app de Amplify quedó conectada por llave SSH y no había forma de migrarla por API | Recrea **un** recurso (y lo que dependa de él) sin tocar el resto: `-replace='module.amplify[0].aws_amplify_app.this'`. Revisar el plan: el id cambia |
| `null` vs `""` | El token de GitHub vacío (`""`) hacía fallar la validación del provider aunque el atributo estuviera en `ignore_changes` | Para "no enviar nada" se usa `null`: `var.x != "" ? var.x : null` |
| `ignore_changes` para cambios externos | AWS guardó la URL del repositorio en minúsculas tras una reconexión fuera de Terraform | Ignorar el atributo que otro actor cambia a propósito, y documentar por qué en un comentario |
| Recursos que el servicio crea solo | Amplify crea sus registros en Route 53 si la zona es de la misma cuenta; declararlos otra vez choca | Antes de modelar algo, revisar qué crea el servicio por su cuenta (`manage_dns_records = false`) |
| Outputs nuevos | `geo_import_command` no existía en el state hasta correr `apply` | Un output nuevo necesita un `apply` (aunque no cambie recursos) para que `terraform output` lo vea |
| Módulos nuevos | `modules/ses` apareció tras un `git pull` | `terraform init` otra vez antes de `plan` |
| Directorio de trabajo | Fuera del root, `terraform output` devuelve vacío | Correr siempre dentro de `infra/envs/staging` o `infra/bootstrap` |
| Feature flags de infraestructura | SES se crea en dos etapas con `enable_ses_sending` | Una variable booleana permite aplicar la parte segura hoy y activar la riesgosa después, con el mismo código |
