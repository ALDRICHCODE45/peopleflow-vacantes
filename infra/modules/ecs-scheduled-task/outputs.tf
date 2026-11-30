output "schedule_arn" {
  description = "Schedule ARN."
  value       = aws_scheduler_schedule.this.arn
}

output "scheduler_role_arn" {
  description = "IAM role used by the schedule."
  value       = aws_iam_role.scheduler.arn
}
