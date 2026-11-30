output "app_id" {
  description = "Amplify app id."
  value       = aws_amplify_app.this.id
}

output "app_arn" {
  description = "Amplify app ARN."
  value       = aws_amplify_app.this.arn
}

output "default_domain" {
  description = "Amplify default domain (<branch>.<app-id>.amplifyapp.com)."
  value       = "${aws_amplify_branch.main.branch_name}.${aws_amplify_app.this.default_domain}"
}
