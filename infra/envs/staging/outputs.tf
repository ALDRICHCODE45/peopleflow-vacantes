locals {
  assign_public_ip_flag = module.network.assign_public_ip ? "ENABLED" : "DISABLED"
  network_configuration = "awsvpcConfiguration={subnets=[${join(",", module.network.app_subnet_ids)}],securityGroups=[${module.api.task_security_group_id}],assignPublicIp=${local.assign_public_ip_flag}}"
}

output "name_servers" {
  description = "Name servers of the domain_name subzone (informational: Terraform delegates them from parent_zone_name automatically)."
  value       = module.dns.name_servers
}

output "alb_dns_name" {
  description = "ALB DNS name."
  value       = module.alb.dns_name
}

output "api_url" {
  description = "Public API URL."
  value       = local.api_url
}

output "app_url" {
  description = "Public frontend URL."
  value       = local.app_url
}

output "ecr_repository_url" {
  description = "ECR repository URL for the backend image."
  value       = module.ecr_api.repository_url
}

output "ecr_repository_name" {
  description = "ECR repository name."
  value       = module.ecr_api.repository_name
}

output "ecs_cluster_name" {
  description = "ECS cluster name."
  value       = module.cluster.cluster_name
}

output "ecs_service_name" {
  description = "API ECS service name."
  value       = module.api.service_name
}

output "ecs_task_family" {
  description = "API task definition family."
  value       = module.api.task_definition_family
}

output "ecs_container_name" {
  description = "API container name."
  value       = module.api.container_name
}

output "db_address" {
  description = "RDS hostname (used to compose the db-app DSN)."
  value       = module.db.address
}

output "db_app_dsn_template" {
  description = "DSN shape stored under the dsn key of the db-app secret; replace PASSWORD (hex only, no URL escaping needed)."
  value       = "postgres://${var.db_app_username}:PASSWORD@${module.db.address}:${module.db.port}/${module.db.db_name}?sslmode=require"
}

output "db_app_username" {
  description = "API database role name (username key of the db-app secret)."
  value       = var.db_app_username
}

output "db_master_secret_arn" {
  description = "RDS-managed master credentials secret."
  value       = module.db.master_user_secret_arn
}

output "secret_arns" {
  description = "Secrets whose values the user sets once (infra/README.md)."
  value = {
    db_app                         = aws_secretsmanager_secret.db_app.arn
    notifications_unsubscribe_keys = aws_secretsmanager_secret.notifications_unsubscribe_keys.arn
    audit_proxy                    = aws_secretsmanager_secret.audit_proxy.arn
    nextauth                       = aws_secretsmanager_secret.nextauth.arn
  }
}

output "migrate_command" {
  description = "Manual equivalent of the CD migrate step (uses the latest API task definition revision)."
  value       = "aws ecs run-task --cluster ${module.cluster.cluster_name} --launch-type FARGATE --task-definition ${module.api.task_definition_family} --network-configuration '${local.network_configuration}' --overrides '{\"containerOverrides\":[{\"name\":\"${module.api.container_name}\",\"command\":[\"/app/migrate\",\"up\"]}]}' --started-by manual-migrate --query 'tasks[0].taskArn' --output text"
}

output "geo_import_command" {
  description = "One-off task that loads/refreshes the geo catalog (countries, MX states, municipalities, postal codes) from the CSVs baked into the image. Idempotent; run after migrate and whenever backend/db/geo changes."
  value       = "aws ecs run-task --cluster ${module.cluster.cluster_name} --launch-type FARGATE --task-definition ${module.api.task_definition_family} --network-configuration '${local.network_configuration}' --overrides '{\"containerOverrides\":[{\"name\":\"${module.api.container_name}\",\"command\":[\"/app/geoimport\",\"-dir\",\"/app/db/geo\"]}]}' --started-by manual-geo-import --query 'tasks[0].taskArn' --output text"
}

output "db_admin_command" {
  description = "One-off task that creates the API database role (run once after setting the db-app secret)."
  value       = "aws ecs run-task --cluster ${module.cluster.cluster_name} --launch-type FARGATE --task-definition ${aws_ecs_task_definition.db_admin.family} --network-configuration '${local.network_configuration}' --started-by manual-db-admin --query 'tasks[0].taskArn' --output text"
}

