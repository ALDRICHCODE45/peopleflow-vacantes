# Bootstrap root: applied once by the user with their own IAM credentials.
# State is LOCAL (terraform.tfstate in this folder, git-ignored) because this
# root creates the remote state bucket itself. Keep a copy of the state file in
# a safe place (or migrate it into the bucket later, see infra/README.md).
terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region              = var.aws_region
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      project      = "peopleflow"
      env          = "shared"
      "managed-by" = "terraform"
    }
  }
}
