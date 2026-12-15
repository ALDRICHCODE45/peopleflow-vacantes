# Static marketing site at the environment apex (odd/tasks/static-marketing-site.md
# T7): the Astro build of marketing/ (dist/: /, /candidatos/, /talento/,
# /404.html, /_astro/*, og-image.png, favicons) in a private bucket behind
# CloudFront. The apps keep their subdomains (app., talento.).
#
# Deploy (GitHub Actions, gha-deploy-staging from infra/bootstrap): aws s3 sync
# to marketing_site_bucket_name + an invalidation on marketing_site_distribution_id.
# The bootstrap grants that only once staging_marketing_distribution_id is set
# there (infra/README.md «Static marketing site»).
#
# Bucket name convention (the bootstrap deploy role is scoped on it; keep in
# sync with infra/bootstrap/github_oidc.tf): peopleflow-<environment>-marketing-site-<account id>.

locals {
  marketing_site_www_domain = "www.${var.domain_name}"
  marketing_site_url        = "https://${var.domain_name}"

  # Apex (and www) records point at the distribution. marketing_site_dns_enabled
  # = false is the DNS rollback: the apex A goes back to the placeholder (Cognito
  # keeps its A record), the bucket and distribution stay.
  marketing_site_dns = var.marketing_site_enabled && var.marketing_site_dns_enabled

  # CSP for the Astro build (checked against marketing/dist on 2026-12-15):
  # - script-src 'unsafe-inline': the theme boot script (is:inline, before first
  #   paint) and Astro's inlined small module scripts (header panel, theme
  #   toggle, /talento reveal). Their hashes change with every code change, so
  #   pinning them here would couple each marketing release to a Terraform
  #   apply. Acceptable for a static, cookie-free site with no user input and
  #   no third-party script; tighten later with Astro's CSP hashes (README).
  # - style-src 'unsafe-inline': inline style attributes (CSS custom
  #   properties per element) and small inlined <style> blocks.
  # - img-src https: data: company logos of «Vacantes abiertas» are absolute
  #   https URLs on other hosts.
  # - Fonts, CSS, scripts and stills are self-hosted under /_astro/; the site
  #   makes no network calls (the jobs are fetched at build time).
  marketing_site_default_csp = join("; ", [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ])
}

module "marketing_site" {
  source = "../../modules/static-site"
  count  = var.marketing_site_enabled ? 1 : 0

  name             = "${local.name}-marketing"
  bucket_name      = "${local.name}-marketing-site-${local.account_id}"
  domain_name      = var.domain_name
  redirect_aliases = var.marketing_site_www_enabled ? [local.marketing_site_www_domain] : []

  # Existing wildcard certificate (domain_name + *.domain_name) in us-east-1.
  certificate_arn = module.dns.certificate_arn

  content_security_policy = var.marketing_site_content_security_policy != "" ? var.marketing_site_content_security_policy : local.marketing_site_default_csp
}

# The apex A alias is aws_route53_record.cognito_parent_a (main.tf): one record
# serves the site and satisfies Cognito's parent-domain check.
resource "aws_route53_record" "marketing_site_apex_aaaa" {
  count = local.marketing_site_dns ? 1 : 0

  zone_id = module.dns.zone_id
  name    = var.domain_name
  type    = "AAAA"

  alias {
    name                   = module.marketing_site[0].distribution_domain_name
    zone_id                = module.marketing_site[0].distribution_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "marketing_site_www" {
  for_each = local.marketing_site_dns && var.marketing_site_www_enabled ? toset(["A", "AAAA"]) : toset([])

  zone_id = module.dns.zone_id
  name    = local.marketing_site_www_domain
  type    = each.key

  alias {
    name                   = module.marketing_site[0].distribution_domain_name
    zone_id                = module.marketing_site[0].distribution_hosted_zone_id
    evaluate_target_health = false
  }
}