output "cognito_user_pool_id" {
  description = "Staging Cognito user pool id."
  value       = module.cognito.user_pool_id
}

output "cognito_web_client_id" {
  description = "Cognito web app client id."
  value       = module.cognito.web_client_id
}

output "cognito_issuer" {
  description = "Cognito issuer URL."
  value       = module.cognito.issuer
}

output "cognito_domain_url" {
  description = "Cognito OAuth domain URL (COGNITO_DOMAIN): auth.<domain> when cognito_custom_domain_enabled, else the prefix domain."
  value       = module.cognito.oauth_domain_url
}

output "cognito_web_client_secret" {
  description = "Cognito web client secret (COGNITO_CLIENT_SECRET for Amplify). terraform output -raw cognito_web_client_secret"
  value       = module.cognito.web_client_secret
  sensitive   = true
}

output "amplify_app_id" {
  description = "Amplify app id (empty when enable_amplify = false)."
  value       = try(module.amplify[0].app_id, "")
}

output "amplify_environment_variables" {
  description = "Non-secret Amplify variables (set them by hand when the app is created in the console)."
  value       = local.amplify_environment_variables
}

output "ses_identity_arn" {
  description = "SES domain identity ARN (domain_name)."
  value       = module.ses.identity_arn
}

output "ses_configuration_set_name" {
  description = "SES configuration set (NOTIFICATIONS_SES_CONFIGURATION_SET when enable_ses_sending = true)."
  value       = module.ses.configuration_set_name
}

output "ses_events_topic_arn" {
  description = "SNS topic with SES BOUNCE/COMPLAINT events (no subscriber yet; ingestion into email_suppressions is a later task)."
  value       = module.ses.events_topic_arn
}

output "ses_verified_for_sending" {
  description = "Whether SES reports the domain identity as verified (DKIM); refreshes on each plan/apply."
  value       = module.ses.verified_for_sending
}

output "alarm_topic_arn" {
  description = "SNS topic receiving alarms."
  value       = module.observability.alarm_topic_arn
}

output "marketing_site_url" {
  description = "Marketing site URL (PUBLIC_SITE_URL of the marketing build); empty when marketing_site_enabled = false."
  value       = var.marketing_site_enabled ? local.marketing_site_url : ""
}

output "marketing_site_bucket_name" {
  description = "Marketing site origin bucket (aws s3 sync target); empty when marketing_site_enabled = false."
  value       = try(module.marketing_site[0].bucket_name, "")
}

output "marketing_site_distribution_id" {
  description = "Marketing site CloudFront distribution id (invalidations; staging_marketing_distribution_id in infra/bootstrap); empty when disabled."
  value       = try(module.marketing_site[0].distribution_id, "")
}

output "marketing_site_distribution_domain_name" {
  description = "Marketing site CloudFront domain (<id>.cloudfront.net, for checks before DNS propagates); empty when disabled."
  value       = try(module.marketing_site[0].distribution_domain_name, "")
}

output "github_environment_variables" {
  description = "Variables for the GitHub environment \"staging\" used by deploy-staging.yml and the marketing site deploy (plus AWS_DEPLOY_ROLE_ARN from infra/bootstrap)."
  value = merge({
    AWS_REGION           = var.aws_region
    ECR_REPOSITORY       = module.ecr_api.repository_name
    ECS_CLUSTER          = module.cluster.cluster_name
    ECS_SERVICE          = module.api.service_name
    ECS_TASK_FAMILY      = module.api.task_definition_family
    ECS_CONTAINER_NAME   = module.api.container_name
    ECS_SUBNETS          = join(",", module.network.app_subnet_ids)
    ECS_SECURITY_GROUPS  = module.api.task_security_group_id
    ECS_ASSIGN_PUBLIC_IP = local.assign_public_ip_flag
    API_BASE_URL         = local.api_url
    }, var.marketing_site_enabled ? tomap({
      MARKETING_SITE_URL             = local.marketing_site_url
      MARKETING_SITE_BUCKET          = module.marketing_site[0].bucket_name
      MARKETING_SITE_DISTRIBUTION_ID = module.marketing_site[0].distribution_id
  }) : tomap({}))
}
