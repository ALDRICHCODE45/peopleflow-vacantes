# PeopleFlow infrastructure (Terraform)

Design and decisions: `odd/tasks/aws-phase-design.md`. Costs: §3 there (staging ≈ USD 79/mo with
`egress_mode = "public_subnets"`, ≈ USD 109/mo with `nat_gateway`).

Agents only write and validate this code offline. **You** run every command below, with your own AWS
credentials (`AWS_PROFILE`), from the repository root unless a `cd` says otherwise.

| Root | What it does | State |
|---|---|---|
| `bootstrap/` | State bucket (versioned, SSE, S3-native locking), GitHub OIDC provider, role `gha-deploy-staging`, optional `gha-ci-plan` (`create_ci_plan_role`, off by default), root Route 53 zone `peopleflow.tech` (`prevent_destroy`) | **Local** `bootstrap/terraform.tfstate` (git-ignored; keep a private copy) |
| `envs/staging/` | VPC, ALB + ACM, Route 53 subzone `staging.peopleflow.tech` (delegated from the root zone automatically), ECS Fargate API, scheduled purges, RDS, S3, Cognito, Amplify, alarms, SES domain identity (§9), static marketing site on S3 + CloudFront at the apex (§12) | S3 `envs/staging/terraform.tfstate` |
| `modules/` | Shared modules; production will be another root under `envs/` calling them | — |

Key variables: `root_domain_name` (bootstrap, `peopleflow.tech`), `parent_zone_name` + `domain_name`
(staging, `peopleflow.tech` + `staging.peopleflow.tech` → `app.staging.peopleflow.tech`,
`api.staging.peopleflow.tech`), `egress_mode` (D1, L20: `public_subnets` for staging, to save; **production must be `nat_gateway`**. Moving from one to the other: `docs/aws/runbooks.md`, «Quitar el NAT de staging»).
Names follow `peopleflow-<env>-*`; the bootstrap deploy role is scoped to that convention.

Prerequisites: Terraform >= 1.10, AWS CLI v2, `jq`, `openssl`, Docker with buildx.

## 1. Bootstrap (once)

```sh
cd infra/bootstrap
cp terraform.tfvars.example terraform.tfvars      # account id, owner/repo, root_domain_name
terraform init
terraform plan -out=bootstrap.tfplan
terraform apply bootstrap.tfplan
terraform output                                  # state_bucket_name, deploy_staging_role_arn
terraform output root_zone_name_servers           # (a) the 4 Route 53 NS for the registrar
cd ../..
```

If the account already has a GitHub OIDC provider, set `create_oidc_provider = false`.

**(a)** This apply creates the long-lived public hosted zone `peopleflow.tech` (`root_domain_name`)
with `prevent_destroy`; it never goes away with an environment. Nothing resolves through it yet: the
registrar still points at Cloudflare until step 2c.

## 2. Domain and DNS: move `peopleflow.tech` to Route 53 (once)

Layout: the root zone `peopleflow.tech` belongs to `bootstrap/`; each environment owns a subzone
(`staging.peopleflow.tech`) that its own apply delegates from the root zone with an NS record.
Production will later use the root zone directly.

### 2b. BEFORE touching the registrar: recreate the records that must survive

Today the authoritative DNS for `peopleflow.tech` is Cloudflare. The moment the registrar points to
Route 53, **only what exists in the Route 53 root zone resolves**; any Cloudflare record not copied
disappears (web, mail, verification TXT records, etc.).

Inventory taken 2026-11-29 from Cloudflare (17 records). **Nothing needs to be recreated in Route 53.**

| Name | Type | Value | Keep? | Notes |
|---|---|---|---|---|
| `peopleflow.tech` | A | VPS (proxied) | No | Old internal app; it moved to `app.trustpeople.company`. |
| `www` | CNAME | `peopleflow.tech` (proxied) | No | Same as above. |
| `server` | A | VPS (proxied) | No | Dokploy panel; moved to `server.trustpeople.company` before the switch. |
| `peopleflow.tech` | CAA ×14 | letsencrypt, pki.goog, digicert, … | **No** | Added by Cloudflare for its own certificates. They omit `amazon.com`, so copying them would block ACM. |
| `peopleflow.tech` | NS ×2 | `ns1/ns2.dns-parking.com` | No | Hostinger parking leftovers. |

No MX/TXT records (no mail on this domain) and no DNSSEC (no DS record at the registrar).

Notes while copying:

- Cloudflare **proxied** records (orange cloud) resolve to Cloudflare IPs; in Route 53 use the real
  origin value (or decide the service stays behind Cloudflare and keep a CNAME to it).
- Copy mail records exactly (MX, SPF `TXT`, DKIM, DMARC `_dmarc`) or mail delivery breaks.
- Do not copy NS/SOA of the apex (Route 53 manages its own), and do not create a `staging` record
  in the root zone: staging's apply creates that NS delegation.
- If DNSSEC is enabled for the domain (DS record at Hostinger, signed by Cloudflare), remove the DS
  record at the registrar and wait for its TTL **before** step 2c, or the domain stops resolving.

Create the records in the root zone (`terraform -chdir=infra/bootstrap output -raw root_zone_id`),
by console or `aws route53 change-resource-record-sets`, and compare each one against Cloudflare:

```sh
NS1=$(terraform -chdir=infra/bootstrap output -json root_zone_name_servers | jq -r '.[0]')
dig <name> <type> @"$NS1" +short      # Route 53 answer, before the switch
dig <name> <type> +short               # current public answer (Cloudflare)
```

### 2c. Replace the name servers at Hostinger

In Hostinger (registrar) → domain `peopleflow.tech` → *Nameservers* → custom name servers: replace
the Cloudflare name servers with the four values of `root_zone_name_servers` (without trailing dot).
The change propagates within minutes to ~48 h (the `.tech` NS TTL).

