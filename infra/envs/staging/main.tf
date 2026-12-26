# Staging environment (design §1–§2). Production will be a sibling root calling
# the same modules with a different tfvars; keep env-specific values in
# variables, not in this file.
#
# Naming convention (infra/bootstrap scopes the deploy role on it):
#   name prefix      peopleflow-<environment>
#   ECR repository   peopleflow-<environment>-api
#   ECS cluster      peopleflow-<environment>, service "api"
#   task families    peopleflow-<environment>-api (deploy role may run only this
#                    family), peopleflow-<environment>-db-admin (operator only)
#   IAM task roles   peopleflow-<environment>-ecs-task-execution and -ecs-task-api
#                    (the only roles the deploy role may pass)
#   log groups       /peopleflow/<environment>/*

data "aws_caller_identity" "current" {}

locals {
  name       = "peopleflow-${var.environment}"
  account_id = data.aws_caller_identity.current.account_id
  api_domain = "api.${var.domain_name}"
  app_domain = "app.${var.domain_name}"
  api_url    = "https://${local.api_domain}"
  app_url    = "https://${local.app_domain}"

  api_container_name = "api"
  api_container_port = 8080

  log_groups = {
    api  = "/peopleflow/${var.environment}/api"
    jobs = "/peopleflow/${var.environment}/jobs"
  }
}

# --- Network, DNS, certificates ----------------------------------------------

module "network" {
  source = "../../modules/network"

  name               = local.name
  cidr_block         = var.vpc_cidr
  availability_zones = var.availability_zones
  egress_mode        = var.egress_mode
}

# The environment owns its own subzone (domain_name, e.g. staging.peopleflow.tech);
# the root zone (parent_zone_name) is long-lived and owned by infra/bootstrap.
module "dns" {
  source = "../../modules/dns-cert"

  domain_name = var.domain_name
}

data "aws_route53_zone" "parent" {
  name         = var.parent_zone_name
  private_zone = false
}

# Delegates the subzone from the root zone in the same apply, so the ACM DNS
# validation records in the subzone become publicly resolvable without a manual
# step. The certificate validation does not depend on this record (it would be
# a cycle through module.dns); it is created within seconds while
# aws_acm_certificate_validation keeps polling (60m timeout).
#
# TTL 300 instead of the usual 172800: staging may be destroyed and recreated,
# which gives the subzone new name servers; a short TTL lets resolvers pick up
# the new delegation in minutes instead of two days.
resource "aws_route53_record" "delegation" {
  zone_id = data.aws_route53_zone.parent.zone_id
  name    = var.domain_name
  type    = "NS"
  ttl     = 300
  records = module.dns.name_servers
}

# --- Email (SES, design §12 T8) -----------------------------------------------

# Domain identity (Easy DKIM, MAIL FROM, DMARC) and configuration set in the
# environment subzone. Always created; the API only sends through it when
# enable_ses_sending = true (a second apply, after DKIM is verified and SES
# production access is granted — infra/README.md, SES section).
module "ses" {
  source = "../../modules/ses"

  name            = local.name
  domain_name     = var.domain_name
  zone_id         = module.dns.zone_id
  dmarc_rua_email = var.ses_dmarc_rua_email
}

locals {
  # NOTIFICATIONS_MAILER=log until enable_ses_sending; then ses in this region
  # with the configuration set (bounce/complaint events → SNS).
  notifications_mailer_environment = merge(
    var.enable_ses_sending ? tomap({
      NOTIFICATIONS_MAILER                = "ses"
      NOTIFICATIONS_SES_REGION            = var.aws_region
      NOTIFICATIONS_SES_CONFIGURATION_SET = module.ses.configuration_set_name
      # Per API task; keep tasks x rate under the account's SES max send rate.
      NOTIFICATIONS_EMAIL_MAX_PER_SECOND = tostring(var.notifications_email_max_per_second)
      }) : tomap({
      NOTIFICATIONS_MAILER = "log"
    }),
    # Legal footer line of every email; empty keeps the backend placeholder.
    var.notifications_email_postal_address != "" ? tomap({
      NOTIFICATIONS_EMAIL_POSTAL_ADDRESS = var.notifications_email_postal_address
    }) : tomap({}),
  )
}

# --- Storage -----------------------------------------------------------------

