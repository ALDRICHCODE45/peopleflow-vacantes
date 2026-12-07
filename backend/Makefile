# Makefile for the backend (run from backend/).
#
# Local dev workflow relies on backend/.env (loaded automatically by `goose` and
# by godotenv in cmd/api/main.go). The targets below wrap the exact commands
# the project uses; no env exports are required.
#
# Available targets:
#   make db-up         # docker compose up -d (Postgres 16)
#   make db-down       # docker compose down
#   make db-migrate    # local/manual external-goose workflow, not closure evidence
#   make db-status     # local/manual external-goose workflow, not closure evidence
#   make db-new        # create a new migration file: make db-new NAME=add_foo
#   make sqlc          # regenerate sqlc code from db/queries/*.sql
#   make run           # run the API server (loads .env via godotenv)
#   make test          # unit tests: make test PKG=./internal/foo/... RUN='^TestBar$' [COUNT=4] [TIMEOUT=300s]
#   make test-integration # developer integration tests (-p 1), same PKG/RUN/TIMEOUT knobs.
#                         # Sources .env for non-DB settings, then FORCES DATABASE_URL to
#                         # DRAFT_TEST_DATABASE_URL (caller's value, else .env's) and fails
#                         # fast if it is unset, so no test can reach the dev database.
#   make test-integration-ci # CI integration tests: never sources .env; requires
#                         # DRAFT_TEST_DATABASE_URL (disposable Postgres) and sets
#                         # DATABASE_URL to it; same go test flags and knobs.
#   make build         # go build ./...
#   make vet           # go vet ./...
#   make lambda-custommessage # Cognito Custom Message Lambda: linux/arm64 bootstrap zipped
#                      # to bin/lambda/custommessage.zip (gitignored via /backend/bin/)
#   make lambda-presignup # Cognito PreSignUp (account linking) Lambda, same build, to
#                      # bin/lambda/presignup.zip
#   make gate-build    # WS7A GREEN: real gate, JSON receipt under quality/receipts/
#   make gate-arch     # WS7B: archguard repository guards (task 7.2 REFACTOR)
#   make closure-gate  # WS7A GREEN: all required gates in sequence; gate-integration and
#                      # gate-migrations require DRAFT_TEST_DATABASE_URL (disposable DB)
#   make closure-report # CE-04: generate the docs/ closure report artifacts (GO/NO-GO)

GOOSE ?= go tool goose
SQLC  ?= go tool sqlc

CLOSURE_STUB := bash scripts/closure/gate
# Gates that run tests go through the test queue; the others only build or diff.
QUEUED_GATES := gate-unit gate-race gate-integration gate-migrations gate-arch closure-gate
PLAIN_GATES := gate-build gate-vet gate-fmt gate-sqlc
GATES := $(PLAIN_GATES) $(QUEUED_GATES)

# Test commands run through the machine-wide queue named by RUN_TESTS (set to
# `run-tests` only on the developer PC; empty in CI, where commands run as is).
# The queued command runs with RUN_TESTS unset so tests that call make
# themselves (scripts/closure) never queue again behind their own slot.
RUN_TESTS ?=
TEST_QUEUE = $(if $(strip $(RUN_TESTS)),$(RUN_TESTS) env -u RUN_TESTS)

# Focus knobs for the test targets. $(value ...) keeps `$` in -run regexes literal.
PKG ?= ./...
RUN ?=
TIMEOUT ?=
COUNT ?= 1
TEST_FLAGS = $(if $(value RUN),-run '$(value RUN)') $(if $(TIMEOUT),-timeout $(TIMEOUT))

.PHONY: db-up db-down db-migrate db-status db-new sqlc run test test-integration test-integration-ci build vet closure-report $(GATES)

db-up:
	docker compose up -d

db-down:
	docker compose down

db-migrate:
	$(GOOSE) up

db-status:
	$(GOOSE) status

db-new:
	@if [ -z "${NAME}" ]; then \
		echo "usage: make db-new NAME=add_foo"; exit 1; \
	fi
	$(GOOSE) create ${NAME} sql

sqlc:
	$(SQLC) generate

.PHONY: geo-import geo-reduce
# Explicit environment only: geoimport never loads .env.
geo-import:
	go run ./cmd/geoimport $(GEO_ARGS)

# RAW is the directory layout documented in db/geo/README.md.
geo-reduce:
	test -n "$(RAW)" || (echo 'usage: make geo-reduce RAW=/path/to/raw'; exit 1)
	go run ./cmd/geoimport -reduce "$(RAW)" -dir db/geo

run:
	go run ./cmd/api

test:
	$(TEST_QUEUE) go test -p 4 -count=$(COUNT) $(TEST_FLAGS) $(PKG)

