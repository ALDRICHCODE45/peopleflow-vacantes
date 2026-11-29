output "user_pool_id" {
  description = "User pool id."
  value       = aws_cognito_user_pool.this.id
}

output "user_pool_arn" {
  description = "User pool ARN."
  value       = aws_cognito_user_pool.this.arn
}

output "issuer" {
  description = "OIDC issuer URL (IDENTITY_JWT_ISSUER / COGNITO_ISSUER)."
  value       = "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com/${aws_cognito_user_pool.this.id}"
}

output "hosted_domain_url" {
  description = "Cognito prefix domain URL (COGNITO_DOMAIN)."
  value       = "https://${aws_cognito_user_pool_domain.this.domain}.auth.${data.aws_region.current.region}.amazoncognito.com"
}

output "web_client_id" {
  description = "Confidential web app client id."
  value       = aws_cognito_user_pool_client.web.id
}

output "web_client_secret" {
  description = "Confidential web app client secret."
  value       = aws_cognito_user_pool_client.web.client_secret
  sensitive   = true
}