module "ecr_api" {
  source = "../../modules/ecr"

  name = "${local.name}-api"
}

module "bucket_site_media" {
  source = "../../modules/s3-bucket"

  name = "${local.name}-site-media-${local.account_id}"

  # Hero videos and images go browser → S3 with a presigned PUT (Amplify caps request
  # bodies; backend/docs/site-media.md «Direct uploads»). Only the app origin
  # may PUT; the signature still fixes key, Content-Type and Content-Length.
  cors_rules = [{
    allowed_origins = [local.app_url]
    allowed_methods = ["PUT"]
    allowed_headers = ["content-type"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }]

  # Uploaded but never completed objects (on completion the API stores the
  # validated bytes under a media key and deletes the pending object).
  expiring_prefixes = [{
    prefix = "pending/"
    days   = 1
  }]
}

module "bucket_documents" {
  source = "../../modules/s3-bucket"

  name = "${local.name}-documents-${local.account_id}"
}

# CVs: the API stores them here (CV_STORAGE=s3, design §12 T7).
module "bucket_cvs" {
  source = "../../modules/s3-bucket"

  name = "${local.name}-cvs-${local.account_id}"
}

# --- Database ----------------------------------------------------------------

module "db" {
  source = "../../modules/rds"

  identifier                 = local.name
  vpc_id                     = module.network.vpc_id
  subnet_ids                 = module.network.private_subnet_ids
  allowed_security_group_ids = [module.api.task_security_group_id]
  instance_class             = var.db_instance_class
  allocated_storage          = var.db_allocated_storage
  multi_az                   = var.db_multi_az
  backup_retention_days      = var.db_backup_retention_days
  deletion_protection        = var.db_deletion_protection
}

# --- Identity ----------------------------------------------------------------

module "cognito" {
  source = "../../modules/cognito"

  name          = local.name
  domain_prefix = var.cognito_domain_prefix
  app_url       = local.app_url

  # Custom OAuth domain auth.<domain> (cognito_custom_domain_enabled). The name
  # goes through the parent A record so Cognito sees it before creating the
  # domain; the wildcard certificate is in us-east-1 (aws_region).
  custom_domain                 = var.cognito_custom_domain_enabled ? "auth.${aws_route53_record.cognito_parent_a[0].name}" : ""
  custom_domain_certificate_arn = var.cognito_custom_domain_enabled ? module.dns.certificate_arn : ""

  # Verification and password-reset emails through SES (cognito_email_via_ses).
  ses_identity_arn      = var.cognito_email_via_ses ? module.ses.identity_arn : ""
  email_from            = "PeopleFlow <no-reply@${var.domain_name}>"
  ses_configuration_set = module.ses.configuration_set_name

  # Per-event branded emails (cognito_custom_message_enabled, custom_message.tf).
  # Through the permission (not the module) so the trigger is attached only
  # after Cognito may invoke the function (custom_message.tf).
  custom_message_lambda_arn = var.cognito_custom_message_enabled ? aws_lambda_permission.cognito_custom_message[0].function_name : ""

  # Social account linking (cognito_pre_sign_up_enabled, pre_sign_up.tf), also
  # through the permission so the trigger is attached only once invocable.
  pre_sign_up_lambda_arn = var.cognito_pre_sign_up_enabled ? aws_lambda_permission.cognito_pre_sign_up[0].function_name : ""
}

# Apex A record of domain_name. Two jobs, one record (keep the address: the
# Cognito domain reads its name, and moving it would delete and recreate it):
# - Cognito validates that the parent domain of a custom domain (auth.<domain>)
#   has an A record (an SOA record is not enough); any value works. Keep an A
#   record here as long as cognito_custom_domain_enabled is true.
# - With marketing_site_enabled and marketing_site_dns_enabled it is the alias
#   to the marketing site's CloudFront distribution (marketing_site.tf, which
#   also adds the AAAA). Otherwise it is a TEST-NET-2 placeholder (RFC 5737).
# Never let it disappear while cognito_custom_domain_enabled is true.
# Switching between the two is an in-place update (one atomic Route 53 change
# batch), so the apex never stops resolving and Cognito keeps working.
resource "aws_route53_record" "cognito_parent_a" {
  count = var.cognito_custom_domain_enabled || local.marketing_site_dns ? 1 : 0

  zone_id = module.dns.zone_id
  name    = var.domain_name
  type    = "A"
  ttl     = local.marketing_site_dns ? null : 300
  records = local.marketing_site_dns ? null : ["198.51.100.1"]

  dynamic "alias" {
    for_each = local.marketing_site_dns ? [module.marketing_site[0]] : []

    content {
      name                   = alias.value.distribution_domain_name
      zone_id                = alias.value.distribution_hosted_zone_id
      evaluate_target_health = false
    }
  }
}

resource "aws_route53_record" "cognito_auth" {
  count = var.cognito_custom_domain_enabled ? 1 : 0

  zone_id = module.dns.zone_id
  name    = "auth.${var.domain_name}"
  type    = "A"

  alias {
    name                   = module.cognito.custom_domain_alias_target.name
    zone_id                = module.cognito.custom_domain_alias_target.zone_id
    evaluate_target_health = false
  }
}

# --- Load balancer -----------------------------------------------------------

module "alb" {
  source = "../../modules/alb"