### 2d. Verify the delegation

```sh
dig NS peopleflow.tech +short                   # must list the 4 awsdns name servers
dig NS peopleflow.tech @"$NS1" +short           # Route 53 answers authoritatively for the zone
```

Do not continue to step 3 until the public answer (first command) shows only the Route 53 name
servers: the staging certificate validation resolves through this delegation.

## 3. Staging: full apply (API at 0 tasks)

```sh
cd infra/envs/staging
cp backend.hcl.example backend.hcl                # bucket = state_bucket_name from step 1
cp staging.tfvars.example staging.tfvars          # account id, owner/repo, parent_zone_name, domain_name, alarm_email
terraform init -backend-config=backend.hcl
```

Keep `api_desired_count = 0` in `staging.tfvars` for now.

```sh
terraform plan -var-file=staging.tfvars -out=staging.tfplan
terraform apply staging.tfplan
```

**(e)** This apply creates the subzone `staging.peopleflow.tech`, writes its NS delegation into the
root zone (`aws_route53_record.delegation`, TTL 300) and validates the ACM certificate for
`staging.peopleflow.tech` + `*.staging.peopleflow.tech` (covers `app.` and `api.`) in the same run.
No `-target` step and no manual delegation are needed anymore: both zones are in the same account,
so Terraform creates the NS record itself and `aws_acm_certificate_validation` keeps polling until
the validation record resolves. If the apply times out on the certificate validation, step 2d was
not complete; fix the delegation and re-run the apply. Check afterwards (informational,
`terraform output name_servers`):

```sh
dig NS staging.peopleflow.tech +short
```

Confirm the SNS subscription e-mail sent to `alarm_email`. Until step 6 the nightly purges fail
(no image yet) and the failed-task rule e-mails you; that is expected.

## 4. Secret values (once; never stored in Terraform state)

```sh
S() { terraform output -json secret_arns | jq -r ".$1"; }

printf 'k1:%s' "$(openssl rand -base64 32)" | aws secretsmanager put-secret-value \
  --secret-id "$(S notifications_unsubscribe_keys)" --secret-string file:///dev/stdin
openssl rand -hex 32 | tr -d '\n' | aws secretsmanager put-secret-value \
  --secret-id "$(S audit_proxy)" --secret-string file:///dev/stdin
openssl rand -base64 32 | tr -d '\n' | aws secretsmanager put-secret-value \
  --secret-id "$(S nextauth)" --secret-string file:///dev/stdin
```

### Database role and DSN

The API reads one DSN from `DATABASE_URL`. The RDS-managed master secret only holds JSON
username/password and RDS rotates it, so the API uses its own role (`peopleflow_app`, database owner)
whose **composed DSN** you store once in the `db-app` secret. The password is generated locally and
goes straight to Secrets Manager:

```sh
PW=$(openssl rand -hex 32)
jq -n --arg u "$(terraform output -raw db_app_username)" --arg pw "$PW" \
      --arg dsn "$(terraform output -raw db_app_dsn_template)" \
      '{username: $u, password: $pw, dsn: ($dsn | sub("PASSWORD"; $pw))}' \
  | aws secretsmanager put-secret-value --secret-id "$(S db_app)" --secret-string file:///dev/stdin
unset PW
```

Create the role with the one-off `db-admin` task (psql, reads the master and db-app secrets from its
environment; idempotent, re-run it after changing the password):

```sh
CLUSTER=$(terraform output -raw ecs_cluster_name)
TASK=$(eval "$(terraform output -raw db_admin_command)")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" --query 'tasks[0].containers[0].exitCode'   # 0
```

Logs: CloudWatch `/peopleflow/staging/jobs`, stream prefix `db-admin`.

## 5. First image

```sh
SHA=$(git rev-parse HEAD)
REPO=$(terraform output -raw ecr_repository_url)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
docker buildx build --platform linux/arm64 -t "$REPO:$SHA" --push ../../../backend
```

Set `api_image_tag = "<SHA>"` in `staging.tfvars` (still `api_desired_count = 0`), then
`terraform apply -var-file=staging.tfvars`.

## 6. First migration, then start the API

```sh
CLUSTER=$(terraform output -raw ecs_cluster_name)
TASK=$(eval "$(terraform output -raw migrate_command)")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" --query 'tasks[0].containers[0].exitCode'   # 0
```

### 6b. Load the geo catalog

Migrations create the geo tables empty; countries, MX states, municipalities and postal codes come
from the CSVs in `backend/db/geo/`, baked into the image under `/app/db/geo` (images built before
`/app/geoimport` existed cannot run this step: deploy a newer image first). Without it
`/v2/geo/countries` returns `{"items":[]}` and the UI shows «No pudimos cargar estados».

```sh
TASK=$(eval "$(terraform output -raw geo_import_command)")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" --query 'tasks[0].containers[0].exitCode'   # 0
curl -fsS "$(terraform output -raw api_url)/v2/geo/countries/MX/states"   # 32 states (once the API runs)
```

Logs: CloudWatch `/peopleflow/staging/api` (API task definition), line `imported countries=249 states=32 municipalities=2478 ...`.
Re-run it whenever `backend/db/geo` changes (after that image is deployed). It is idempotent: one
transaction, upserts, never deletes, and appends a history row per source. If a refresh drops
previously imported codes it refuses with exit 1 (`orphan check refused import`); review the codes
before re-running with `-allow-orphans` (old codes are retained, never deleted).

The ECS service ignores `task_definition` changes (CD owns which revision runs), so it still points
at the first revision (`:bootstrap`, an image that never existed). Point it at the latest revision and
start it in one call, then record the count in `staging.tfvars` so Terraform does not scale it back:

