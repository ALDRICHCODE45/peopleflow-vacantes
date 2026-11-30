output "service_name" {
  description = "ECS service name."
  value       = aws_ecs_service.this.name
}

output "task_definition_family" {
  description = "Task definition family."
  value       = aws_ecs_task_definition.this.family
}

output "task_definition_arn" {
  description = "Task definition ARN of the Terraform-registered revision."
  value       = aws_ecs_task_definition.this.arn
}

output "task_definition_arn_without_revision" {
  description = "Family ARN without revision (resolves to the latest ACTIVE revision)."
  # Built from values known at plan time (region, account, family) instead of
  # arn_without_revision, which is unknown whenever the task definition is
  # replaced and made every consumer (purge schedules) show a spurious update.
  value = "arn:${data.aws_partition.current.partition}:ecs:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:task-definition/${var.family}"
}

output "container_name" {
  description = "Container name."
  value       = var.container_name
}

output "task_security_group_id" {
  description = "Task security group id (also used by one-off and scheduled tasks)."
  value       = aws_security_group.task.id
}
