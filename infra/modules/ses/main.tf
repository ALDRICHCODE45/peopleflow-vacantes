# Amazon SES v2 sending domain (design §12 T8, docs/decision-email-provider.md).
#
# - Domain identity for domain_name with Easy DKIM (RSA 2048): the three DKIM
#   CNAMEs go into the environment's Route 53 zone, so verification needs no
#   manual DNS step. SES verifies the domain once the CNAMEs resolve (minutes to
#   ~72 h); `aws sesv2 get-email-identity` reports DKIM SUCCESS.
# - Custom MAIL FROM mail.<domain_name> (MX to the regional SES feedback
#   endpoint + SPF TXT) so SPF aligns with the From domain for DMARC.
# - DMARC TXT _dmarc.<domain_name>, p=none (monitor only) with optional rua.
# - A configuration set (TLS required, reputation metrics, account-level
#   suppression of bounces/complaints) that is also the identity's default, with
#   an event destination publishing BOUNCE and COMPLAINT to an SNS topic.
#   Ingesting those events into the app's email_suppressions table is a later
#   task: today the topic has no subscriber (infra/README.md, SES section).
#
# Creating the identity sends nothing. New SES accounts are in the sandbox:
# they can only send to verified addresses until production access is
# requested (infra/README.md). The API switches to SES separately
# (enable_ses_sending in the environment root).

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

locals {
  mail_from_domain = "mail.${var.domain_name}"
  dmarc_value      = var.dmarc_rua_email == "" ? "v=DMARC1; p=none" : "v=DMARC1; p=none; rua=mailto:${var.dmarc_rua_email}"
}

# --- Configuration set and bounce/complaint events ----------------------------

resource "aws_sesv2_configuration_set" "this" {
  configuration_set_name = var.name

  delivery_options {
    tls_policy = "REQUIRE"
  }

  reputation_options {
    reputation_metrics_enabled = true
  }

  sending_options {
    sending_enabled = true
  }

  suppression_options {
    suppressed_reasons = ["BOUNCE", "COMPLAINT"]
  }
}

# Not encrypted with the AWS-managed aws/sns key: SES cannot publish to a topic
# encrypted with it (a customer-managed key with an SES grant would be needed).
# Events carry recipient addresses; only the account and SES may use the topic.
resource "aws_sns_topic" "events" {
  name = "${var.name}-ses-events"
}

data "aws_iam_policy_document" "events_topic" {
  statement {
    sid       = "AccountOwner"
    actions   = ["SNS:GetTopicAttributes", "SNS:SetTopicAttributes", "SNS:Subscribe", "SNS:ListSubscriptionsByTopic"]
    resources = [aws_sns_topic.events.arn]

    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"]
    }
  }

  statement {
    sid       = "SESEventPublishing"
    actions   = ["SNS:Publish"]
    resources = [aws_sns_topic.events.arn]

    principals {
      type        = "Service"
      identifiers = ["ses.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }

    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = [aws_sesv2_configuration_set.this.arn]
    }
  }
}

resource "aws_sns_topic_policy" "events" {
  arn    = aws_sns_topic.events.arn
  policy = data.aws_iam_policy_document.events_topic.json
}

resource "aws_sesv2_configuration_set_event_destination" "bounce_complaint" {
  configuration_set_name = aws_sesv2_configuration_set.this.configuration_set_name
  event_destination_name = "bounce-complaint-sns"

  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT"]

    sns_destination {
      topic_arn = aws_sns_topic.events.arn
    }
  }

  # SES checks it may publish when the destination is created.
  depends_on = [aws_sns_topic_policy.events]
}

# --- Domain identity, DKIM, MAIL FROM, DMARC ----------------------------------

resource "aws_sesv2_email_identity" "this" {
  email_identity         = var.domain_name
  configuration_set_name = aws_sesv2_configuration_set.this.configuration_set_name

  # Easy DKIM (no domain_signing_* keys): SES generates and rotates the keys.
  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }
}

# Easy DKIM always returns three tokens; count (not for_each) because the
# tokens are only known after the identity exists.
resource "aws_route53_record" "dkim" {
  count = 3

  zone_id = var.zone_id
  name    = "${aws_sesv2_email_identity.this.dkim_signing_attributes[0].tokens[count.index]}._domainkey.${var.domain_name}"
  type    = "CNAME"
  ttl     = 1800
  records = ["${aws_sesv2_email_identity.this.dkim_signing_attributes[0].tokens[count.index]}.dkim.amazonses.com"]
}

resource "aws_sesv2_email_identity_mail_from_attributes" "this" {
  email_identity         = aws_sesv2_email_identity.this.email_identity
  mail_from_domain       = local.mail_from_domain
  behavior_on_mx_failure = "USE_DEFAULT_VALUE"
}

resource "aws_route53_record" "mail_from_mx" {
  zone_id = var.zone_id
  name    = local.mail_from_domain
  type    = "MX"
  ttl     = 1800
  records = ["10 feedback-smtp.${data.aws_region.current.region}.amazonses.com"]
}

resource "aws_route53_record" "mail_from_spf" {
  zone_id = var.zone_id
  name    = local.mail_from_domain
  type    = "TXT"
  ttl     = 1800
  records = ["v=spf1 include:amazonses.com ~all"]
}

resource "aws_route53_record" "dmarc" {
  zone_id = var.zone_id
  name    = "_dmarc.${var.domain_name}"
  type    = "TXT"
  ttl     = 1800
  records = [local.dmarc_value]
}
