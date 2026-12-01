variable "name" {
  description = "Amplify app name."
  type        = string
}

variable "repository_url" {
  description = "GitHub repository HTTPS URL, e.g. https://github.com/<owner>/<repo>."
  type        = string
}

variable "github_access_token" {
  description = "GitHub token used once at app creation to install the Amplify GitHub App; may be empty afterwards."
  type        = string
  default     = ""
  sensitive   = true
}

variable "branch_name" {
  description = "Git branch deployed by this app."
  type        = string
  default     = "main"
}

variable "stage" {
  description = "Amplify branch stage (PRODUCTION, BETA, DEVELOPMENT, EXPERIMENTAL)."
  type        = string
  default     = "BETA"
}

variable "environment_variables" {
  description = "Non-secret app-level environment variables."
  type        = map(string)
  default     = {}
}

variable "domain_name" {
  description = "Environment domain (the custom subdomain hangs from it)."
  type        = string
}

variable "subdomain_prefix" {
  description = "Subdomain prefix for the frontend."
  type        = string
  default     = "app"
}

variable "enable_custom_domain" {
  description = "Associate <subdomain_prefix>.<domain_name> with the branch and publish its records in zone_id."
  type        = bool
  default     = true
}

variable "zone_id" {
  description = "Route 53 zone id for the custom domain records."
  type        = string
}

variable "manage_dns_records" {
  description = "Create the certificate-verification and subdomain CNAMEs in zone_id. Leave false when zone_id is a Route 53 zone in this account: Amplify creates and owns those records itself (a second copy fails with \"already exists\")."
  type        = bool
  default     = false
}
