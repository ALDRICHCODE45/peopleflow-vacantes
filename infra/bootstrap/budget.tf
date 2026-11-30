# Account-wide monthly cost budget (AWS Budgets is free for the first two
# budgets). Lives in bootstrap because it covers the whole account, not one
# environment. Emails: actual spend reaches 80 % of the limit, and the monthly
# forecast exceeds 100 %.
resource "aws_budgets_budget" "monthly" {
  name         = "peopleflow-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.budget_monthly_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_alert_email]
  }
}
