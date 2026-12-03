# Small Go Lambda function (provided.al2023, arm64) whose code Terraform owns:
# the zip is built before plan (e.g. backend: make lambda-custommessage) and
# source_code_hash makes a rebuilt zip a code update. No VPC, no extra
# permissions: the role may only write to the function's own log group.
#
# Invoke permissions (aws_lambda_permission) belong to the caller, which knows
# the principal and source ARN.

data "aws_caller_identity" "current" {}

locals {
  log_group_name = "/aws/lambda/${var.name}"
}

# Explicit log group (retention, deleted with the function) instead of the one
# Lambda would create on first invocation without retention.
resource "aws_cloudwatch_log_group" "this" {
  name              = local.log_group_name
  retention_in_days = var.log_retention_days
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "this" {
  name               = var.name
  description        = var.description
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

data "aws_iam_policy_document" "logs" {
  statement {
    sid       = "WriteOwnLogGroup"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.this.arn}:*"]
  }
}

resource "aws_iam_role_policy" "logs" {
  name   = "logs"
  role   = aws_iam_role.this.id
  policy = data.aws_iam_policy_document.logs.json
}

resource "aws_lambda_function" "this" {
  function_name = var.name
  description   = var.description
  role          = aws_iam_role.this.arn

  runtime       = "provided.al2023"
  architectures = ["arm64"]
  handler       = "bootstrap"
  memory_size   = var.memory_size
  timeout       = var.timeout

  filename         = var.zip_path
  source_code_hash = filebase64sha256(var.zip_path)

  dynamic "environment" {
    for_each = length(var.environment) > 0 ? [1] : []

    content {
      variables = var.environment
    }
  }

  # Lambda writes to /aws/lambda/<name> by default: the group above. The group
  # and the role policy must exist before the first invocation.
  depends_on = [aws_cloudwatch_log_group.this, aws_iam_role_policy.logs]
}
