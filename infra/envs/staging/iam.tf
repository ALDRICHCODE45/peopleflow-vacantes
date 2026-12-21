# ECS task roles. The bootstrap deploy role may pass exactly the two API roles
# below by name (infra/bootstrap/github_oidc.tf locals); keep names in sync.

data "aws_iam_policy_document" "ecs_tasks_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account_id]
    }
  }
}

# --- Execution role: image pull, logs, secret injection ----------------------

resource "aws_iam_role" "task_execution" {
  name               = "${local.name}-ecs-task-execution"
  description        = "ECS agent: pull images, write logs, inject secrets"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
}

resource "aws_iam_role_policy_attachment" "task_execution_managed" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "task_execution_secrets" {
  statement {
    sid     = "ReadInjectedSecrets"
    actions = ["secretsmanager:GetSecretValue"]
    resources = [
      aws_secretsmanager_secret.db_app.arn,
      aws_secretsmanager_secret.notifications_unsubscribe_keys.arn,
      aws_secretsmanager_secret.audit_proxy.arn,
    ]
  }
}

resource "aws_iam_role_policy" "task_execution_secrets" {
  name   = "inject-secrets"
  role   = aws_iam_role.task_execution.id
  policy = data.aws_iam_policy_document.task_execution_secrets.json
}

# --- API task role: application permissions ----------------------------------

resource "aws_iam_role" "task_api" {
  name               = "${local.name}-ecs-task-api"
  description        = "PeopleFlow API, migrate and purge jobs"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
}

data "aws_iam_policy_document" "task_api" {
  statement {
    sid     = "ListBuckets"
    actions = ["s3:ListBucket"]
    resources = [
      module.bucket_site_media.bucket_arn,
      module.bucket_documents.bucket_arn,
      module.bucket_cvs.bucket_arn,
    ]
  }

  # Site media direct uploads use the same actions: the presigned PUT is signed
  # by this role (s3:PutObject), completion is HeadObject/GetObject on pending/
  # (s3:GetObject), a PutObject of the validated bytes to the final media key
  # and DeleteObject of the pending key (no CopyObject).
  statement {
    sid     = "ObjectReadWrite"
    actions = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload"]
    resources = [
      "${module.bucket_site_media.bucket_arn}/*",
      "${module.bucket_documents.bucket_arn}/*",
      "${module.bucket_cvs.bucket_arn}/*",
    ]
  }
}

resource "aws_iam_role_policy" "task_api" {
  name   = "app"
  role   = aws_iam_role.task_api.id
  policy = data.aws_iam_policy_document.task_api.json
}

# SES sending (T8), only with enable_ses_sending: the API sends raw messages
# (SES v2 SendEmail, authorized as ses:SendEmail or ses:SendRawEmail) from the
# environment's domain identity through its configuration set — no other
# identity or configuration set.
data "aws_iam_policy_document" "task_api_ses" {
  statement {
    sid     = "SendFromTheDomainIdentity"
    actions = ["ses:SendEmail", "ses:SendRawEmail"]
    resources = [
      module.ses.identity_arn,
      module.ses.configuration_set_arn,
    ]
  }
}

resource "aws_iam_role_policy" "task_api_ses" {
  count = var.enable_ses_sending ? 1 : 0

  name   = "ses-send"
  role   = aws_iam_role.task_api.id
  policy = data.aws_iam_policy_document.task_api_ses.json
}
