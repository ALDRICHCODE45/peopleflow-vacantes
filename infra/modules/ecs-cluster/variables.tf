variable "name" {
  description = "Cluster name, e.g. peopleflow-staging."
  type        = string
}

variable "container_insights" {
  description = "Container Insights setting: disabled, enabled or enhanced."
  type        = string
  default     = "disabled"

  validation {
    condition     = contains(["disabled", "enabled", "enhanced"], var.container_insights)
    error_message = "container_insights must be disabled, enabled or enhanced."
  }
}
