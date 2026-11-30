variable "name" {
  description = "Name prefix (peopleflow-<environment>); also the configuration set name."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9_-]{1,52}$", var.name))
    error_message = "name must be 1-52 letters, digits, underscores or hyphens (SES configuration set rule, leaving room for the -ses-events topic suffix)."
  }
}

variable "domain_name" {
  description = "Sending domain verified in SES, e.g. staging.peopleflow.tech (From: no-reply@<domain_name>)."
  type        = string

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$", var.domain_name))
    error_message = "domain_name must be a lowercase domain name without a trailing dot."
  }
}

variable "zone_id" {
  description = "Route 53 public hosted zone of domain_name (DKIM, MAIL FROM and DMARC records)."
  type        = string
}

variable "dmarc_rua_email" {
  description = "Optional mailbox for DMARC aggregate reports (rua). Empty = no rua tag. Reports to a mailbox outside domain_name need that domain's external-reporting authorization record."
  type        = string
  default     = ""

  validation {
    condition     = var.dmarc_rua_email == "" || can(regex("^[^@\\s;,!]+@[a-z0-9.-]+\\.[a-z]{2,63}$", var.dmarc_rua_email))
    error_message = "dmarc_rua_email must be empty or one plain email address."
  }
}
