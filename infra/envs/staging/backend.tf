# Remote state in the S3 bucket created by infra/bootstrap, with S3-native
# locking (use_lockfile, Terraform >= 1.10; no DynamoDB table).
# Bucket, key and region come from a backend config file:
#   cp backend.hcl.example backend.hcl   # fill in the bucket name
#   terraform init -backend-config=backend.hcl
terraform {
  backend "s3" {
    use_lockfile = true
    encrypt      = true
  }
}
