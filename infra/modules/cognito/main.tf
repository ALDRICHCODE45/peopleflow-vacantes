# Cognito user pool for one environment (design §1 Identity): a NEW pool per
# environment; the existing dev pool is never touched by Terraform.
#
# The confidential web client serves the Next.js BFF (NextAuth): OAuth code
# flow for the hosted/social path and USER_PASSWORD_AUTH for the embedded
# sign-in (docs/employer-cognito-auth.md). Callback and logout URLs derive from
# app_url. Note: the generated client secret is stored in Terraform state (the
# provider returns it); treat the state bucket as secret.

data "aws_region" "current" {}

locals {
  email_via_ses = var.ses_identity_arn != ""
}

resource "aws_cognito_user_pool" "this" {
  name                = var.name
  deletion_protection = var.deletion_protection ? "ACTIVE" : "INACTIVE"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  username_configuration {
    case_sensitive = false
  }

  password_policy {
    minimum_length                   = 12
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = false
    temporary_password_validity_days = 7
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  # With ses_identity_arn: Cognito sends through SES (account quota, our domain,
  # configuration set events) from email_from. Without it: Cognito's built-in
  # sender (about 50 emails a day). infra/README.md §9e.
  email_configuration {
    email_sending_account = local.email_via_ses ? "DEVELOPER" : "COGNITO_DEFAULT"
    source_arn            = local.email_via_ses ? var.ses_identity_arn : null
    from_email_address    = local.email_via_ses ? var.email_from : null
    configuration_set     = local.email_via_ses && var.ses_configuration_set != "" ? var.ses_configuration_set : null
  }

  # Lambda triggers; lambda_config updates the pool in place and exists only
  # when at least one trigger is set.
  # - custom_message (stage 2): per-event copy with the brand design. The
  #   Lambda returns the event unchanged on unknown triggers or errors, so
  #   Cognito falls back to the template below.
  # - pre_sign_up: links a federated sign-up to the existing verified native
  #   account (odd/tasks/social-idps.md S1-S3, infra/README.md §9g).
  dynamic "lambda_config" {
    for_each = var.custom_message_lambda_arn != "" || var.pre_sign_up_lambda_arn != "" ? [1] : []

    content {
      custom_message = var.custom_message_lambda_arn != "" ? var.custom_message_lambda_arn : null
      pre_sign_up    = var.pre_sign_up_lambda_arn != "" ? var.pre_sign_up_lambda_arn : null
    }
  }

  # One code template for sign-up, resend, password reset and email change
  # (Cognito limitation); per-event copy and design come from the custom
  # message trigger when custom_message_lambda_arn is set.
  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Tu código de verificación de PeopleFlow"
    email_message        = "Tu código de verificación es {####}."
  }

  admin_create_user_config {
    allow_admin_create_user_only = false
  }

  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  schema {
    name                = "email"
    attribute_data_type = "String"
    required            = true
    mutable             = true

    string_attribute_constraints {
      min_length = 3
      max_length = 254
    }
  }

  schema {
    name                = "name"
    attribute_data_type = "String"
    required            = false
    mutable             = true

    string_attribute_constraints {
      min_length = 0
      max_length = 256
    }
  }
}

resource "aws_cognito_user_pool_domain" "this" {
  domain       = var.domain_prefix
  user_pool_id = aws_cognito_user_pool.this.id
}

# Optional custom OAuth domain (e.g. auth.<domain>), next to the prefix domain:
# a user pool holds one of each, so the prefix keeps working while the frontend
# switches over. Identity providers redirect to <custom_domain>/oauth2/idpresponse.
# Cognito requires an ACM certificate in us-east-1 and an A record on the parent
# domain at creation time (the caller provides both).
resource "aws_cognito_user_pool_domain" "custom" {
  count = var.custom_domain != "" ? 1 : 0

  domain          = var.custom_domain
  certificate_arn = var.custom_domain_certificate_arn
  user_pool_id    = aws_cognito_user_pool.this.id
}

resource "aws_cognito_user_pool_client" "web" {
  name         = "${var.name}-web"
  user_pool_id = aws_cognito_user_pool.this.id

  generate_secret = true

  explicit_auth_flows = [
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]

  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile", "aws.cognito.signin.user.admin"]
  supported_identity_providers         = ["COGNITO"]

  callback_urls = concat(["${var.app_url}/api/auth/callback/cognito"], var.extra_callback_urls)
  logout_urls   = concat(["${var.app_url}/empresa/login", "${var.app_url}/candidato/login"], var.extra_logout_urls)

  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  access_token_validity  = 60
  id_token_validity      = 60
  refresh_token_validity = 30

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}
