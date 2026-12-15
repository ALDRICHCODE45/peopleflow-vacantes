# Static website: private S3 bucket (modules/s3-bucket: SSE-S3, versioning,
# TLS-only, public access blocked) behind a CloudFront distribution that reads
# it through Origin Access Control (SigV4). Only that distribution may read the
# objects (bucket policy on AWS:SourceArn); nothing is public on S3.
#
# - Viewer-request CloudFront Function: www → apex 301 (when redirect hosts are
#   given) and directory index rewrite (/candidatos → /candidatos/index.html).
# - Missing keys: S3 answers 403 (CloudFront may not list the bucket), both 403
#   and 404 become /404.html with status 404.
# - Caching: HTML and other un-fingerprinted files short (html_*_ttl, the
#   deploy invalidates on every release); /_astro/* content-hashed, one year.
# - Security headers on every response (HSTS, nosniff, DENY, referrer policy,
#   CSP, permissions policy); no cookies, query strings or headers forwarded.
#
# The certificate is not created here: pass an ACM certificate in us-east-1
# covering every alias. DNS records are the caller's (alias A/AAAA to
# distribution_domain_name / distribution_hosted_zone_id).

locals {
  all_aliases = concat([var.domain_name], var.redirect_aliases)

  # The S3 origin id inside the distribution (any stable string).
  origin_id = "s3-${var.name}"

  # Long-lived cache for content-hashed build assets (CloudFront max 1 year).
  immutable_ttl = 31536000

  response_header_policies = {
    site   = null
    assets = "public, max-age=${local.immutable_ttl}, immutable"
  }
}

module "bucket" {
  source = "../s3-bucket"

  name = var.bucket_name

  # Old builds are kept as noncurrent versions for this long (manual rollback).
  noncurrent_version_expiration_days = var.noncurrent_version_expiration_days

  policy_documents = [data.aws_iam_policy_document.cloudfront_read.json]
}

data "aws_iam_policy_document" "cloudfront_read" {
  statement {
    sid       = "CloudFrontOacRead"
    actions   = ["s3:GetObject"]
    resources = ["${module.bucket.bucket_arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.this.arn]
    }
  }
}

resource "aws_cloudfront_origin_access_control" "this" {
  name                              = var.name
  description                       = "S3 origin ${var.bucket_name}"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "viewer_request" {
  name    = "${var.name}-viewer-request"
  runtime = "cloudfront-js-2.0"
  comment = "www to apex redirect and directory index rewrite"
  publish = true
  code = templatefile("${path.module}/viewer_request.js.tftpl", {
    apex_host      = var.domain_name
    redirect_hosts = var.redirect_aliases
  })
}

# HTML, favicons, og-image: short edge TTL, honouring a shorter/longer
# s-maxage/max-age from the object's Cache-Control (set by the deploy).
resource "aws_cloudfront_cache_policy" "html" {
  name        = "${var.name}-html"
  comment     = "Static site pages: short TTL, no cookies/headers/query in the key"
  min_ttl     = 0
  default_ttl = var.html_default_ttl
  max_ttl     = var.html_max_ttl

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_gzip   = true
    enable_accept_encoding_brotli = true

    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

# /_astro/*: file names carry a content hash, so one year regardless of the
# object's Cache-Control.
resource "aws_cloudfront_cache_policy" "immutable" {
  name        = "${var.name}-immutable"
  comment     = "Content-hashed build assets: one year"
  min_ttl     = local.immutable_ttl
  default_ttl = local.immutable_ttl
  max_ttl     = local.immutable_ttl

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_gzip   = true
    enable_accept_encoding_brotli = true

    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

# Same security headers on both behaviors; the assets policy also adds a
# browser Cache-Control when the object has none (origin value wins).
resource "aws_cloudfront_response_headers_policy" "this" {
  for_each = local.response_header_policies

  name    = "${var.name}-${each.key}"
  comment = "Security headers (${each.key})"

  security_headers_config {
    strict_transport_security {
      access_control_max_age_sec = var.hsts_max_age_seconds
      include_subdomains         = var.hsts_include_subdomains
      preload                    = false
      override                   = true
    }

    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "DENY"
      override     = true
    }

    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }

    content_security_policy {
      content_security_policy = var.content_security_policy
      override                = true
    }
  }

  custom_headers_config {
    items {
      header   = "Permissions-Policy"
      value    = var.permissions_policy
      override = true
    }

    dynamic "items" {
      for_each = each.value == null ? [] : [each.value]

      content {
        header   = "Cache-Control"
        value    = items.value
        override = false
      }
    }
  }
}

resource "aws_cloudfront_distribution" "this" {
  enabled             = true
  comment             = var.name
  aliases             = local.all_aliases
  default_root_object = "index.html"
  http_version        = "http2and3"
  is_ipv6_enabled     = true
  price_class         = var.price_class

  origin {
    origin_id                = local.origin_id
    domain_name              = module.bucket.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.this.id
  }

  default_cache_behavior {
    target_origin_id           = local.origin_id
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = aws_cloudfront_cache_policy.html.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.this["site"].id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.viewer_request.arn
    }
  }

  # The function also runs here so www requests for assets redirect too; the
  # index rewrite never applies (every asset path has an extension).
  ordered_cache_behavior {
    path_pattern               = var.immutable_path_pattern
    target_origin_id           = local.origin_id
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = aws_cloudfront_cache_policy.immutable.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.this["assets"].id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.viewer_request.arn
    }
  }

  # Missing objects: S3 returns 403 to CloudFront (no s3:ListBucket), 404 kept
  # for completeness. Short error caching so a fresh deploy shows up quickly.
  dynamic "custom_error_response" {
    for_each = [403, 404]

    content {
      error_code            = custom_error_response.value
      response_code         = 404
      response_page_path    = var.not_found_page_path
      error_caching_min_ttl = var.error_caching_min_ttl
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = var.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}
