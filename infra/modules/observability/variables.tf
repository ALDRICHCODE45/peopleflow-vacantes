variable "name" {
  description = "Name prefix for alarms, topic and rules, e.g. peopleflow-staging."
  type        = string
}

variable "log_group_names" {
  description = "Log groups to create: key => name, e.g. { api = \"/peopleflow/staging/api\" }."
  type        = map(string)
}

variable "log_retention_days" {
  description = "Log retention in days (staging 14, production 90)."
  type        = number
  default     = 14
}

variable "alarm_email" {
  description = "E-mail subscribed to the alarm topic (confirm the subscription e-mail); empty skips it."
  type        = string
  default     = ""
}

variable "alb_arn_suffix" {
  description = "ALB ARN suffix."
  type        = string
}

variable "target_group_arn_suffix" {
  description = "API target group ARN suffix."
  type        = string
}

variable "ecs_cluster_name" {
  description = "ECS cluster name."
  type        = string
}

variable "ecs_cluster_arn" {
  description = "ECS cluster ARN (failed-task rule)."
  type        = string
}

variable "ecs_service_name" {
  description = "API service name."
  type        = string
}

variable "rds_identifier" {
  description = "RDS instance identifier."
  type        = string
}

variable "min_healthy_hosts" {
  description = "Alarm when healthy API targets drop below this number."
  type        = number
  default     = 1
}

variable "alb_5xx_threshold" {
  description = "5xx responses per 5 minutes that trigger the 5xx alarms."
  type        = number
  default     = 10
}

variable "latency_p95_threshold_seconds" {
  description = "p95 target response time threshold in seconds."
  type        = number
  default     = 2
}

variable "rds_free_storage_threshold_bytes" {
  description = "Free storage threshold in bytes."
  type        = number
  default     = 2147483648
}

variable "rds_connections_threshold" {
  description = "Connection count threshold (db.t4g.micro allows roughly 80)."
  type        = number
  default     = 60
}
