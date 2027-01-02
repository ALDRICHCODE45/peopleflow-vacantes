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

variable "environment" {
  description = "Environment name (tag env and name prefix peopleflow-<environment>)."
  type        = string
  default     = "staging"
}

variable "parent_zone_name" {
  description = "Root public hosted zone owned by infra/bootstrap (root_domain_name, e.g. peopleflow.tech); domain_name is delegated from it."
  type        = string

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$", var.parent_zone_name))
    error_message = "parent_zone_name must be a lowercase domain name without a trailing dot, e.g. peopleflow.tech."
  }
}

variable "domain_name" {
  description = "Environment subzone (S5), e.g. staging.peopleflow.tech. api.<domain> → ALB, app.<domain> → Amplify."
  type        = string

  validation {
    condition     = endswith(var.domain_name, ".${var.parent_zone_name}") && can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$", var.domain_name))
    error_message = "domain_name must be a lowercase subdomain of parent_zone_name, e.g. staging.peopleflow.tech."
  }
}

variable "github_repository" {
  description = "GitHub repository as owner/repo (Amplify connection)."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "github_repository must look like owner/repo."
  }
}

# --- Network -----------------------------------------------------------------

variable "vpc_cidr" {
  description = "VPC CIDR block."
  type        = string
  default     = "10.40.0.0/16"
}

variable "availability_zones" {
  description = "Availability zones (two)."
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b"]
}

variable "egress_mode" {
  description = "Decision D1 (L20): public_subnets in staging, to save. Production must be nat_gateway, and its variable must have no default."
  type        = string
  default     = "public_subnets"

  validation {
    condition     = contains(["public_subnets", "nat_gateway"], var.egress_mode)
    error_message = "egress_mode must be public_subnets or nat_gateway."
  }
}

# --- API ---------------------------------------------------------------------

variable "api_image_tag" {
  description = "Image tag (git SHA) used by Terraform-registered task definition revisions. CD registers its own revisions."
  type        = string
  default     = "bootstrap"
}

variable "api_desired_count" {
  description = "API task count (0 until the first image, secret values and migrations exist)."
  type        = number
  default     = 2
}

variable "api_cpu" {
  description = "API task CPU units."
  type        = number
  default     = 256
}

variable "api_memory" {
  description = "API task memory in MiB."
  type        = number
  default     = 512
}

# --- Database ----------------------------------------------------------------

variable "db_instance_class" {
  description = "RDS instance class."
  type        = string
  default     = "db.t4g.micro"
}

variable "db_allocated_storage" {
  description = "RDS gp3 storage in GB."
  type        = number
  default     = 20
}

variable "db_multi_az" {
  description = "RDS Multi-AZ (staging false)."
  type        = bool
  default     = false
}

variable "db_backup_retention_days" {
  description = "RDS automated backup retention in days."
  type        = number
  default     = 7
}

variable "db_deletion_protection" {
  description = "RDS deletion protection."
  type        = bool
  default     = true
}

variable "db_app_username" {
  description = "Database role the API connects with (created by the db-admin task, not the master user)."
  type        = string
  default     = "peopleflow_app"
}

# --- Identity ----------------------------------------------------------------

variable "cognito_domain_prefix" {
  description = "Cognito prefix domain; must be unique within the region."
  type        = string
  default     = "peopleflow-staging"
}

variable "cognito_custom_domain_enabled" {
  description = "Custom OAuth domain auth.<domain_name> on the user pool (social providers redirect to https://auth.<domain_name>/oauth2/idpresponse). Also creates the placeholder A record on domain_name that Cognito requires. COGNITO_DOMAIN switches to it; redeploy the frontend. infra/README.md §9f."
  type        = bool
  default     = false
}

# --- Email (SES) ---------------------------------------------------------------

variable "enable_ses_sending" {
  description = "Switch the API to NOTIFICATIONS_MAILER=ses and grant its task role ses:SendEmail. Keep false on the apply that creates the SES identity; set true only after DKIM is verified and SES production access is granted (sandbox accounts can only send to verified addresses). infra/README.md, SES section."
  type        = bool
  default     = false
}

variable "client_submissions_enabled" {
  description = "Let recruiters send candidates to a client (CLIENT_SUBMISSIONS_ENABLED=on). Staging only, with invented candidates: production needs the published privacy notice, its recorded acceptance and a lawyer's review first. infra/README.md §9h."
  type        = bool
  default     = false
}

variable "cognito_email_via_ses" {
  description = "Send Cognito verification and password-reset emails through the SES identity (our domain, account quota) instead of Cognito's built-in sender (~50/day). Requires SES production access. infra/README.md §9e."
  type        = bool
  default     = false
}

variable "cognito_custom_message_enabled" {
  description = "Cognito custom message Lambda trigger (backend/cmd/custommessage): per-event Spanish emails with the brand design. Build the zip first (backend: make lambda-custommessage); false = Cognito's single code template. infra/README.md §9e."
  type        = bool
  default     = false
}