# Integration tests share one database, so they stay serial (-p 1).
# Both targets point every test (including legacy ones that read DATABASE_URL)
# at the disposable database named by DRAFT_TEST_DATABASE_URL; the dev database
# from .env is never used. For test-integration a DRAFT_TEST_DATABASE_URL given by
# the caller wins over .env; otherwise the .env value is used. Legacy packages then
# derive a private migrated database from it (internal/testsupport/legacydb).
INTEGRATION_TEST = go test -tags=integration -p 1 -count=$(COUNT) -v $(TEST_FLAGS) $(PKG)
REQUIRE_TEST_DB = if [ -z "$${DRAFT_TEST_DATABASE_URL:-}" ]; then \
		echo 'error: DRAFT_TEST_DATABASE_URL is not set; integration tests run only against a disposable database (DATABASE_URL is forced to it).' >&2; \
		exit 1; \
	fi && export DATABASE_URL="$$DRAFT_TEST_DATABASE_URL"

test-integration:
	caller_test_db="$${DRAFT_TEST_DATABASE_URL:-}" && set -a && . ./.env && set +a && \
	DRAFT_TEST_DATABASE_URL="$${caller_test_db:-$${DRAFT_TEST_DATABASE_URL:-}}" && \
	$(REQUIRE_TEST_DB) && $(TEST_QUEUE) $(INTEGRATION_TEST)

# CI: no .env; only the explicit environment of the job.
test-integration-ci:
	$(REQUIRE_TEST_DB) && $(TEST_QUEUE) $(INTEGRATION_TEST)

build:
	go build ./...

vet:
	go vet ./...

# Cognito Custom Message trigger (provided.al2023 runtime, arm64): a static
# `bootstrap` binary at the zip root. lambda.norpc drops the legacy RPC mode.
# Reproducible: no VCS stamp or build id in the binary and a fixed file time in
# the zip, so the same code gives the same zip hash on any machine and
# Terraform's source_code_hash changes only when the code does.
LAMBDA_CUSTOMMESSAGE_DIR := bin/lambda/custommessage
LAMBDA_CUSTOMMESSAGE_ZIP := bin/lambda/custommessage.zip

.PHONY: lambda-custommessage
lambda-custommessage:
	mkdir -p $(LAMBDA_CUSTOMMESSAGE_DIR)
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -tags lambda.norpc -trimpath -buildvcs=false \
		-ldflags="-s -w -buildid=" -o $(LAMBDA_CUSTOMMESSAGE_DIR)/bootstrap ./cmd/custommessage
	TZ=UTC touch -t 198001010000 $(LAMBDA_CUSTOMMESSAGE_DIR)/bootstrap
	# Recreate the zip: with the fixed file time, `zip -FS` would keep a stale
	# entry whenever the new binary happens to have the same size.
	rm -f $(LAMBDA_CUSTOMMESSAGE_ZIP)
	TZ=UTC zip -X -j $(LAMBDA_CUSTOMMESSAGE_ZIP) $(LAMBDA_CUSTOMMESSAGE_DIR)/bootstrap

# Cognito PreSignUp trigger (account linking, odd/tasks/social-idps.md T3):
# same reproducible arm64 build as lambda-custommessage.
LAMBDA_PRESIGNUP_DIR := bin/lambda/presignup
LAMBDA_PRESIGNUP_ZIP := bin/lambda/presignup.zip

.PHONY: lambda-presignup
lambda-presignup:
	mkdir -p $(LAMBDA_PRESIGNUP_DIR)
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -tags lambda.norpc -trimpath -buildvcs=false \
		-ldflags="-s -w -buildid=" -o $(LAMBDA_PRESIGNUP_DIR)/bootstrap ./cmd/presignup
	TZ=UTC touch -t 198001010000 $(LAMBDA_PRESIGNUP_DIR)/bootstrap
	# Recreate the zip: with the fixed file time, `zip -FS` would keep a stale
	# entry whenever the new binary happens to have the same size.
	rm -f $(LAMBDA_PRESIGNUP_ZIP)
	TZ=UTC zip -X -j $(LAMBDA_PRESIGNUP_ZIP) $(LAMBDA_PRESIGNUP_DIR)/bootstrap

# WS7A GREEN — every gate target runs the real check via scripts/closure/gate,
# which captures output, scans test counts and emitted skips, and writes one
# machine-readable JSON receipt (quality/receipts/<gate>.json) while mirroring
# the check's exit status. The RED pass-through stub (gate-stub.sh) is kept as
# historical RED evidence. gate-integration and gate-migrations (and so
# closure-gate) take their database ONLY from DRAFT_TEST_DATABASE_URL in the
# environment (loopback host, database draft_test; .env is never read) and fail
# closed when it is unset, unsafe, or unreachable.
$(PLAIN_GATES):
	$(CLOSURE_STUB) $@

$(QUEUED_GATES):
	$(TEST_QUEUE) $(CLOSURE_STUB) $@

# CE-04: the report driver is a first-class Make target, deliberately NOT part of
# $(GATES) — closure-gate invokes it after the nine sub-gates, and it must never
# become a tenth evidence gate or enter the aggregate gate set.
closure-report:
	go run ./cmd/closure-report