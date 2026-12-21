# Cognito custom message trigger (backend/cmd/custommessage): renders each
# account email (sign-up, resend, password reset, email change, invitation)
# with the notification design. Behind cognito_custom_message_enabled; with
# false nothing here exists and the pool has no lambda_config.
#
# Terraform owns the code: build the zip before plan (from backend/:
# make lambda-custommessage); a rebuilt zip changes source_code_hash and plan
# shows a code update. No CD deploy, so the GitHub deploy role is not widened.
# infra/README.md §9e.

locals {
  custom_message_zip_path = "${path.root}/../../../backend/bin/lambda/custommessage.zip"
}

module "custom_message" {
  source = "../../modules/lambda_function"
  count  = var.cognito_custom_message_enabled ? 1 : 0

  name               = "${local.name}-cognito-custom-message"
  description        = "Cognito custom message trigger: branded account emails"
  zip_path           = local.custom_message_zip_path
  memory_size        = 128
  timeout            = 5
  log_retention_days = var.log_retention_days

  # Names match backend/cmd/custommessage; same values as the API.
  environment = merge(
    {
      APP_ENV      = "production"
      APP_BASE_URL = local.app_url
    },
    var.notifications_email_postal_address != "" ? tomap({
      NOTIFICATIONS_EMAIL_POSTAL_ADDRESS = var.notifications_email_postal_address
    }) : tomap({}),
  )
}

# Only Cognito user pools of this account and region may invoke the function.
# source_arn is a pattern, not module.cognito.user_pool_arn, on purpose: the
# pool's lambda_config reads the function ARN through this resource (main.tf),
# so Terraform creates the permission before attaching the trigger and removes
# the trigger before deleting the permission. Referencing the pool ARN here
# would invert that order and let Cognito invoke the function without
# permission during apply, failing sign-up and password reset (S9).
resource "aws_lambda_permission" "cognito_custom_message" {
  count = var.cognito_custom_message_enabled ? 1 : 0

  statement_id   = "AllowCognitoCustomMessage"
  action         = "lambda:InvokeFunction"
  function_name  = module.custom_message[0].function_arn
  principal      = "cognito-idp.amazonaws.com"
  source_arn     = "arn:aws:cognito-idp:${var.aws_region}:${local.account_id}:userpool/*"
  source_account = local.account_id
}
