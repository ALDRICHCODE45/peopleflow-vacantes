variable "identifier" {
  description = "DB instance identifier, e.g. peopleflow-staging."
  type        = string
}

variable "vpc_id" {
  description = "VPC id for the DB security group."
  type        = string
}

variable "subnet_ids" {
  description = "Private subnet ids for the DB subnet group (two AZs)."
  type        = list(string)
}

variable "allowed_security_group_ids" {
  description = "Security groups allowed to reach PostgreSQL on 5432 (ECS tasks)."
  type        = list(string)
}

variable "engine_version" {
  description = "PostgreSQL major version; minor versions are upgraded automatically."
  type        = string
  default     = "16"
}

variable "instance_class" {
  description = "Instance class (staging db.t4g.micro, design §2)."
  type        = string
  default     = "db.t4g.micro"
}

variable "allocated_storage" {
  description = "Initial gp3 storage in GB."
  type        = number
  default     = 20
}

variable "max_allocated_storage" {
  description = "Storage autoscaling ceiling in GB."
  type        = number
  default     = 50
}

variable "db_name" {
  description = "Initial database name."
  type        = string
  default     = "peopleflow"
}

variable "master_username" {
  description = "Master user name (password managed by RDS in Secrets Manager)."
  type        = string
  default     = "pfadmin"
}

variable "multi_az" {
  description = "Multi-AZ deployment (staging false, production true)."
  type        = bool
  default     = false
}

variable "backup_retention_days" {
  description = "Automated backup retention in days (PITR window)."
  type        = number
  default     = 7
}

variable "deletion_protection" {
  description = "Protect the instance from deletion."
  type        = bool
  default     = true
}
