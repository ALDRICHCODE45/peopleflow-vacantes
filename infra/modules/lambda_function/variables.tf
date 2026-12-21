variable "name" {
  description = "Function and IAM role name, e.g. peopleflow-staging-cognito-custom-message."
  type        = string
}

variable "description" {
  description = "Human description of the function (also used for the role)."
  type        = string
  default     = ""
}

variable "zip_path" {
  description = "Path to the deployment zip with a linux/arm64 bootstrap binary; must exist at plan time."
  type        = string
}

variable "memory_size" {
  description = "Memory in MB."
  type        = number
  default     = 128
}

variable "timeout" {
  description = "Timeout in seconds."
  type        = number
  default     = 5
}

variable "environment" {
  description = "Non-secret environment variables (stored in plain text in Lambda and Terraform state)."
  type        = map(string)
  default     = {}
}

variable "log_retention_days" {
  description = "Retention of the /aws/lambda/<name> log group (staging 14, production 90)."
  type        = number
  default     = 14
}

variable "policy_json" {
  description = "Optional IAM policy document (JSON) attached to the execution role as the inline policy \"extra\", for the AWS calls the function makes. Empty = logs only."
  type        = string
  default     = ""
}