variable "cognito_pre_sign_up_enabled" {
  description = "Cognito PreSignUp Lambda trigger (backend/cmd/presignup): links a social sign-up to the existing native account when both emails are verified. Build the zip first (backend: make lambda-presignup); false = no trigger, the pool is unchanged. infra/README.md §9g."
  type        = bool
  default     = false
}

variable "cognito_link_providers" {
  description = "Identity provider names (as configured in the pool, canonical case) whose sign-ups the PreSignUp trigger may link (PRESIGNUP_LINK_PROVIDERS). Non-empty list; names non-empty, trimmed, unique case-insensitively, without underscores or commas, not Cognito (the binary's rules; an invalid list would start the function degraded). WARNING: allow-list a provider only when its mapped email_verified proves the user owns the email; multi-tenant Microsoft Entra email claims do not, so linking them would allow account takeover. infra/README.md §9g."
  type        = list(string)
  default     = ["Google"]

  validation {
    condition     = length(var.cognito_link_providers) > 0
    error_message = "cognito_link_providers must list at least one provider name."
  }

  # Mirrors accountlink.NewLinker (backend). Commas are rejected too: the
  # list is joined with "," into PRESIGNUP_LINK_PROVIDERS. try() turns a null
  # entry into a validation failure.
  validation {
    condition = alltrue([
      for p in var.cognito_link_providers : try(
        p != "" && p == trimspace(p) && length(regexall("[_,]", p)) == 0 && lower(p) != "cognito",
        false,
      )
    ])
    error_message = "cognito_link_providers names must be non-empty, without surrounding spaces, underscores or commas, and not Cognito."
  }

  validation {
    condition     = try(length(distinct([for p in var.cognito_link_providers : lower(p)])) == length(var.cognito_link_providers), false)
    error_message = "cognito_link_providers names must be unique (case-insensitively)."
  }
}

variable "notifications_email_max_per_second" {
  description = "Emails per second each API task may send (NOTIFICATIONS_EMAIL_MAX_PER_SECOND). Keep api_desired_count x this under the account's SES maximum send rate (14/s after production access)."
  type        = number
  default     = 5

  validation {
    condition     = var.notifications_email_max_per_second >= 1 && var.notifications_email_max_per_second == floor(var.notifications_email_max_per_second)
    error_message = "notifications_email_max_per_second must be a whole number >= 1."
  }
}

variable "notifications_email_postal_address" {
  description = "Company postal address shown in the legal footer of every email (NOTIFICATIONS_EMAIL_POSTAL_ADDRESS, max 200 characters). Empty keeps the backend placeholder; set it before enabling SES sending."
  type        = string
  default     = ""

  validation {
    condition     = length(var.notifications_email_postal_address) <= 200
    error_message = "notifications_email_postal_address must be at most 200 characters."
  }
}

variable "ses_dmarc_rua_email" {
  description = "Optional mailbox for DMARC aggregate reports of domain_name (empty = no rua tag)."
  type        = string
  default     = ""
}

# --- Frontend ----------------------------------------------------------------

variable "enable_amplify" {
  description = "Create the Amplify app with Terraform (needs amplify_github_access_token on the first apply)."
  type        = bool
  default     = false
}

variable "amplify_github_access_token" {
  description = "GitHub token used only when the Amplify app is created; pass via TF_VAR_amplify_github_access_token, never in tfvars."
  type        = string
  default     = ""
  sensitive   = true
}

# --- Static marketing site ------------------------------------------------------

variable "marketing_site_enabled" {
  description = "Static marketing site (Astro build of marketing/) at https://<domain_name>: private S3 bucket + CloudFront (OAC) and the apex A/AAAA aliases. The apex A record also satisfies Cognito's parent-domain check (replaces the placeholder). infra/README.md «Static marketing site»."
  type        = bool
  default     = true
}

variable "marketing_site_dns_enabled" {
  description = "Point the apex (and www) records at the marketing site's distribution. false = DNS rollback: the apex A returns to the placeholder Cognito needs and the AAAA/www records go away; bucket and distribution stay. Ignored when marketing_site_enabled = false."
  type        = bool
  default     = true
}

variable "marketing_site_www_enabled" {
  description = "Also serve www.<domain_name> (A/AAAA alias to the same distribution) and 301 it to https://<domain_name>. The wildcard certificate covers it."
  type        = bool
  default     = false
}

variable "marketing_site_content_security_policy" {
  description = "Content-Security-Policy of the marketing site. Empty uses the default in marketing_site.tf (self-hosted assets, inline Astro scripts/styles, https images). infra/README.md «Static marketing site», CSP."
  type        = string
  default     = ""
}

# --- Jobs and observability --------------------------------------------------

variable "jobs_schedule_timezone" {
  description = "IANA time zone for the daily purge schedules."
  type        = string
  default     = "UTC"
}

variable "log_retention_days" {
  description = "CloudWatch log retention (staging 14)."
  type        = number
  default     = 14
}

variable "alarm_email" {
  description = "E-mail that receives alarms (confirm the SNS subscription e-mail)."
  type        = string
  default     = ""
}
