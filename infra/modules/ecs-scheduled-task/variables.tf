variable "name" {
  description = "Schedule and job name, e.g. peopleflow-staging-audit-purge."
  type        = string
}

variable "description" {
  description = "Human description of the job."
  type        = string
  default     = ""
}

variable "account_id" {
  description = "AWS account id (confused-deputy guard on the scheduler role)."
  type        = string
}

variable "schedule_group_name" {
  description = "EventBridge Scheduler schedule group."
  type        = string
}

variable "schedule_expression" {
  description = "Schedule expression, e.g. cron(30 3 * * ? *)."
  type        = string
}

variable "schedule_timezone" {
  description = "IANA time zone for the schedule expression."
  type        = string
  default     = "UTC"
}

variable "enabled" {
  description = "Whether the schedule is enabled."
  type        = bool
  default     = true
}

variable "cluster_arn" {
  description = "ECS cluster ARN."
  type        = string
}

variable "task_definition_arn" {
  description = "Task definition family ARN without revision."
  type        = string
}

variable "container_name" {
  description = "Container whose command is overridden."
  type        = string
}

variable "command" {
  description = "Command override, e.g. [\"/app/audit-purge\", \"-execute\"]."
  type        = list(string)
}

variable "subnet_ids" {
  description = "Subnets for the task."
  type        = list(string)
}

variable "security_group_ids" {
  description = "Security groups for the task."
  type        = list(string)
}

variable "assign_public_ip" {
  description = "Assign a public IP (egress_mode=public_subnets)."
  type        = bool
}

variable "pass_role_arns" {
  description = "Task execution and task role ARNs the scheduler may pass to ECS."
  type        = list(string)
}