```sh
aws ecs update-service --cluster "$CLUSTER" --service api \
  --task-definition "$(terraform output -raw ecs_task_family)" --desired-count 2 \
  --query 'service.taskDefinition' --output text
aws ecs wait services-stable --cluster "$CLUSTER" --services api
curl -fsS "$(terraform output -raw api_url)/readyz"
```

Then set `api_desired_count = 2` in `staging.tfvars`; `terraform plan -var-file=staging.tfvars` must
report no changes.

## 7. CD (GitHub Actions)

Create the GitHub environment `staging` (repo *Settings → Environments*) and protect it:

- **Deployment branches and tags: Selected branches → `main` only.** Required: the deploy role trusts
  the OIDC subject `repo:<owner>/<repo>:environment:staging`, so any job that may enter this
  environment can assume `gha-deploy-staging`; the branch rule is what limits that to `main`.
- **Required reviewers** (recommended) so each deploy waits for a human approval.

Then add the variables from
`terraform output -json github_environment_variables` plus `AWS_DEPLOY_ROLE_ARN`
(`terraform -chdir=../../bootstrap output -raw deploy_staging_role_arn`). From then on
`deploy-staging.yml` builds, registers revisions, migrates and deploys. After changing `egress_mode`, set `ECS_SUBNETS` and
`ECS_ASSIGN_PUBLIC_IP` again: the migration task uses them. When you change task settings
in Terraform, first set `api_image_tag` to the SHA currently deployed (Terraform registers its own
revision with that image; the service ignores task-definition drift).

## 8. Frontend (Amplify)

