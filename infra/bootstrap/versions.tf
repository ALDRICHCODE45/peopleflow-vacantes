# Bootstrap root: applied once by the user with their own IAM credentials.
# Its first apply used local state because this root creates the remote state
# bucket itself; the state now lives in that bucket (see backend.tf).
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
