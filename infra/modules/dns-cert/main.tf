# Route 53 public hosted zone for domain_name (S5: the domain is one variable)
# and a DNS-validated ACM certificate for domain_name and *.domain_name.
#
# The zone must be delegated (NS record in the parent zone) before certificate
# validation can finish. The caller creates that NS record from the
# name_servers output (infra/envs/staging/main.tf, aws_route53_record.delegation)
# in the same apply; the validation keeps polling until it resolves.

resource "aws_route53_zone" "this" {
  name    = var.domain_name
  comment = "PeopleFlow ${var.domain_name} (managed by Terraform)"
}

resource "aws_acm_certificate" "this" {
  domain_name               = var.domain_name
  subject_alternative_names = ["*.${var.domain_name}"]
  validation_method         = "DNS"
  key_algorithm             = "RSA_2048"

  lifecycle {
    create_before_destroy = true
  }
}

# Keyed by domain name (known at plan time). domain_name and *.domain_name share
# the same validation record, hence allow_overwrite.
resource "aws_route53_record" "validation" {
  for_each = {
    for o in aws_acm_certificate.this.domain_validation_options : o.domain_name => {
      name   = o.resource_record_name
      type   = o.resource_record_type
      record = o.resource_record_value
    }
  }

  zone_id         = aws_route53_zone.this.zone_id
  name            = each.value.name
  type            = each.value.type
  records         = [each.value.record]
  ttl             = 300
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "this" {
  certificate_arn         = aws_acm_certificate.this.arn
  validation_record_fqdns = [for r in aws_route53_record.validation : r.fqdn]

  timeouts {
    create = "60m"
  }
}
