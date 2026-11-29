# Jobs (design §1 Jobs, §9).
#
# - Daily purges: EventBridge Scheduler runs the API task definition family
#   (latest revision = image CD deployed) with a command override. Their logs
#   land in the api log group because they share its task definition.
# - migrate: CD runs it as a one-off task on the new revision (see the
#   migrate_command output for the manual equivalent).
# - db-admin: a one-off psql task the user runs once to create the API
#   database role from the RDS-managed master secret (see infra/README.md).

resource "aws_scheduler_schedule_group" "jobs" {
  name = local.name
}

locals {
  purge_jobs = {
    notifications-purge = {
      description = "Delete expired notifications, processed events and terminal email deliveries"
      cron        = "cron(15 3 * * ? *)"
    }
    audit-purge = {
      description = "Delete audit log entries past retention"
      cron        = "cron(30 3 * * ? *)"
    }
    psychometric-purge = {
      description = "Delete psychometric data past retention"
      cron        = "cron(45 3 * * ? *)"
    }
  }
}

module "purge" {
  source   = "../../modules/ecs-scheduled-task"
  for_each = local.purge_jobs

  name                = "${local.name}-${each.key}"
  description         = each.value.description
  account_id          = local.account_id
  schedule_group_name = aws_scheduler_schedule_group.jobs.name
  schedule_expression = each.value.cron
  schedule_timezone   = var.jobs_schedule_timezone
  cluster_arn         = module.cluster.cluster_arn
  task_definition_arn = module.api.task_definition_arn_without_revision
  container_name      = module.api.container_name
  command             = ["/app/${each.key}", "-execute"]
  subnet_ids          = module.network.app_subnet_ids
  security_group_ids  = [module.api.task_security_group_id]
  assign_public_ip    = module.network.assign_public_ip
  pass_role_arns      = [aws_iam_role.task_execution.arn, aws_iam_role.task_api.arn]
}

# --- db-admin one-off task -----------------------------------------------------
# Creates (or re-passwords) the API role from the db-app secret and makes it the
# database owner, so `migrate up` and the API run as that role. Idempotent.
# Secrets reach psql only through environment variables (\getenv), never via
# the command line or Terraform state.

resource "aws_iam_role" "db_admin_execution" {
  name               = "${local.name}-ecs-db-admin-execution"
  description        = "ECS agent for the db-admin task: master and db-app secrets"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
}

resource "aws_iam_role_policy_attachment" "db_admin_execution_managed" {
  role       = aws_iam_role.db_admin_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "db_admin_execution" {
  statement {
    sid       = "ReadDbSecrets"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [module.db.master_user_secret_arn, aws_secretsmanager_secret.db_app.arn]
  }
}

resource "aws_iam_role_policy" "db_admin_execution" {
  name   = "db-secrets"
  role   = aws_iam_role.db_admin_execution.id
  policy = data.aws_iam_policy_document.db_admin_execution.json
}

locals {
  db_admin_script = <<-SH
    set -eu
    psql -v ON_ERROR_STOP=1 <<'SQL'
    \getenv app_user APP_DB_USER
    \getenv app_pw APP_DB_PASSWORD
    \getenv db_name PGDATABASE
    SELECT format('CREATE ROLE %I LOGIN', :'app_user') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'app_user') \gexec
    SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'app_user', :'app_pw') \gexec
    SELECT format('GRANT %I TO CURRENT_USER', :'app_user') \gexec
    SELECT format('ALTER DATABASE %I OWNER TO %I', :'db_name', :'app_user') \gexec
    SELECT format('ALTER SCHEMA public OWNER TO %I', :'app_user') \gexec
    SELECT 'db-admin: role ready' AS result;
    SQL
  SH
}

resource "aws_ecs_task_definition" "db_admin" {
  family                   = "${local.name}-db-admin"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.db_admin_execution.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "ARM64"
  }

  container_definitions = jsonencode([{
    name      = "db-admin"
    image     = "public.ecr.aws/docker/library/postgres:16-alpine"
    essential = true
    command   = ["sh", "-c", local.db_admin_script]
    environment = [
      { name = "PGHOST", value = module.db.address },
      { name = "PGPORT", value = tostring(module.db.port) },
      { name = "PGDATABASE", value = module.db.db_name },
      { name = "PGSSLMODE", value = "require" },
    ]
    secrets = [
      { name = "PGUSER", valueFrom = "${module.db.master_user_secret_arn}:username::" },
      { name = "PGPASSWORD", valueFrom = "${module.db.master_user_secret_arn}:password::" },
      { name = "APP_DB_USER", valueFrom = "${aws_secretsmanager_secret.db_app.arn}:username::" },
      { name = "APP_DB_PASSWORD", valueFrom = "${aws_secretsmanager_secret.db_app.arn}:password::" },
    ]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = module.observability.log_group_names["jobs"]
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = "db-admin"
      }
    }
  }])
}
