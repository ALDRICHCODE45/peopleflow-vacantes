output "state_bucket_name" {
  description = "Terraform state bucket (bucket in infra/envs/*/backend.hcl)."
  value       = aws_s3_bucket.state.id
}

output "oidc_provider_arn" {
  description = "GitHub Actions OIDC provider ARN."
  value       = local.oidc_provider_arn
}

output "ci_plan_role_arn" {
  description = "View-only role for terraform plan in CI (null unless create_ci_plan_role)."
  value       = one(aws_iam_role.ci_plan[*].arn)
}

output "root_zone_id" {
  description = "Root public hosted zone id (root_domain_name)."
  value       = aws_route53_zone.root.zone_id
}

output "root_zone_name_servers" {
  description = "The four Route 53 name servers to set at the registrar for root_domain_name."
  value       = aws_route53_zone.root.name_servers
}

output "deploy_staging_role_arn" {
  description = "Deploy role: GitHub environment staging variable AWS_DEPLOY_ROLE_ARN."
  value       = aws_iam_role.deploy_staging.arn
}
