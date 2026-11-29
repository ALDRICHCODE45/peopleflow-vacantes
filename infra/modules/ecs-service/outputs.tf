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
  value       = aws_ecs_task_definition.this.arn_without_revision
}

output "container_name" {
  description = "Container name."
  value       = var.container_name
}

output "task_security_group_id" {
  description = "Task security group id (also used by one-off and scheduled tasks)."
  value       = aws_security_group.task.id
}
