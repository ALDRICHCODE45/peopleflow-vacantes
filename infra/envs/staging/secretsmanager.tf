# Secrets Manager containers (design §9). Terraform creates the secrets but
# never their values, so no secret material lands in state or in the repo.
# The user sets each value once with `aws secretsmanager put-secret-value`
# (infra/README.md). ECS tasks fail to start until the values exist.
#
# Why not generate them here: random_password would store the value in state,
# and write-only arguments (secret_string_wo + ephemeral resources) need
# Terraform >= 1.11; switch to them when the version floor moves.
#
# The DB master credentials are the RDS-managed secret (module.db).

resource "aws_secretsmanager_secret" "db_app" {
  name                    = "${local.name}/db-app"
  description             = "API database role: JSON {username, password, dsn}; dsn is DATABASE_URL"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret" "notifications_unsubscribe_keys" {
  name                    = "${local.name}/notifications-unsubscribe-keys"
  description             = "NOTIFICATIONS_UNSUBSCRIBE_KEYS: comma list of kid:base64key (>= 32 bytes each)"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret" "audit_proxy" {
  name                    = "${local.name}/audit-proxy-secret"
  description             = "AUDIT_PROXY_SECRET shared by the API and the Next.js BFF (>= 32 bytes)"
  recovery_window_in_days = 7
}

# Frontend-only; read by the user when setting Amplify branch variables.
resource "aws_secretsmanager_secret" "nextauth" {
  name                    = "${local.name}/nextauth-secret"
  description             = "NEXTAUTH_SECRET for the Amplify frontend"
  recovery_window_in_days = 7
}
