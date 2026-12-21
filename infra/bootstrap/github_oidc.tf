# GitHub Actions OIDC (S4: no long-lived AWS keys in GitHub).
#
#   gha-ci-plan         opt-in (create_ci_plan_role), for a future
#                       `terraform plan` job; trusted for pull requests and
#                       pushes to main. ViewOnlyAccess plus the state objects;
#                       explicitly denied object reads on the app buckets.
#   gha-deploy-staging  deploy-staging.yml; trusted only for jobs running in
#                       the GitHub environment "staging".

resource "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 1 : 0

  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 0 : 1

  url = "https://token.actions.githubusercontent.com"
}

locals {
  oidc_provider_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : data.aws_iam_openid_connect_provider.github[0].arn

  plan_subjects = [
    "repo:${var.github_repository}:pull_request",
    "repo:${var.github_repository}:ref:refs/heads/main",
  ]
  deploy_subjects = ["repo:${var.github_repository}:environment:staging"]

  prefix = var.staging_name_prefix

  # Exact names created by infra/envs/staging (iam.tf, main.tf). Keep in sync.
  api_task_family         = "${local.prefix}-api"
  api_execution_role_name = "${local.prefix}-ecs-task-execution"
  api_task_role_name      = "${local.prefix}-ecs-task-api"

  # Static marketing site (infra/envs/staging/marketing_site.tf): bucket by
  # name convention, distribution by id (staging_marketing_distribution_id).
  marketing_site_bucket_arn = "arn:aws:s3:::${local.prefix}-marketing-site-${local.account_id}"
  marketing_site_deploy     = var.staging_marketing_distribution_id != ""
}

data "aws_iam_policy_document" "plan_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = local.plan_subjects
    }
  }
}

data "aws_iam_policy_document" "deploy_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = local.deploy_subjects
    }
  }
}

# --- gha-ci-plan ---------------------------------------------------------------

resource "aws_iam_role" "ci_plan" {
  count = var.create_ci_plan_role ? 1 : 0

  name                 = "gha-ci-plan"
  description          = "GitHub Actions: view-only terraform plan"
  assume_role_policy   = data.aws_iam_policy_document.plan_trust.json
  max_session_duration = 3600
}

# ViewOnlyAccess (metadata, no object/secret contents) instead of
# ReadOnlyAccess, which could read the CV/document buckets.
resource "aws_iam_role_policy_attachment" "ci_plan_viewonly" {
  count = var.create_ci_plan_role ? 1 : 0

  role       = aws_iam_role.ci_plan[0].name
  policy_arn = "arn:aws:iam::aws:policy/job-function/ViewOnlyAccess"
}

# The state still contains the Cognito web client secret (see README).
data "aws_iam_policy_document" "ci_plan_state" {
  statement {
    sid       = "StateList"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.state.arn]

    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["envs/*"]
    }
  }

  statement {
    sid       = "StateRead"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.state.arn}/envs/*/terraform.tfstate"]
  }

  # terraform plan takes the S3-native lock: it writes and deletes <key>.tflock.
  statement {
    sid       = "StateLockFiles"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.state.arn}/envs/*/terraform.tfstate.tflock"]
  }

  # Application data (CVs, documents, site media) is personal data.
  statement {
    sid       = "DenyAppObjectReads"
    effect    = "Deny"
    actions   = ["s3:GetObject", "s3:GetObjectVersion"]
    resources = ["arn:aws:s3:::${local.prefix}-*/*"]
  }
}

resource "aws_iam_role_policy" "ci_plan_state" {
  count = var.create_ci_plan_role ? 1 : 0

  name   = "terraform-state"
  role   = aws_iam_role.ci_plan[0].id
  policy = data.aws_iam_policy_document.ci_plan_state.json
}

# --- gha-deploy-staging --------------------------------------------------------

