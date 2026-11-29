variable "name" {
  description = "User pool name, e.g. peopleflow-staging."
  type        = string
}

variable "domain_prefix" {
  description = "Cognito prefix domain (<prefix>.auth.<region>.amazoncognito.com); must be unique in the region."
  type        = string
}

variable "app_url" {
  description = "Frontend origin, e.g. https://app.<domain>; callback/logout URLs derive from it."
  type        = string
}

variable "extra_callback_urls" {
  description = "Additional OAuth callback URLs (none by default)."
  type        = list(string)
  default     = []
}

variable "extra_logout_urls" {
  description = "Additional logout URLs (none by default)."
  type        = list(string)
  default     = []
}

variable "deletion_protection" {
  description = "Protect the user pool from deletion."
  type        = bool
  default     = true
}
