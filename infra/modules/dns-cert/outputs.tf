output "zone_id" {
  description = "Hosted zone id."
  value       = aws_route53_zone.this.zone_id
}

output "name_servers" {
  description = "Name servers of the zone; the caller delegates domain_name to them (NS record in the parent zone)."
  value       = aws_route53_zone.this.name_servers
}

output "certificate_arn" {
  description = "Validated certificate ARN (domain_name and *.domain_name)."
  value       = aws_acm_certificate_validation.this.certificate_arn
}
