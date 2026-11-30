output "log_group_names" {
  description = "Created log group names by key."
  value       = { for k, g in aws_cloudwatch_log_group.this : k => g.name }
}

output "log_group_arns" {
  description = "Created log group ARNs by key."
  value       = { for k, g in aws_cloudwatch_log_group.this : k => g.arn }
}

output "alarm_topic_arn" {
  description = "SNS topic receiving alarms."
  value       = aws_sns_topic.alarms.arn
}
