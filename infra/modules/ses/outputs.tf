output "identity_arn" {
  description = "ARN of the SES domain identity (IAM resource for ses:SendEmail / ses:SendRawEmail)."
  value       = aws_sesv2_email_identity.this.arn
}

output "identity_name" {
  description = "Verified sending domain."
  value       = aws_sesv2_email_identity.this.email_identity
}

output "configuration_set_name" {
  description = "Configuration set name (NOTIFICATIONS_SES_CONFIGURATION_SET)."
  value       = aws_sesv2_configuration_set.this.configuration_set_name
}

output "configuration_set_arn" {
  description = "Configuration set ARN (IAM resource for ses:SendEmail / ses:SendRawEmail)."
  value       = aws_sesv2_configuration_set.this.arn
}

output "events_topic_arn" {
  description = "SNS topic receiving BOUNCE and COMPLAINT events (no subscriber yet; ingestion into email_suppressions is a later task)."
  value       = aws_sns_topic.events.arn
}

output "mail_from_domain" {
  description = "Custom MAIL FROM domain."
  value       = aws_sesv2_email_identity_mail_from_attributes.this.mail_from_domain
}

output "verified_for_sending" {
  description = "Whether SES reports the identity as verified for sending (refreshes on each plan/apply)."
  value       = aws_sesv2_email_identity.this.verified_for_sending_status
}
