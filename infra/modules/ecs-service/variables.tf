variable "aws_region" {
  description = "Region for the awslogs driver (a variable, not a data source, so module-level depends_on does not defer the plan)."
  type        = string
}

variable "family" {
  description = "Task definition family, e.g. peopleflow-staging-api."
  type        = string
}

variable "service_name" {
  description = "ECS service name."
  type        = string
}

variable "cluster_arn" {
  description = "ECS cluster ARN."
  type        = string
}

variable "vpc_id" {
  description = "VPC id for the task security group."
  type        = string
}

variable "vpc_cidr_block" {
  description = "VPC CIDR (egress to PostgreSQL)."
  type        = string
}

variable "subnet_ids" {
  description = "Subnets where tasks run (public or private per egress_mode)."
  type        = list(string)
}

variable "assign_public_ip" {
  description = "Assign a public IP to tasks (egress_mode=public_subnets)."
  type        = bool
}

variable "alb_security_group_id" {
  description = "ALB security group; the only allowed inbound source."
  type        = string
}

variable "target_group_arn" {
  description = "ALB target group ARN."
  type        = string
}

variable "container_name" {
  description = "Container name inside the task definition."
  type        = string
  default     = "api"
}

variable "container_port" {
  description = "Container port."
  type        = number
  default     = 8080
}

variable "image" {
  description = "Full image reference (repository URL and tag)."
  type        = string
}

variable "cpu" {
  description = "Task CPU units (256 = 0.25 vCPU)."
  type        = number
  default     = 256
}

variable "memory" {
  description = "Task memory in MiB."
  type        = number
  default     = 512
}

variable "desired_count" {
  description = "Number of running tasks."
  type        = number
  default     = 2
}

variable "health_check_grace_period_seconds" {
  description = "Seconds the service ignores failing ALB health checks after a task starts."
  type        = number
  default     = 60
}

variable "environment" {
  description = "Plain (non-secret) environment variables."
  type        = map(string)
  default     = {}
}

variable "secrets" {
  description = "Secret environment variables: name => Secrets Manager ARN (optionally ARN:json-key::)."
  type        = map(string)
  default     = {}
}

variable "execution_role_arn" {
  description = "Task execution role (image pull, logs, secret injection)."
  type        = string
}

variable "task_role_arn" {
  description = "Task role (application permissions)."
  type        = string
}

variable "log_group_name" {
  description = "CloudWatch log group for the container."
  type        = string
}
