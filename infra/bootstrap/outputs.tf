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

output "deploy_staging_role_arn" {
  description = "Deploy role: GitHub environment staging variable AWS_DEPLOY_ROLE_ARN."
  value       = aws_iam_role.deploy_staging.arn
}