resource "aws_iam_role" "deploy_staging" {
  name                 = "gha-deploy-staging"
  description          = "GitHub Actions: deploy the API to staging (ECR, ECS, Amplify)"
  assume_role_policy   = data.aws_iam_policy_document.deploy_trust.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "deploy_staging" {
  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "EcrPushApi"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:GetDownloadUrlForLayer",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = ["arn:aws:ecr:${var.aws_region}:${local.account_id}:repository/${local.prefix}-api"]
  }

  # RegisterTaskDefinition and DescribeTaskDefinition do not support
  # resource-level permissions. A registered definition can only carry the two
  # API roles (PassTaskRoles) and only the API family can run (EcsRunTask), so
  # the db-admin family and its master-secret execution role stay out of reach.
  statement {
    sid       = "EcsTaskDefinitions"
    actions   = ["ecs:RegisterTaskDefinition", "ecs:DescribeTaskDefinition"]
    resources = ["*"]
  }

  statement {
    sid       = "EcsRunTask"
    actions   = ["ecs:RunTask"]
    resources = ["arn:aws:ecs:${var.aws_region}:${local.account_id}:task-definition/${local.api_task_family}:*"]

    condition {
      test     = "ArnEquals"
      variable = "ecs:cluster"
      values   = ["arn:aws:ecs:${var.aws_region}:${local.account_id}:cluster/${local.prefix}"]
    }
  }

  statement {
    sid       = "EcsService"
    actions   = ["ecs:UpdateService", "ecs:DescribeServices"]
    resources = ["arn:aws:ecs:${var.aws_region}:${local.account_id}:service/${local.prefix}/*"]
  }

  statement {
    sid       = "EcsTasks"
    actions   = ["ecs:DescribeTasks", "ecs:StopTask"]
    resources = ["arn:aws:ecs:${var.aws_region}:${local.account_id}:task/${local.prefix}/*"]
  }

  statement {
    sid       = "EcsTagOnCreate"
    actions   = ["ecs:TagResource"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "ecs:CreateAction"
      values   = ["RunTask", "RegisterTaskDefinition"]
    }
  }

  statement {
    sid     = "PassTaskRoles"
    actions = ["iam:PassRole"]
    resources = [
      "arn:aws:iam::${local.account_id}:role/${local.api_execution_role_name}",
      "arn:aws:iam::${local.account_id}:role/${local.api_task_role_name}",
    ]

    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }

  statement {
    sid     = "AmplifyBuild"
    actions = ["amplify:StartJob", "amplify:GetJob", "amplify:GetBranch"]
    resources = [
      "arn:aws:amplify:${var.aws_region}:${local.account_id}:apps/${var.staging_amplify_app_id}/branches/main",
      "arn:aws:amplify:${var.aws_region}:${local.account_id}:apps/${var.staging_amplify_app_id}/branches/main/jobs/*",
    ]
  }

  # Marketing site deploy: aws s3 sync --delete dist/ (list, put, delete; no
  # read of object contents) and a CloudFront invalidation (+ its status for
  # `aws cloudfront wait invalidation-completed`) on that distribution only.
  # Off until staging_marketing_distribution_id is set.
  dynamic "statement" {
    for_each = local.marketing_site_deploy ? [1] : []

    content {
      sid       = "MarketingSiteList"
      actions   = ["s3:ListBucket"]
      resources = [local.marketing_site_bucket_arn]
    }
  }

  dynamic "statement" {
    for_each = local.marketing_site_deploy ? [1] : []

    content {
      sid       = "MarketingSiteObjects"
      actions   = ["s3:PutObject", "s3:DeleteObject"]
      resources = ["${local.marketing_site_bucket_arn}/*"]
    }
  }

  dynamic "statement" {
    for_each = local.marketing_site_deploy ? [1] : []

    content {
      sid       = "MarketingSiteInvalidate"
      actions   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]
      resources = ["arn:aws:cloudfront::${local.account_id}:distribution/${var.staging_marketing_distribution_id}"]
    }
  }

  # No CloudWatch Logs read: deploy-staging.yml does not read logs.
}

resource "aws_iam_role_policy" "deploy_staging" {
  name   = "deploy-staging"
  role   = aws_iam_role.deploy_staging.id
  policy = data.aws_iam_policy_document.deploy_staging.json
}
