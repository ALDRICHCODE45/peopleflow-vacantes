variable "name" {
  description = "Name prefix (ALB names are limited to 32 characters)."
  type        = string
}

variable "vpc_id" {
  description = "VPC id."
  type        = string
}

variable "vpc_cidr_block" {
  description = "VPC CIDR; the ALB only sends traffic to targets inside it."
  type        = string
}

variable "public_subnet_ids" {
  description = "Public subnets for the ALB (two AZs)."
  type        = list(string)
}

variable "certificate_arn" {
  description = "Validated ACM certificate ARN for the HTTPS listener."
  type        = string
}

variable "target_port" {
  description = "Container port the target group forwards to."
  type        = number
  default     = 8080
}

variable "health_check_path" {
  description = "Target group health check path."
  type        = string
  default     = "/readyz"
}

variable "deletion_protection" {
  description = "Enable ALB deletion protection."
  type        = bool
  default     = true
}
