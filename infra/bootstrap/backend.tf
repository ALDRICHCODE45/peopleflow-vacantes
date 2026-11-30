# Remote state for the bootstrap root itself, in the bucket this root created.
# First apply ran with LOCAL state (the bucket did not exist yet: the chicken
# and egg problem); afterwards the state was migrated here with
#   cp backend.hcl.example backend.hcl   # fill in the bucket name
#   terraform init -migrate-state -backend-config=backend.hcl
# The key lives outside envs/*, so the optional gha-ci-plan role cannot read it.
terraform {
  backend "s3" {
    use_lockfile = true
    encrypt      = true
  }
}