Option A (Terraform). The order is mandatory (Amplify guide "Setting up the Amplify GitHub App for
CloudFormation, CLI, and SDK deployments"):

1. **Install the Amplify GitHub App first**: `https://github.com/apps/aws-amplify-us-east-1/installations/new`
   → your account → *Only select repositories* → this repo → *Install*. The redirect back to the AWS
   console may show "Bad request"; the installation itself succeeded if GitHub → Settings → Applications →
   Installed GitHub Apps lists it with this repo.
2. Create a **classic** personal access token with **only `admin:repo_hook`**, shortest expiry.
3. Set `enable_amplify = true` in `staging.tfvars` and apply with the token (below), then revoke it.

If the app is created before step 1, Amplify falls back to SSH deploy-key cloning and every build fails
with `Permission denied (publickey)` / "Unable to clone repository". `update-app --access-token` does not
migrate it (migration is console-only); recreate it instead, after step 1:
`terraform apply -var-file=staging.tfvars -replace='module.amplify[0].aws_amplify_app.this'` (new app id:
set the branch secrets again and narrow `staging_amplify_app_id` in bootstrap). Amplify creates its own
Route 53 records in a same-account zone, so the module does not (`manage_dns_records = false`).

```sh
export TF_VAR_amplify_github_access_token=<token>   # only for this apply; revoke afterwards
terraform apply -var-file=staging.tfvars
unset TF_VAR_amplify_github_access_token
```

Option B (console, no token): Amplify → *Create new app* → GitHub → this repo, branch `main`,
monorepo root `frontend`, and the variables from `terraform output amplify_environment_variables`
(also add `AMPLIFY_MONOREPO_APP_ROOT=frontend`); map `app.<domain_name>` under *Custom domains*.
Keep `enable_amplify = false` in that case.

Before the first build counts: the frontend validates `NEXTAUTH_SECRET` and `COGNITO_CLIENT_SECRET` when its
modules load, so a build that starts before the secret branch variables exist fails with
`NEXTAUTH_SECRET: must be a non-empty string`; set them (below) and `start-job` again. Test login only on
`https://app.<domain_name>` once the custom domain shows *Available*: the `*.amplifyapp.com` URL is not a
registered Cognito callback.

Either way, set the secret branch variables (`S` is the helper from step 4) (Terraform ignores branch variables), then rebuild:

```sh
APP_ID=<amplify app id>
G() { aws secretsmanager get-secret-value --secret-id "$(S "$1")" --query SecretString --output text; }
aws amplify update-branch --app-id "$APP_ID" --branch-name main --environment-variables \
  "NEXTAUTH_SECRET=$(G nextauth),AUDIT_PROXY_SECRET=$(G audit_proxy),COGNITO_CLIENT_SECRET=$(terraform output -raw cognito_web_client_secret)" > /dev/null
aws amplify start-job --app-id "$APP_ID" --branch-name main --job-type RELEASE
```

Finally set `staging_amplify_app_id = "<APP_ID>"` in `bootstrap/terraform.tfvars` and re-apply the
bootstrap so `gha-deploy-staging` can only start jobs on that app.

## 9. Email (SES)

The API sends notification email through Amazon SES v2 (`NOTIFICATIONS_MAILER=ses`,
`backend/docs/notifications-mailer.md`). `envs/staging` always creates the SES side
(`modules/ses`): the domain identity `staging.peopleflow.tech` with Easy DKIM (3 CNAMEs in the
subzone), custom MAIL FROM `mail.staging.peopleflow.tech` (MX + SPF), DMARC
`_dmarc.staging.peopleflow.tech` (`p=none`; optional `ses_dmarc_rua_email`), the configuration set
`peopleflow-staging` (TLS required, account suppression of bounces/complaints) and the SNS topic
`peopleflow-staging-ses-events` with its BOUNCE/COMPLAINT events. Sender: `PeopleFlow
<no-reply@staging.peopleflow.tech>`.

**Why two applies (`enable_ses_sending`, default `false`)**: a new SES account is in the **sandbox**: it
can only send to verified addresses (and at most 200 emails/day, 1/s), so real candidates and companies
would bounce at SES and every delivery would end failed. The identity is also unusable until DKIM is
verified. So the first apply only creates the identity; the API stays on the `log` mailer. Only after
DKIM is verified and AWS grants production access does `enable_ses_sending = true` switch the API to
`ses` and grant its task role `ses:SendEmail`/`ses:SendRawEmail` (scoped to the identity and
configuration set ARNs).

### 9a. Apply the identity (`enable_ses_sending = false`)

```sh
cd infra/envs/staging
terraform plan -var-file=staging.tfvars -out=staging.tfplan   # SES identity, records, config set, SNS; no API change
terraform apply staging.tfplan
```

### 9b. Wait until DKIM is verified (minutes, up to 72 h)

```sh
aws sesv2 get-email-identity --email-identity staging.peopleflow.tech \
  --query '{dkim:DkimAttributes.Status,verified:VerifiedForSendingStatus,mailFrom:MailFromAttributes.MailFromDomainStatus}'
```

Continue when it shows `"dkim": "SUCCESS"`, `"verified": true`, `"mailFrom": "SUCCESS"`
(`terraform output ses_verified_for_sending` also turns `true` after the next plan/apply).

### 9c. Request SES production access (leave the sandbox)

Console: **SES → Account dashboard → Request production access** (region `us-east-1`), mail type
**Transactional**, website `https://app.staging.peopleflow.tech`, and a use case such as: "Transactional
notifications of the PeopleFlow recruiting platform (application received, process updates) to users who
created an account; every non-mandatory email has one-click unsubscribe (RFC 8058); bounces and
complaints go to a configuration set with SNS events and the SES suppression list." Or the CLI
equivalent:

```sh
aws sesv2 put-account-details --production-access-enabled --mail-type TRANSACTIONAL \
  --website-url https://app.staging.peopleflow.tech --contact-language EN \
  --use-case-description "<text above>"
aws sesv2 get-account --query '{production:ProductionAccessEnabled,quota:SendQuota}'   # after AWS answers (~24 h)
```

Optional sandbox test before approval: verify your own mailbox
(`aws sesv2 create-email-identity --email-identity <you@example.com>`, click the link) and send one
email with `aws sesv2 send-email --from-email-address no-reply@staging.peopleflow.tech --destination
ToAddresses=<you@example.com> --content 'Simple={Subject={Data=Prueba},Body={Text={Data=Hola}}}'
--configuration-set-name peopleflow-staging`; delete that identity afterwards
(`aws sesv2 delete-email-identity --email-identity <you@example.com>`).

### 9d. Switch the API to SES (`enable_ses_sending = true`)

Once production access is granted and DKIM is verified: in `staging.tfvars` set
`enable_ses_sending = true`, `notifications_email_postal_address` (legal footer line of every email, max 200
characters) and `api_image_tag` to the SHA currently deployed (§7), then

```sh
terraform plan -var-file=staging.tfvars -out=staging.tfplan   # new API task def revision (NOTIFICATIONS_MAILER=ses,
terraform apply staging.tfplan                                 # NOTIFICATIONS_SES_REGION, ..._CONFIGURATION_SET) + ses-send policy
```

The service ignores task-definition drift, so deploy the new revision: re-run **deploy-staging** from
GitHub Actions (*Run workflow* on `main`, `image_tag` = that SHA; CD copies the latest revision), or

```sh
aws ecs update-service --cluster "$(terraform output -raw ecs_cluster_name)" --service api \
  --task-definition "$(terraform output -raw ecs_task_family)" > /dev/null
aws ecs wait services-stable --cluster "$(terraform output -raw ecs_cluster_name)" --services api
```

Check the startup log line `notifications email` shows `mailer=ses`, then trigger one notification
email to your own account. Each task sends at most `notifications_email_max_per_second` (default 5,
`NOTIFICATIONS_EMAIL_MAX_PER_SECOND`); keep `api_desired_count` x that rate under the SES maximum send rate
(14/s after production access).

**Rollback**: `enable_ses_sending = false`, apply, deploy (back to `log`): pending deliveries are then
finalized by the log mailer (logged, not emailed). To keep them pending instead, the API needs
`NOTIFICATIONS_MAILER=off` (no sender; kill switch).

### 9e. Cognito emails and follow-ups

- **Bounce/complaint ingestion** (not implemented): `terraform output ses_events_topic_arn` has no subscriber yet. A later
  task adds the consumer that inserts into `email_suppressions` (contract D18). Meanwhile the
  configuration set keeps bounced/complaining addresses on the SES account suppression list.
- **Cognito emails through SES**: `cognito_email_via_ses = true` in `staging.tfvars` switches the pool to
  `DEVELOPER` (sender `PeopleFlow <no-reply@staging.peopleflow.tech>`, SES quota and configuration set) with the
  Spanish code template «Tu código de verificación es {####}.». The plan must show the user pool **updated
  in-place**, never replaced (a replacement deletes every user). Cognito uses one code template for sign-up,
  resend, password reset and email change; per-event copy and the brand design come from the custom message
  trigger below.
- **Cognito emails with the brand design** (custom message Lambda, `backend/cmd/custommessage`): one email per
  event (sign-up, resend, password reset, email change, invitation) with the notification design. Terraform
  owns the code (`infra/envs/staging/custom_message.tf`); there is no CD deploy. To enable:
  1. From `backend/`: `make lambda-custommessage` (writes `backend/bin/lambda/custommessage.zip`, linux/arm64).
     The zip must exist on the machine that runs plan/apply.
  2. In `staging.tfvars`: `cognito_custom_message_enabled = true`.
  3. `terraform plan -var-file=staging.tfvars`. Expect to **create** `module.custom_message[0]`
     (`aws_lambda_function`, `aws_iam_role`, `aws_iam_role_policy` "logs", `aws_cloudwatch_log_group`
     `/aws/lambda/peopleflow-staging-cognito-custom-message`) and `aws_lambda_permission.cognito_custom_message[0]`,
     and the user pool `~ update in-place` adding only `lambda_config { custom_message = ... }`. Stop if the pool
     shows `-/+` (must be replaced) or any other attribute change.
  4. `terraform apply`, then test each email in staging: sign-up, resend code, forgot password, email change.
     Errors and unknown triggers return the event unchanged, so Cognito sends the Spanish template instead;
     check `/aws/lambda/peopleflow-staging-cognito-custom-message` if an email arrives without the design.

  The zip is reproducible (no VCS stamp, fixed file time): rebuilding the same code on any machine gives the same
  `source_code_hash`, so a code update in plan means the code really changed. The invoke permission allows any
  Cognito pool of this account and region (`userpool/*`), and the pool reads the function ARN through it, so the
  trigger is attached only after the permission exists (and removed before it is deleted).

  To change the copy later: edit the backend, rebuild the zip (`make lambda-custommessage`) and plan/apply
  (`source_code_hash` changes: function code update only). Rollback: `cognito_custom_message_enabled = false`
  + apply (removes `lambda_config` in place, deletes the function; the pool falls back to the Spanish template).

### 9f. Custom OAuth domain (`auth.staging.peopleflow.tech`)

Social sign-in (`odd/tasks/social-idps.md`) sends users from the provider back to Cognito at
`https://<oauth domain>/oauth2/idpresponse`; that URL is registered in every provider console, so it uses our domain
instead of the `amazoncognito.com` prefix.

- `cognito_custom_domain_enabled = true` creates `auth.<domain_name>` on the user pool with the existing wildcard
  certificate (Cognito only accepts ACM certificates in us-east-1, staging's region), a Route 53 alias to the
  CloudFront distribution Cognito manages, and a placeholder A record (`198.51.100.1`, TEST-NET) on `domain_name`:
  Cognito refuses a custom domain whose parent has no A record. The prefix domain stays (a pool holds one of each).
- The plan adds resources only: the user pool and the web client are untouched. The domain takes up to ~15 minutes
  (CloudFront) before `https://auth.staging.peopleflow.tech/oauth2/authorize` answers.
- `COGNITO_DOMAIN` of the frontend switches to the custom domain: start a new Amplify build so the environment
  change reaches the app. Password sign-in is not affected (it uses the Cognito API, not the domain).
- Rollback: `false` + apply (deletes the domain and both records; `COGNITO_DOMAIN` back to the prefix).

### 9g. Account linking (PreSignUp Lambda)

Without it, a social sign-in with the email of an existing password account creates a second, separate Cognito user.
The PreSignUp trigger (`backend/cmd/presignup`, `infra/envs/staging/pre_sign_up.tf`) links the social identity to
the existing account instead (`odd/tasks/social-idps.md` S1-S3):

- It acts only on `PreSignUp_ExternalProvider`; password sign-ups and admin-created users pass through unchanged.
- It links only when the provider asserts `email_verified=true` **and** exactly one native user with that email is
  `CONFIRMED` with `email_verified=true` (no account takeover). Otherwise the sign-up continues as before.
- After a link Cognito stops that sign-up with `PreSignUp failed with error account_linked.`; the user signs in
  again with the provider and lands in the existing account (the frontend shows a retry notice). A Cognito API
  failure stops it with `account_link_unavailable` (a federated user created then could never be linked later).
- Only provider names in `cognito_link_providers` (default `["Google"]`, the pool's IdP names) are linked. Logs
  carry trigger source, provider and outcome only, never emails or user names. Terraform validates the list with the
  binary's rules (non-empty; names non-empty, trimmed, unique case-insensitively, no `_` or `,`, not `Cognito`).
- **Allow-list a provider only when its mapped `email_verified` proves the user owns the email.** The link trusts that
  claim; a provider whose verified flag does not prove ownership lets anyone with an account there take over the
  native account with that email. Multi-tenant Microsoft Entra email claims do not prove ownership (any tenant can set
  any email), so Microsoft stays out of the list unless its mapping is restricted to a verified claim (T6).
- Every Cognito call is bounded by the invocation deadline minus 500 ms, so the function always answers before
  Cognito's 5 s limit (`account_link_unavailable` when out of time). The link call is sent once (no SDK retry), and
  Cognito's "already linked" answer counts as linked. A misconfigured function (bad env or AWS config) starts
  degraded and logs outcome `degraded` per invocation.

To enable (after the provider's IdP exists in the pool):

1. From `backend/`: `make lambda-presignup` (writes `backend/bin/lambda/presignup.zip`, linux/arm64, reproducible).
   The zip must exist on the machine that runs plan/apply.
2. In `staging.tfvars`: `cognito_pre_sign_up_enabled = true` (and `cognito_link_providers` when adding LinkedIn or
   Microsoft).
3. `terraform plan -var-file=staging.tfvars`. Expect to **create** `module.pre_sign_up[0]` (`aws_lambda_function`,
   `aws_iam_role`, `aws_iam_role_policy` "logs" and "extra", `aws_cloudwatch_log_group`
   `/aws/lambda/peopleflow-staging-cognito-pre-sign-up`) and `aws_lambda_permission.cognito_pre_sign_up[0]`, and the
   user pool `~ update in-place` changing only `lambda_config` (adding `pre_sign_up`; `custom_message` unchanged if
   enabled). Stop if the pool shows `-/+` (must be replaced) or any other attribute change.
4. `terraform apply`. Test in staging: a password sign-up still works; a social sign-in with the email of a
   confirmed account shows the retry notice once, then signs in to that account; check
   `/aws/lambda/peopleflow-staging-cognito-pre-sign-up` for the outcome.

IAM: the function may call `cognito-idp:ListUsers` and `cognito-idp:AdminLinkProviderForUser` on
`arn:aws:cognito-idp:<region>:<account>:userpool/*`, not on the pool ARN: the pool's `lambda_config` depends on the
function, so a policy on the pool ARN would be a dependency cycle (staging has one pool in the account/region). The
invoke permission uses the same pattern and, as in §9e, the trigger is attached only after it exists.

Rollback: `cognito_pre_sign_up_enabled = false` + apply (removes `pre_sign_up` from `lambda_config` in place and
deletes the function). Links already made stay; unlinking is `aws cognito-idp admin-disable-provider-for-user`.

## Open TODOs

- **DSN**: the composed-DSN secret is a manual step (§4). Alternative: the API builds the DSN from parts
  (host/port/db env + username/password secret keys), which would remove the `dsn` key.
- **Least-privilege DB role**: `migrate` runs on the API task definition, so the API role owns the
  schema. Splitting migrator/app roles needs a separate migrate task family or a migrate-only DSN env.
- **Container health check** `/healthz`: the distroless image has no shell/curl; needs an
  `api healthcheck` subcommand. The ALB `/readyz` check is the health signal meanwhile.
- **Secrets via Terraform**: move to write-only `secret_string_wo` + ephemeral random values once the
  version floor is Terraform >= 1.11.
- **SES bounce/complaint ingestion** (§9): still open — subscribe a consumer to the SES events topic that inserts
  into `email_suppressions`. (Already done and documented in §9e: Cognito email through SES, PR #18, and the branded
  custom message Lambda, PRs #20–#22.)
- **Dev seed in production**: run §10 after the first production migrate.
- App work from design §12: Cognito post-confirmation Lambda
  (`backend/cmd/postconfirmation`) not provisioned, `AUDIT_TRUSTED_PROXY_HOPS` for Amplify to verify.
- Not enabled for cost: ALB access logs, VPC flow logs, RDS log exports, Container Insights.
- DB TLS uses `sslmode=require` (encrypted, no CA verification: the image has no RDS CA bundle).
- `gha-ci-plan` is not created unless `create_ci_plan_role = true` (bootstrap). When enabled it has
  `ViewOnlyAccess`, read access to `envs/*/terraform.tfstate` plus its lock files, and an explicit deny
  on object reads in `peopleflow-staging-*` buckets. The staging state **still contains the Cognito
  web client secret** (`cognito_web_client_secret`), so any PR/main workflow using this role can read
  it: enabling it is a conscious decision. `ViewOnlyAccess` may also lack some read actions
  `terraform plan` needs; add them narrowly when the plan job is wired.
- Bootstrap state lives in the state bucket under `bootstrap/terraform.tfstate` (migrated after the first apply; see `infra/bootstrap/backend.tf`). On a new machine: `cp backend.hcl.example backend.hcl`, fill the bucket, `terraform init -backend-config=backend.hcl`.

### 9h. Send candidates to a client (`client_submissions_enabled = true`)

Turns on `CLIENT_SUBMISSIONS_ENABLED` (`backend/docs/client-submissions.md`). **Staging only, with invented candidates.**
Production needs the published privacy notice, its recorded acceptance and a lawyer's review first. The emails to the client
leave through SES, so §9d must be done. In `staging.tfvars` set `client_submissions_enabled = true`, then

```sh
terraform plan -var-file=staging.tfvars -out=staging.tfplan   # only the API task definition is replaced
terraform apply staging.tfplan
gh workflow run deploy-staging --ref main -f image_tag=<deployed SHA>   # the service ignores task-definition drift (§9d)
```

Always pass `image_tag`: without it the workflow builds the image again, and ECR refuses to overwrite a tag that exists.

**Rollback**: set it to `false` and repeat. Nothing more can be sent; what was already sent stays readable.

## 10. Remove the dev-only demo catalog (staging now, production after its first migrate)

Migration `00008_jobs_seed.sql` is a dev-only seed (3 fake companies, 6 "legacy" jobs) but, being a migration, it
runs everywhere. Soft-delete it in deployed environments with the idempotent script `infra/ops/remove-dev-seed.sql`
through the `db-admin` task (master credentials, private VPC). From `infra/envs/staging`:

```sh
OV=$(jq -cn --rawfile sql ../../ops/remove-dev-seed.sql \
  '{containerOverrides:[{name:"db-admin",command:["sh","-c",("psql -v ON_ERROR_STOP=1 -1 <<'"'"'SQL'"'"'\n" + $sql + "\nSQL\n")]}]}')
CLUSTER=$(terraform output -raw ecs_cluster_name)
TASK=$(eval "$(terraform output -raw db_admin_command) --overrides \"\$OV\"")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" --query 'tasks[0].containers[0].exitCode'   # 0
aws logs tail /peopleflow/staging/jobs --log-stream-name-prefix db-admin --since 15m
```

The log shows the before/after counts (jobs 6 → 0 live, companies 3 → 0). Dev and the integration tests keep the seed.

## 11. Site media direct uploads (hero video and images): CORS and `pending/` lifecycle

The careers-site hero video (≤ 20 MiB) and images (≤ 5 MiB) go from the browser straight to the site-media bucket with a
presigned PUT, because Amplify caps request bodies at a few MB (`backend/docs/site-media.md` «Direct
uploads»). `module.bucket_site_media` adds a CORS rule (`PUT` from `https://app.<domain_name>`, header
`content-type`, exposes `ETag`, max age 3000 s) and lifecycle rules expiring `pending/` after 1 day
(current and noncurrent versions, incomplete multipart uploads, leftover delete markers). The API task
role already holds `s3:PutObject`/`GetObject`/`DeleteObject` on the bucket objects, which covers the
presigned PUT, HeadObject/GetObject on `pending/`, the PutObject of the validated bytes to the final key
and the DeleteObject of the pending key (no CopyObject); no IAM change. Other buckets are
unchanged (both module inputs default to off).

Apply **before** deploying the API revision that serves the new routes (migration 00072 runs with that
deploy). From `infra/envs/staging`:

```sh
terraform plan -var-file=staging.tfvars -out=staging.tfplan
# expect only: aws_s3_bucket_cors_configuration.this[0] (create) and
# aws_s3_bucket_lifecycle_configuration.this (update in place, 2 new rules) in module.bucket_site_media
terraform apply staging.tfplan
```

Manual smoke check (after the API deploy). Read-only bucket checks:

```sh
B=$(terraform state show -no-color 'module.bucket_site_media.aws_s3_bucket.this' | awk -F'"' '/^ *bucket *=/{print $2; exit}')
aws s3api get-bucket-cors --bucket "$B"                  # AllowedOrigins [https://app.<domain>], AllowedMethods [PUT]
aws s3api get-bucket-lifecycle-configuration --bucket "$B" \
  --query 'Rules[].{id:ID,prefix:Filter.Prefix}'         # expire-pending and expire-pending-delete-markers on pending/
curl -si -X OPTIONS "https://$B.s3.<aws_region>.amazonaws.com/pending/x" -H 'Origin: https://app.<domain_name>' \
  -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: content-type' \
  | grep -i '^access-control-allow'                       # allow-origin = the app origin, allow-methods PUT
```

Then, signed in to `https://app.<domain_name>` as a recruiter, upload a hero video of 5–20 MB (e.g. MP4
1080p, 12 s, ~15 MB) in the careers-site editor: the browser's network tab shows `POST
…/site/media/uploads` 201, a `PUT` to the bucket 200 with progress, then `POST …/uploads/{id}/complete`
201; the video plays in the preview from `/v2/company-sites/media/{id}`, and `aws s3 ls "s3://$B/pending/"`
no longer lists that key.

## 12. Static marketing site

The unified marketing site (Astro build of `marketing/`, `odd/tasks/static-marketing-site.md` T7) is served at the
environment apex, `https://staging.peopleflow.tech`; the apps keep their subdomains (`app.`, `talento.`). Code:
`envs/staging/marketing_site.tf` and `modules/static-site`, flag `marketing_site_enabled` (default `true`).

What it creates:

- **Bucket** `peopleflow-staging-marketing-site-<account id>` (`modules/s3-bucket`: SSE-S3, versioning, public
  access blocked, TLS-only; noncurrent versions kept 30 days). Its policy adds one statement: `s3:GetObject` for
  `cloudfront.amazonaws.com` only when `AWS:SourceArn` is this distribution. Nothing is public on S3.
- **CloudFront distribution** with Origin Access Control (SigV4), aliases `staging.peopleflow.tech` (+
  `www.staging.peopleflow.tech` with `marketing_site_www_enabled = true`), the existing us-east-1 wildcard
  certificate of `module.dns` (no new certificate), TLS 1.2_2021, HTTP/2 + HTTP/3, IPv6, compression,
  `PriceClass_100`, default root object `index.html`, GET/HEAD only.
- **CloudFront Function** (viewer request): repeated slashes collapse first; `/` → `/index.html`; `/candidatos` →
  `/candidatos/index.html` (any extensionless path gets `/index.html`); a trailing slash (`/candidatos/`) gets a 301
  to `https://<apex>/candidatos` so each page has the one URL of its canonical (query kept); for `www.`, a 301 to the
  apex with the same path and query. `/candidatos/index.html` itself still answers 200 (the canonical tag covers it).
- **Errors**: S3 answers 403 for a missing key (CloudFront cannot list the bucket); 403 and 404 both serve
  `/404.html` with status 404 (cached 60 s).
- **Caching**: pages and other un-fingerprinted files (`/`, `og-image.png`, favicons) 300 s at the edge by default
  (max 3600 s, the object's `s-maxage`/`max-age` wins inside that range); `/_astro/*` one year (content-hashed), and
  the browser gets `Cache-Control: public, max-age=31536000, immutable` there when the object has none. No cookies,
  headers or query strings in the cache key or to the origin.
- **Security headers** on every response: HSTS 1 year (no `includeSubDomains`, no preload), `X-Content-Type-Options:
  nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy`
  denying camera/microphone/geolocation/payment/usb/interest-cohort, and the CSP below.
- **DNS**: the apex A record `aws_route53_record.cognito_parent_a` changes **in place** from the placeholder
  `198.51.100.1` to an alias of the distribution (same address, same state, one apply), plus a new AAAA alias
  (and www A/AAAA when enabled).

**Cognito**: the custom OAuth domain `auth.staging.peopleflow.tech` (§9f) requires an A record on its parent
domain; any value works and Cognito only checks it when the domain is created or updated. The alias A satisfies it,
and Route 53 swaps the value atomically (one change batch), so the apex never stops resolving. Never delete that
record while `cognito_custom_domain_enabled = true`; turning the site off puts the placeholder back.

**CSP** (default in `marketing_site.tf`, override with `marketing_site_content_security_policy`):

```text
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:;
font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; upgrade-insecure-requests
```

`script-src 'unsafe-inline'` is deliberate: the build has an inline theme boot script (runs before first paint) and
Astro inlines its small module scripts (header panel, theme toggle, `/talento` reveal); their hashes change with
every code change, and pinning them here would make every marketing release need a Terraform apply (a stale hash
silently breaks the theme and the menus). The site is static, cookie-free, takes no user input and loads no
third-party script, so the residual XSS risk is low. Tightening later (marketing side, no infra change): enable
Astro's CSP support so each build emits its own `<meta http-equiv="Content-Security-Policy">` with script hashes;
browsers enforce both policies, so the meta tag removes the effect of `'unsafe-inline'` while this header keeps
`frame-ancestors` and the rest. `style-src 'unsafe-inline'` covers the per-element `style="--c: …"` attributes.
`img-src https:` allows the company logos of «Vacantes abiertas» (absolute https URLs); the jobs are fetched at build
time, so the browser makes no API calls (`connect-src 'self'`).

### 12a. Plan and apply (envs/staging)

From a fresh checkout or worktree, copy your git-ignored files first (they never live in git), and build the two
Lambda zips the plan reads (§9e, §9g; skip a zip only if its flag is false in your `staging.tfvars`):

```sh
cp <your main checkout>/infra/envs/staging/staging.tfvars infra/envs/staging/
cp <your main checkout>/infra/envs/staging/backend.hcl    infra/envs/staging/
(cd backend && make lambda-custommessage lambda-presignup)
cd infra/envs/staging
terraform init -backend-config=backend.hcl
terraform plan -var-file=staging.tfvars -out=staging.tfplan
```

Expected plan (defaults, `marketing_site_www_enabled = false`, `cognito_custom_domain_enabled = true`):
**15 to add, 1 to change, 0 to destroy**:

- add, in `module.marketing_site[0]`: the bucket and its 6 settings resources in `module.bucket`
  (`aws_s3_bucket`, ownership controls, public access block, versioning, encryption, lifecycle, policy),
  `aws_cloudfront_origin_access_control.this`, `aws_cloudfront_function.viewer_request`,
  `aws_cloudfront_cache_policy.html` and `.immutable`, `aws_cloudfront_response_headers_policy.this["site"]` and
  `["assets"]`, `aws_cloudfront_distribution.this`; and `aws_route53_record.marketing_site_apex_aaaa[0]`;
- change: `aws_route53_record.cognito_parent_a[0]` **update in place** (`records`/`ttl` removed, `alias` added).
- «Changes to Outputs»: the four new `marketing_site_*` outputs and `github_environment_variables` (three new
  `MARKETING_SITE_*` keys) — expected.

With `marketing_site_www_enabled = true`: 17 to add (`aws_route53_record.marketing_site_www["A"]` and `["AAAA"]`).
A drift you already know (e.g. the custom-message Lambda `source_code_hash`, L41) may appear on top; anything else
(another bucket policy, the user pool, `-/+` on `cognito_parent_a`) means stop and check. Then:

```sh
terraform apply staging.tfplan            # the distribution takes ~5-15 min to deploy
terraform output marketing_site_bucket_name marketing_site_distribution_id marketing_site_distribution_domain_name
```

Until the first upload the apex answers 403/404 (empty bucket): do the first deploy right after the apply. Check
Cognito afterwards: `dig A staging.peopleflow.tech +short` returns CloudFront addresses and
`https://auth.staging.peopleflow.tech/oauth2/authorize?...` still answers as before.

### 12b. Deploy role (bootstrap)

`gha-deploy-staging` gets the marketing permissions only when the distribution id is known. In
`bootstrap/terraform.tfvars` set `staging_marketing_distribution_id = "<marketing_site_distribution_id>"`, then from
`infra/bootstrap`: `terraform plan` (expect **1 to change**: `aws_iam_role_policy.deploy_staging` in place, statements
`MarketingSiteList` `s3:ListBucket` on the site bucket, `MarketingSiteObjects` `s3:PutObject`/`s3:DeleteObject` on its
objects, `MarketingSiteInvalidate` `cloudfront:CreateInvalidation`/`GetInvalidation` on that distribution) and
`terraform apply`. No object reads, no other bucket or distribution. Add `MARKETING_SITE_URL`,
`MARKETING_SITE_BUCKET` and `MARKETING_SITE_DISTRIBUTION_ID` from `terraform output -json github_environment_variables`
to the GitHub environment `staging` (§7) for the marketing deploy workflow.

### 12c. First deploy (by hand) and the deploy contract

```sh
B=$(terraform output -raw marketing_site_bucket_name)
D=$(terraform output -raw marketing_site_distribution_id)
cd ../../../marketing
PUBLIC_SITE_URL=https://staging.peopleflow.tech PUBLIC_APP_URL=https://app.staging.peopleflow.tech \
PUBLIC_TALENT_UPLOAD_URL=https://talento.staging.peopleflow.tech/sube-tu-cv/ \
PUBLIC_TALENT_PANEL_URL=https://talento.staging.peopleflow.tech/panel/ \
PUBLIC_API_URL=https://api.staging.peopleflow.tech pnpm build
# 1) hashed assets first (never deleted here: old pages still cached may reference them)
aws s3 sync dist/_astro "s3://$B/_astro" --cache-control "public, max-age=31536000, immutable"
# 2) pages and the rest; --delete removes pages that no longer exist (the _astro/ prefix is excluded)
aws s3 sync dist "s3://$B" --exclude "_astro/*" --delete --cache-control "public, max-age=0, s-maxage=300, must-revalidate"
aws cloudfront create-invalidation --distribution-id "$D" --paths '/*' --query Invalidation.Id --output text
curl -sI https://staging.peopleflow.tech/candidatos | grep -iE '^(HTTP|content-type|cache-control|content-security)'
```

Check `content-type` of `.css`/`.js` (`nosniff` blocks a wrong one) and that `/nope` returns 404 with the branded page.
The GitHub Actions workflow (ships with the marketing site PR) does the same with `gha-deploy-staging`. Each `/*`
invalidation counts as one path (first 1,000 paths per month free, then USD 0.005 each); a 15-minute scheduled
rebuild could skip the invalidation and rely on `s-maxage=300` instead.

### 12d. Rollback

- **Content**: rebuild and sync the previous commit (step 12c), or restore objects from their noncurrent versions
  (kept 30 days), then invalidate `/*`.
- **DNS**: `marketing_site_dns_enabled = false` + apply: the apex A goes back to the `198.51.100.1` placeholder in
  place (Cognito keeps its A record), the AAAA/www records are deleted; bucket and distribution stay for a later
  switch back.
- **Everything**: `marketing_site_enabled = false` destroys the distribution and records; the bucket is not
  `force_destroy`, so empty it first (`aws s3 rm "s3://$B" --recursive` plus its object versions) or the apply fails.