  name              = local.name
  vpc_id            = module.network.vpc_id
  vpc_cidr_block    = module.network.vpc_cidr_block
  public_subnet_ids = module.network.public_subnet_ids
  certificate_arn   = module.dns.certificate_arn
  target_port       = local.api_container_port
  health_check_path = "/readyz"
}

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

# --- ECS ---------------------------------------------------------------------

module "cluster" {
  source = "../../modules/ecs-cluster"

  name = local.name
}

module "api" {
  source = "../../modules/ecs-service"

  aws_region            = var.aws_region
  family                = "${local.name}-api"
  service_name          = "api"
  cluster_arn           = module.cluster.cluster_arn
  vpc_id                = module.network.vpc_id
  vpc_cidr_block        = module.network.vpc_cidr_block
  subnet_ids            = module.network.app_subnet_ids
  assign_public_ip      = module.network.assign_public_ip
  alb_security_group_id = module.alb.security_group_id
  target_group_arn      = module.alb.target_group_arn
  container_name        = local.api_container_name
  container_port        = local.api_container_port
  image                 = "${module.ecr_api.repository_url}:${var.api_image_tag}"
  cpu                   = var.api_cpu
  memory                = var.api_memory
  desired_count         = var.api_desired_count
  execution_role_arn    = aws_iam_role.task_execution.arn
  task_role_arn         = aws_iam_role.task_api.arn
  log_group_name        = module.observability.log_group_names["api"]

  # Non-secret configuration (design §9). Names match backend/internal/runtime/config.
  environment = merge(local.notifications_mailer_environment, {
    APP_ENV = "production"

    IDENTITY_PROVIDER       = "cognito_getuser"
    IDENTITY_COGNITO_REGION = var.aws_region
    IDENTITY_JWT_MODE       = "jwks"
    IDENTITY_JWT_ISSUER     = module.cognito.issuer
    IDENTITY_JWT_CLIENT_ID  = module.cognito.web_client_id
    IDENTITY_JWT_TOKEN_USE  = "access"
    # Required by the verifier config; the API refuses to start without them.
    IDENTITY_JWT_CACHE_TTL     = "10m"
    IDENTITY_JWT_FETCH_TIMEOUT = "5s"

    SITE_MEDIA_STORAGE   = "s3"
    SITE_MEDIA_S3_BUCKET = module.bucket_site_media.bucket_name
    SITE_MEDIA_S3_REGION = var.aws_region
    DOCUMENT_STORAGE     = "s3"
    DOCUMENT_S3_BUCKET   = module.bucket_documents.bucket_name
    DOCUMENT_S3_REGION   = var.aws_region
    # CVs on S3 (T7); requires SITE_MEDIA_STORAGE=s3 (backend/docs/candidate-cvs.md).
    CV_STORAGE   = "s3"
    CV_S3_BUCKET = module.bucket_cvs.bucket_name
    CV_S3_REGION = var.aws_region
    CV_S3_PREFIX = "cvs/"

    # NOTIFICATIONS_MAILER (log or ses) and the SES keys come from
    # local.notifications_mailer_environment (enable_ses_sending).
    NOTIFICATIONS_EMAIL_FROM      = "PeopleFlow <no-reply@${var.domain_name}>"
    APP_BASE_URL                  = local.app_url
    NOTIFICATIONS_UNSUBSCRIBE_URL = "${local.app_url}/api/notificaciones/baja"

    # Sending candidates to a client (backend/docs/client-submissions.md).
    CLIENT_SUBMISSIONS_ENABLED = var.client_submissions_enabled ? "on" : "off"

    # Only the ALB (inside the VPC) may set X-Forwarded-For.
    TRUSTED_PROXY_CIDRS = module.network.vpc_cidr_block
  })

