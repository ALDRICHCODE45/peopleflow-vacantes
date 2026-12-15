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
  description = "Cognito prefix domain URL (always present; COGNITO_DOMAIN uses oauth_domain_url)."
  value       = "https://${aws_cognito_user_pool_domain.this.domain}.auth.${data.aws_region.current.region}.amazoncognito.com"
}

output "oauth_domain_url" {
  description = "OAuth domain URL the frontend uses (COGNITO_DOMAIN): the custom domain when set, else the prefix domain."
  value       = var.custom_domain != "" ? "https://${var.custom_domain}" : "https://${aws_cognito_user_pool_domain.this.domain}.auth.${data.aws_region.current.region}.amazoncognito.com"
}

output "custom_domain_alias_target" {
  description = "CloudFront alias target of the custom domain ({ name, zone_id }) for a Route 53 alias record; null without custom_domain."
  value = var.custom_domain != "" ? {
    name    = aws_cognito_user_pool_domain.custom[0].cloudfront_distribution
    zone_id = aws_cognito_user_pool_domain.custom[0].cloudfront_distribution_zone_id
  } : null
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
