output "bucket_name" {
  description = "Origin bucket name (aws s3 sync target)."
  value       = module.bucket.bucket_name
}

output "bucket_arn" {
  description = "Origin bucket ARN."
  value       = module.bucket.bucket_arn
}

output "distribution_id" {
  description = "CloudFront distribution id (invalidations)."
  value       = aws_cloudfront_distribution.this.id
}

output "distribution_arn" {
  description = "CloudFront distribution ARN."
  value       = aws_cloudfront_distribution.this.arn
}

output "distribution_domain_name" {
  description = "CloudFront domain (<id>.cloudfront.net), Route 53 alias target."
  value       = aws_cloudfront_distribution.this.domain_name
}

output "distribution_hosted_zone_id" {
  description = "CloudFront hosted zone id for Route 53 alias records."
  value       = aws_cloudfront_distribution.this.hosted_zone_id
}
