variable "aws_region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "aws_account_id" {
  description = "AWS account id; the provider refuses to run against any other account."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "aws_account_id must be a 12-digit AWS account id."
  }
}

variable "github_repository" {
  description = "GitHub repository allowed to assume the roles, as owner/repo."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "github_repository must look like owner/repo."
  }
}

variable "root_domain_name" {
  description = "Root domain whose public Route 53 hosted zone bootstrap owns (e.g. peopleflow.tech); environments delegate subzones from it."
  type        = string

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$", var.root_domain_name))
    error_message = "root_domain_name must be a lowercase domain name without a trailing dot, e.g. peopleflow.tech."
  }
}

variable "state_bucket_name" {
  description = "Terraform state bucket name; empty uses peopleflow-tfstate-<account id>."
  type        = string
  default     = ""
}

variable "create_oidc_provider" {
  description = "Create the GitHub OIDC provider; set false if the account already has one for token.actions.githubusercontent.com."
  type        = bool
  default     = true
}

variable "staging_name_prefix" {
  description = "Name prefix of the staging resources (must match infra/envs/staging: peopleflow-<environment>)."
  type        = string
  default     = "peopleflow-staging"
}

variable "staging_amplify_app_id" {
  description = "Staging Amplify app id for amplify:StartJob; \"*\" until the app exists (narrow it afterwards)."
  type        = string
  default     = "*"
}

variable "staging_marketing_distribution_id" {
  description = "Staging marketing site CloudFront distribution id (terraform output marketing_site_distribution_id in infra/envs/staging). Empty (default) = gha-deploy-staging gets no marketing site permissions; set it to grant s3 sync on the site bucket and invalidations on that distribution only."
  type        = string
  default     = ""

  validation {
    condition     = var.staging_marketing_distribution_id == "" || can(regex("^E[A-Z0-9]{4,}$", var.staging_marketing_distribution_id))
    error_message = "staging_marketing_distribution_id must be empty or a CloudFront distribution id (E...)."
  }
}

variable "create_ci_plan_role" {
  description = "Create gha-ci-plan (terraform plan in CI). Off by default: it can read the staging state, which contains the Cognito web client secret."
  type        = bool
  default     = false
}

variable "budget_monthly_usd" {
  description = "Monthly cost budget for the whole account, in USD."
  type        = number
  default     = 130

  validation {
    condition     = var.budget_monthly_usd > 0
    error_message = "budget_monthly_usd must be positive."
  }
}

variable "budget_alert_email" {
  description = "Email that receives the budget notifications."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_alert_email))
    error_message = "budget_alert_email must be an email address."
  }
}
