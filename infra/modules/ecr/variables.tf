variable "name" {
  description = "Repository name, e.g. peopleflow-staging-api."
  type        = string
}

variable "keep_images" {
  description = "Number of most recent images kept by the lifecycle policy."
  type        = number
  default     = 30
}