  # The app reads a single DSN from DATABASE_URL. The RDS-managed master secret
  # only holds JSON username/password (and RDS rotates it), so the API uses its
  # own role whose composed DSN the user stores once in the db-app secret
  # (infra/README.md, "Database role and DSN"). The password never enters
  # Terraform state.
  secrets = {
    DATABASE_URL                   = "${aws_secretsmanager_secret.db_app.arn}:dsn::"
    NOTIFICATIONS_UNSUBSCRIBE_KEYS = aws_secretsmanager_secret.notifications_unsubscribe_keys.arn
    AUDIT_PROXY_SECRET             = aws_secretsmanager_secret.audit_proxy.arn
  }

  # The target group must be attached to the ALB (listener) before the service.
  depends_on = [module.alb]
}

# --- Frontend ----------------------------------------------------------------

module "amplify" {
  source = "../../modules/amplify"
  count  = var.enable_amplify ? 1 : 0

  name                  = local.name
  repository_url        = "https://github.com/${var.github_repository}"
  github_access_token   = var.amplify_github_access_token
  branch_name           = "main"
  domain_name           = var.domain_name
  subdomain_prefix      = "app"
  zone_id               = module.dns.zone_id
  environment_variables = local.amplify_environment_variables
}

locals {
  # Non-secret frontend server variables (docs/decision-frontend-hosting.md).
  # Secrets (NEXTAUTH_SECRET, COGNITO_CLIENT_SECRET, AUDIT_PROXY_SECRET) are set
  # by the user on the Amplify branch.
  amplify_environment_variables = {
    PEOPLEFLOW_API_BASE_URL = local.api_url
    PEOPLEFLOW_SITE_URL     = local.app_url
    PEOPLEFLOW_SAMPLE_JOBS  = "false"
    # Measure on the first deploy (docs/decision-frontend-hosting.md §7): if the
    # API records a CloudFront/AWS address instead of the viewer IP, set "1".
    AUDIT_TRUSTED_PROXY_HOPS = "0"
    NEXTAUTH_URL             = local.app_url
    COGNITO_CLIENT_ID        = module.cognito.web_client_id
    COGNITO_ISSUER           = module.cognito.issuer
    COGNITO_DOMAIN           = module.cognito.oauth_domain_url
    # Build-time (inlined in client bundles): «Volver al inicio» and brand links
    # go to the marketing site; empty falls back to the app root.
    NEXT_PUBLIC_MARKETING_SITE_URL = var.marketing_site_enabled ? local.marketing_site_url : ""
    # Build-time: «Deja tu CV» / «Subir mi CV» and «Acceso a la base de talento»
    # in the public board's header and footer (frontend/src/lib/talent-site.ts),
    # the same talento.<domain> pages the marketing site links (L8 domain map,
    # .github/workflows/deploy-marketing.yml).
    NEXT_PUBLIC_TALENT_UPLOAD_URL = "https://talento.${var.domain_name}/sube-tu-cv/"
    NEXT_PUBLIC_TALENT_PANEL_URL  = "https://talento.${var.domain_name}/panel/"
  }
}

# --- Observability -----------------------------------------------------------

module "observability" {
  source = "../../modules/observability"

  name                    = local.name
  log_group_names         = local.log_groups
  log_retention_days      = var.log_retention_days
  alarm_email             = var.alarm_email
  alb_arn_suffix          = module.alb.arn_suffix
  target_group_arn_suffix = module.alb.target_group_arn_suffix
  ecs_cluster_name        = module.cluster.cluster_name
  ecs_cluster_arn         = module.cluster.cluster_arn
  ecs_service_name        = module.api.service_name
  rds_identifier          = module.db.identifier
  min_healthy_hosts       = var.api_desired_count > 0 ? 1 : 0
}
