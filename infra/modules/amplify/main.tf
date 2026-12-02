# Amplify Hosting for the Next.js frontend (design §1 Frontend).
#
# - Monorepo app root `frontend/`, SSR (WEB_COMPUTE), branch `main`.
# - Repository connection: the GitHub token is only used by Amplify at creation
#   time to install the Amplify GitHub App; it is ignored afterwards, so the
#   variable can go back to empty. If you prefer not to use a token, keep the
#   module disabled in the env root and follow the console steps in
#   infra/README.md.
# - Non-secret variables are managed here (app level). Secret variables
#   (NEXTAUTH_SECRET, COGNITO_CLIENT_SECRET, AUDIT_PROXY_SECRET) are set by the
#   user on the branch and Terraform ignores branch variables.
# - Next.js SSR on Amplify only sees variables written into .env.production at
#   build time, hence the build step below.

locals {
  build_spec = <<-YAML
    version: 1
    applications:
      - appRoot: frontend
        frontend:
          phases:
            preBuild:
              commands:
                - nvm install 22 && nvm use 22
                - npm i -g corepack@latest && corepack enable && corepack prepare pnpm@10.34.5 --activate
                - pnpm install --frozen-lockfile
            build:
              commands:
                - env | grep -E '^(PEOPLEFLOW_|NEXTAUTH_|COGNITO_|AUDIT_|AUTH_SOCIAL_)' >> .env.production || true
                # Node's default heap (~2 GB) runs out during `next build` type
                # checking; the Standard build host has 8 GB.
                - NODE_OPTIONS=--max-old-space-size=6144 pnpm build
          artifacts:
            baseDirectory: .next
            files:
              - '**/*'
          cache:
            paths:
              - node_modules/**/*
              - .next/cache/**/*
  YAML
}

resource "aws_amplify_app" "this" {
  name       = var.name
  repository = var.repository_url
  # Only needed for the creating apply; afterwards the variable is empty and the
  # provider rejects "" (length 1-4096), so pass null (ignore_changes keeps it).
  access_token = var.github_access_token != "" ? var.github_access_token : null
  platform     = "WEB_COMPUTE"
  build_spec   = local.build_spec

  enable_branch_auto_build    = true
  enable_branch_auto_deletion = false

  environment_variables = merge(var.environment_variables, {
    AMPLIFY_MONOREPO_APP_ROOT = "frontend"
  })

  lifecycle {
    # repository: reconnecting the repo (update-app --access-token, needed when
    # the Amplify GitHub App is installed after creation) stores it lowercased,
    # and changing it here would require a token again. Both are out-of-band.
    ignore_changes = [access_token, repository]
  }
}

resource "aws_amplify_branch" "main" {
  app_id            = aws_amplify_app.this.id
  branch_name       = var.branch_name
  stage             = var.stage
  framework         = "Next.js - SSR"
  enable_auto_build = true

  lifecycle {
    # Secret variables are set by the user on the branch (console/CLI).
    ignore_changes = [environment_variables]
  }
}

resource "aws_amplify_domain_association" "this" {
  count = var.enable_custom_domain ? 1 : 0

  app_id                = aws_amplify_app.this.id
  domain_name           = var.domain_name
  wait_for_verification = false

  sub_domain {
    branch_name = aws_amplify_branch.main.branch_name
    prefix      = var.subdomain_prefix
  }
}

# Amplify returns "<name> CNAME <value>" strings; publish them in Route 53.
resource "aws_route53_record" "certificate_verification" {
  count = var.enable_custom_domain && var.manage_dns_records ? 1 : 0

  zone_id = var.zone_id
  name    = split(" ", aws_amplify_domain_association.this[0].certificate_verification_dns_record)[0]
  type    = "CNAME"
  ttl     = 300
  records = [split(" ", aws_amplify_domain_association.this[0].certificate_verification_dns_record)[2]]
}

resource "aws_route53_record" "subdomain" {
  count = var.enable_custom_domain && var.manage_dns_records ? 1 : 0

  zone_id = var.zone_id
  name    = "${var.subdomain_prefix}.${var.domain_name}"
  type    = "CNAME"
  ttl     = 300
  records = [split(" ", one(aws_amplify_domain_association.this[0].sub_domain).dns_record)[2]]
}
