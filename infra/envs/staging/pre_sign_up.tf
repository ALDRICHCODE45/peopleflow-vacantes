# Cognito PreSignUp trigger (backend/cmd/presignup): links a federated
# (social) sign-up to the existing native account with the same email when
# both emails are verified (odd/tasks/social-idps.md S1-S3). Behind
# cognito_pre_sign_up_enabled; with false nothing here exists and the pool's
# lambda_config is unchanged.
#
# Terraform owns the code: build the zip before plan (from backend/:
# make lambda-presignup); a rebuilt zip changes source_code_hash and plan
# shows a code update. No CD deploy, so the GitHub deploy role is not widened.
# infra/README.md §9g.

locals {
  pre_sign_up_zip_path = "${path.root}/../../../backend/bin/lambda/presignup.zip"

  # User pools of this account and region. Not module.cognito.user_pool_arn:
  # the pool's lambda_config reads this function's ARN (main.tf), so a policy
  # or permission on the pool ARN would be a dependency cycle (and, for the
  # permission, invert the attach/detach order; see custom_message.tf).
  cognito_user_pools_arn_pattern = "arn:aws:cognito-idp:${var.aws_region}:${local.account_id}:userpool/*"
}

data "aws_iam_policy_document" "pre_sign_up" {
  count = var.cognito_pre_sign_up_enabled ? 1 : 0

  # Find the native user by email, then attach the provider identity to it.
  # Scoped to the account/region user pools (userpool/*) to avoid the cycle
  # above; staging has a single pool.
  statement {
    sid       = "LinkFederatedToNativeUser"
    actions   = ["cognito-idp:ListUsers", "cognito-idp:AdminLinkProviderForUser"]
    resources = [local.cognito_user_pools_arn_pattern]
  }
}

module "pre_sign_up" {
  source = "../../modules/lambda_function"
  count  = var.cognito_pre_sign_up_enabled ? 1 : 0

  name               = "${local.name}-cognito-pre-sign-up"
  description        = "Cognito PreSignUp trigger: links social sign-ups to verified native accounts"
  zip_path           = local.pre_sign_up_zip_path
  memory_size        = 128
  timeout            = 5
  log_retention_days = var.log_retention_days
  policy_json        = data.aws_iam_policy_document.pre_sign_up[0].json

  # Names match backend/cmd/presignup. Provider names are the pool's IdP names,
  # validated in variables.tf; list only providers whose email_verified proves
  # email ownership (not multi-tenant Microsoft Entra; README §9g).
  environment = {
    APP_ENV                  = "production"
    PRESIGNUP_LINK_PROVIDERS = join(",", var.cognito_link_providers)
  }
}

# Only Cognito user pools of this account and region may invoke the function.
# source_arn is a pattern on purpose, like custom_message.tf: the pool's
# lambda_config reads the function ARN through this resource (main.tf), so
# Terraform creates the permission before attaching the trigger and removes
# the trigger before deleting the permission.
resource "aws_lambda_permission" "cognito_pre_sign_up" {
  count = var.cognito_pre_sign_up_enabled ? 1 : 0

  statement_id   = "AllowCognitoPreSignUp"
  action         = "lambda:InvokeFunction"
  function_name  = module.pre_sign_up[0].function_arn
  principal      = "cognito-idp.amazonaws.com"
  source_arn     = local.cognito_user_pools_arn_pattern
  source_account = local.account_id
}
