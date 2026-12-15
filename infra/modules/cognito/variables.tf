variable "name" {
  description = "User pool name, e.g. peopleflow-staging."
  type        = string
}

variable "domain_prefix" {
  description = "Cognito prefix domain (<prefix>.auth.<region>.amazoncognito.com); must be unique in the region."
  type        = string
}

variable "custom_domain" {
  description = "Custom OAuth domain, e.g. auth.staging.example.com. Empty = prefix domain only. Needs custom_domain_certificate_arn and an A record on the parent domain."
  type        = string
  default     = ""
}

variable "custom_domain_certificate_arn" {
  description = "ACM certificate ARN in us-east-1 covering custom_domain (required when custom_domain is set)."
  type        = string
  default     = ""

  validation {
    condition     = var.custom_domain_certificate_arn == "" || startswith(var.custom_domain_certificate_arn, "arn:aws:acm:us-east-1:")
    error_message = "Cognito custom domains only accept ACM certificates in us-east-1."
  }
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

variable "ses_identity_arn" {
  description = "Verified SES identity ARN Cognito sends from (DEVELOPER mode). Empty = Cognito's built-in sender."
  type        = string
  default     = ""
}

variable "email_from" {
  description = "From address of Cognito emails when sending through SES; must belong to ses_identity_arn."
  type        = string
  default     = ""

  validation {
    condition     = var.ses_identity_arn == "" || var.email_from != ""
    error_message = "email_from is required when ses_identity_arn is set."
  }
}

variable "ses_configuration_set" {
  description = "Optional SES configuration set for Cognito emails (bounce/complaint events)."
  type        = string
  default     = ""
}

variable "custom_message_lambda_arn" {
  description = "Custom message trigger Lambda ARN (per-event email copy and design). Empty = no custom_message trigger; Cognito uses verification_message_template. The caller grants cognito-idp.amazonaws.com invoke permission."
  type        = string
  default     = ""
}

variable "pre_sign_up_lambda_arn" {
  description = "PreSignUp trigger Lambda ARN (links a federated sign-up to the existing verified native account). Empty = no pre_sign_up trigger. The caller grants cognito-idp.amazonaws.com invoke permission and the function's cognito-idp:ListUsers/AdminLinkProviderForUser."
  type        = string
  default     = ""
}
