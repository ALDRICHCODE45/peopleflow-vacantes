// Package main is the composition root for the API server: it wires together
// configuration, the Postgres connection pool, the JWT auth middleware, and
// the HTTP router.
package main

import (
	"context"
	"encoding/json"
	"errors"
	automations "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/application"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	poolapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/pool"
	applicationsusecases "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/usecases"
	applicationshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http"
	movementhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http/board"
	poolhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http/pool"
	applicationsv2http "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http/v2"
	applicationspostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres"
	movementpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/board"
	poolpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/pool"
	applicationsv2postgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/v2"
	auditapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/application/auditlog"
	auditrepositories "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	audithttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/http"
	auditpostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres"
	auditreads "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/postgres/reads"
	cvs "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/application/cvs"
	candidatesusecases "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/application/usecases"
	candidateshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/http"
	cvshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/http/cvs"
	candidatespostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/postgres"
	cvspostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/postgres/cvs"
	cvstorage "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/storage"
	cvss3 "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/storage/s3"
	clientshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/infrastructure/http"
	clientspostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/infrastructure/postgres"
	talentbaseapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/talentbase"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/usecases"
	companyentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	companieshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/infrastructure/http"
	talentbasehttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/infrastructure/http/talentbase"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/infrastructure/postgres"
	talentbasepostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/infrastructure/postgres/talentbase"
	sitesapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/application"
	siteshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/infrastructure/http"
	sitespostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/infrastructure/postgres"
	sitesdisk "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/infrastructure/storage/disk"
	sitess3 "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/infrastructure/storage/s3"
	documentsapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/documents/application"
	documentshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/documents/infrastructure/http"
	documentspostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/documents/infrastructure/postgres"
	documentsstorage "github.com/aldrichcode45/peopleflow-vacantes/internal/features/documents/infrastructure/storage"
	documentss3 "github.com/aldrichcode45/peopleflow-vacantes/internal/features/documents/infrastructure/storage/s3"
	geopostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/geo/infrastructure/postgres"
	identityusecases "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/application/usecases"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/infrastructure/auth"
	identityhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/infrastructure/http"
	identitypostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/businesscalendar"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftrich"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/publicjobs"
	jobsusecases "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/usecases"
	jobshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/http"
	jobspostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres"
	draftstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	publicjobsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/publicjobs"
	savedjobsstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/savedjobs"
	notifcapture "github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/capture"
	notificationssender "github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/sender"
	notificationsunsubscribe "github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/unsubscribe"
	psychometricprofile "github.com/aldrichcode45/peopleflow-vacantes/internal/features/psychometrics/application/profile"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	runtimeconfig "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/config"
	runtimemetrics "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/metrics"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/ratelimit"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/requestmeta"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/server"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
)

// companySiteValidator adapts rich-text validation at the composition boundary.
func companySiteValidator() *sitesapp.Validator {
	return sitesapp.NewValidator(func(value any) (*sitesapp.RichDocument, error) {
		doc, err := draftrich.ValidateDocument(value)
		if err != nil || doc == nil {
			return nil, err
		}
		return &sitesapp.RichDocument{Canonical: doc.Canonical, Plain: doc.Plain}, nil
	})
}

// newSessionHandler composes the session audit endpoints (audit-log-v1 §3).
func newSessionHandler(pool *pgxpool.Pool, events auditrepositories.AuditEventRepository) *identityhttp.SessionHandler {
	return identityhttp.NewSessionHandler(identityusecases.NewSessions(identitypostgres.NewSessionStore(pool, events)))
}

// newAuditHandler composes the owner's audit screen API (audit-log-v1 §8): the
// read store over the pool and the audit port for the export's own record.
func newAuditHandler(pool *pgxpool.Pool, events auditrepositories.AuditEventRepository) *audithttp.Handler {
	return audithttp.NewHandler(auditapp.NewService(auditreads.NewStore(pool, events)))
}

func newClientsHandler(pool *pgxpool.Pool, events auditrepositories.AuditEventRepository) *clientshttp.Handler {
	return clientshttp.NewHandler(clientspostgres.NewStore(pool, events), clientspostgres.DecodeCursor)
}

func newCompanySiteHandler(pool *pgxpool.Pool, events auditrepositories.AuditEventRepository, storage sitesapp.Storage) *siteshttp.Handler {
	validator := companySiteValidator()
	store := sitespostgres.New(pool, draftjson.Decode, validator, geopostgres.NewReader(db.New(pool)), events)
	companies := usecases.NewCompanyService(postgres.NewCompanyRepository(pool, events), geopostgres.NewReader(db.New(pool)))
	return siteshttp.New(store, draftjson.Decode, validator).WithMedia(store, storage).WithUploads(store).WithPublic(store, companySitePublicCompany(companies))
}

// Adapt the existing company read path here; feature slices do not import
// companies application/infrastructure. ReadLocation returns the same shared
// DTO and serializer used by GET /companies/{id}.
func companySitePublicCompany(service *usecases.CompanyService) sitesapp.ReadPublicCompany {
	return func(ctx context.Context, id uuid.UUID) (sitesapp.PublicCompany, error) {
		c, err := service.GetCompanyByID(ctx, id)
		if errors.Is(err, companyentities.ErrCompanyNotFound) {
			return sitesapp.PublicCompany{}, sitesapp.ErrSiteNotFound
		}
		if err != nil {
			return sitesapp.PublicCompany{}, err
		}
		if c.DeletedAt != nil || c.Status.String() != "active" {
			return sitesapp.PublicCompany{}, sitesapp.ErrSiteNotFound
		}
		location, err := service.ReadLocation(ctx, c.Location)
		if err != nil {
			return sitesapp.PublicCompany{}, err
		}
		var description *string
		if c.Description != nil {
			value := c.Description.Value()
			description = &value
		}
		return sitesapp.PublicCompany{ID: c.ID, Name: c.Name.Value(), LogoURL: c.LogoURL, Description: description, Website: c.Website, LinkedInURL: c.LinkedInURL, InstagramURL: c.InstagramURL, FacebookURL: c.FacebookURL, TwitterURL: c.TwitterURL, Location: location}, nil
	}
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	if err := run(); err != nil {
		// AWS S6 observability: the one record CloudWatch keeps for a dead task
		// names a bounded cause — a static class and an operator-safe reason
		// (startup_failure.go), never the raw error text or an environment value.
		failure := classifyStartupFailure(err)
		slog.Error("server failed", "code_class", "internal_error", "classification", failure.class, "reason", failure.reason)
		os.Exit(1)
	}
}

func run() error {
	// Local dev convenience: load .env from the working directory. godotenv.Load
	// returns an error if .env is absent, which is the correct behavior in
	// production (env vars are injected by ECS). In dev, the missing-file error
	// is ignored so the binary still runs against a real environment when needed.
	_ = godotenv.Load()

	// WS5C (task 5.3): verifier ONLY via the WS5A explicit factory; bad
	// IDENTITY_JWT_* config aborts startup (no deny-all fallback).
	verifier, verifierErr := auth.NewVerifierConfigFromEnv(os.Getenv, auth.NewJWKSVerifier)
	if verifierErr != nil {
		return configFailure("identity verifier configuration", verifierErr)
	}
	// run() owns the verifier: on every return path, Close cancels the
	// verifier-owned JWKS lifecycle context and awaits in-flight refresh work.
	if closer, ok := verifier.(interface{ Close() }); ok {
		defer closer.Close()
	}
	slog.Info("identity verifier ready")

	identityConfig, err := runtimeconfig.LoadIdentityConfig(os.Getenv)
	if err != nil {
		return configFailure("identity provider configuration", err)
	}

	// Root context cancelled on SIGINT/SIGTERM. This is the graceful shutdown trigger.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return staticFailure(startupClassDatabaseConfig, "DATABASE_URL is required", nil)
	}

	cvConfig, err := runtimeconfig.LoadCVStorageConfig(os.Getenv)
	if err != nil {
		// Config errors are static messages, never the raw environment values.
		slog.Error("CV storage configuration invalid", "reason", err.Error())
		return configFailure("CV storage configuration", err)
	}

	siteConfig, err := runtimeconfig.LoadSiteMediaConfig(os.Getenv)
	if err != nil {
		// Config errors are static messages, never the raw environment values.
		slog.Error("site media configuration invalid", "reason", err.Error())
		return configFailure("site media configuration", err)
	}

	documentConfig, err := runtimeconfig.LoadDocumentStorageConfig(os.Getenv)
	if err != nil {
		// Config errors are static messages, never the raw environment values.
		slog.Error("document storage configuration invalid", "reason", err.Error())
		return configFailure("document storage configuration", err)
	}

	trustedProxies, err := runtimeconfig.LoadTrustedProxyCIDRs(os.Getenv)
	if err != nil {
		return configFailure("trusted proxy configuration", err)
	}
	// Unset means no forwarded client header is ever trusted (peer only).
	auditProxySecret := runtimeconfig.LoadAuditProxySecret(os.Getenv)

	notificationsEmail, err := runtimeconfig.LoadNotificationsEmailConfig(os.Getenv)
	if err != nil {
		// Config errors are static messages, never the raw environment values.
		slog.Error("notifications email configuration invalid", "reason", err.Error())
		return configFailure("notifications email configuration", err)
	}
	// notifications-v2 D13: only the mailer kind is logged, never another key.
	slog.Info("notifications email", "mailer", string(notificationsEmail.Mailer), "deliveries", notificationsEmail.Enabled(),
		"unsubscribe_keys", len(notificationsEmail.UnsubscribeKeys))
	// notifications-v2 §Unsubscribe: the HMAC token signer/verifier from NOTIFICATIONS_UNSUBSCRIBE_KEYS, built whenever keys
	// are configured — also with the mailer off (kill switch), so links already sent keep working; nil without keys (every
	// token refused). The same value verifies the public unsubscribe routes and is the renderer's email.TokenSigner for the
	// sender. The keys are never logged.
	notificationUnsubscribeSigner, err := newNotificationUnsubscribeSigner(notificationsEmail, nil)
	if err != nil {
		slog.Error("notifications unsubscribe keys invalid", "reason", err.Error())
		return staticFailure(startupClassConfig, "notifications unsubscribe keys invalid", err)
	}

	// Connection pool: pgx manages a set of reusable connections, not a single one.
	// pgx errors echo the DSN (user, host, database), so only static reasons
	// reach the terminal record.
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return staticFailure(startupClassDatabaseConfig, "DATABASE_URL could not be parsed", err)
	}
	defer pool.Close()

	// Fail fast: prove we can reach Postgres before we start serving traffic.
	if err := pool.Ping(ctx); err != nil {
		return staticFailure(startupClassDatabase, "database connection failed (ping)", err)
	}
	// notifications-v2 D12 / L13: the email sender is composed before any background loop starts, so a non-off mailer that
	// cannot be fully composed (unsubscribe signer, renderer settings, the SES client) refuses startup; nil with the mailer
	// off (D13).
	// The provider limits the account, not each kind of email: one pace for all of them.
	emailPace := notificationssender.NewBucket(notificationsEmail.MaxPerSecond, nil, nil)
	notificationSender, err := newNotificationSender(ctx, pool, notificationsEmail, notificationUnsubscribeSigner, emailPace, slog.Default())
	if err != nil {
		slog.Error("notifications email sender configuration invalid", "reason", err.Error())
		return staticFailure(startupClassConfig, "notifications email sender configuration invalid", err)
	}
	slog.Info("connected to postgres")

	// sqlc data layer wired to the pool.
	queries := db.New(pool)

	// Identity wiring: the postgres adapter for repositories.UserRepository.
	// The candidates use case needs GetByCognitoSub to resolve the JWT
	// subject to a stable users.id (IDOR-resistant boundary).
	identityUserRepo := identitypostgres.NewUserRepository(queries)

	// Stateless audit adapter (companies-audit WU2 / design D4 hoist).
	// The companies slice now also takes the audit adapter as the
	// second constructor argument so the write paths can co-write the
	// CompaniesUpdated / CompaniesDeleted events inside the same
	// pgx.Tx as the domain write. `auditRepo` MUST be constructed
	// before `companyRepo` (it was previously constructed down by
	// the applications wiring block); the applications wiring block
	// below now references the hoisted variable.
	// notifications-v1 D1: the capture decorator writes the notification_events
	// row in the same tx as every notifiable audit event (fail-closed).
	auditRepo := notifcapture.New(auditpostgres.NewAuditEventRepository())
	clientMailer, err := newClientMailer(ctx, pool, notificationsEmail, emailPace, auditRepo, slog.Default())
	if err != nil {
		slog.Error("client emails configuration invalid", "reason", err.Error())
		return staticFailure(startupClassConfig, "client emails configuration invalid", err)
	}
	interviewMailer, err := newInterviewMailer(ctx, pool, notificationsEmail, emailPace, slog.Default())
	if err != nil {
		slog.Error("interview emails configuration invalid", "reason", err.Error())
		return staticFailure(startupClassConfig, "interview emails configuration invalid", err)
	}
	interviewGuestHandler, err := newInterviewGuestHandler(pool, notificationsEmail, auditRepo)
	if err != nil {
		slog.Error("interview emails configuration invalid", "reason", err.Error())
		return staticFailure(startupClassConfig, "interview emails configuration invalid", err)
	}
	// embedded-auth-v1 D8: one configured provider (userinfo | cognito_getuser
	// | none) shared by the candidate and employer onboardings.
	identityProvider := newIdentityProvider(identityConfig, slog.Default())
	identityHandler := identityhttp.NewCandidateIdentityHandler(identityusecases.NewCandidateIdentity(identitypostgres.NewCandidateAccountStore(pool, auditRepo), identityProvider))

	// Feature wiring: companies (adapter -> use case -> handler).
	// The bootstrap repository opens the transaction that creates a company
	// AND its founding owner atomically (business rule: the creator is owner).
	//
	// Companies-write WU3 (design D15): NewCompanyRepository now takes the
	// pool, not a *db.Queries handle — the adapter is pool-owning so the
	// write paths (`UpdateCompany`, `SoftDeleteCompany`) can open their own
	// pgx.Tx for the inline close. The read paths borrow `db.New(r.pool)`
	// per call (semantically identical to the pre-WU3 `*db.Queries` shape).
	//
	// companies-audit WU2 (design D4): the constructor now also takes the
	// stateless audit adapter as the second argument; the audit append
	// runs inside the same `pgx.Tx` as the domain write (fail-closed
	// co-write). The `auditRepo` declaration was HOISTED above this
	// block (it used to live down by the applications wiring block)
	// so the constructor call has the variable in scope. The
	// applications wiring block continues to reference the same
	// `auditRepo` variable.
	companyRepo := postgres.NewCompanyRepository(pool, auditRepo)
	companyBootstrapRepo := postgres.NewCompanyBootstrapRepository(pool)
	geography := geopostgres.NewReader(queries)
	// Company logo (odd/tasks/company-logo-upload.md S5): APP_BASE_URL builds the
	// absolute logo URL. Optional at startup — unset or invalid only makes
	// PUT /v2/me/company/logo answer 503 (fail closed).
	logoBaseURL, err := runtimeconfig.LoadAppBaseURL(os.Getenv)
	if err != nil {
		// Static message, never the raw value.
		slog.Warn("company logo base URL unavailable", "reason", err.Error())
	}
	companyService := usecases.NewCompanyServiceWithBootstrap(companyRepo, identityUserRepo, companyBootstrapRepo, geography).WithLogo(companyRepo, logoBaseURL)
	companyHandler := companieshttp.NewCompanyHandler(companyService)

	// Feature wiring: company_members (adapter -> use case -> handler).
	// The membership service needs the same identity user repo as the
	// candidates slice so it can resolve the JWT subject per request
	// (design D6 — IDOR-resistant boundary). The companies repo is the
	// existing one above; the member handler's GetMyMembership fetches
	// the company record through it.
	memberRepo := postgres.NewCompanyMemberRepository(pool, auditRepo)
	memberService := usecases.NewCompanyMemberService(memberRepo, identityUserRepo, companyRepo, geography)
	// One store answers the setting endpoints and the capability flag, so both
	// use the same access rule.
	talentBase := talentbasepostgres.NewStore(pool, auditRepo)
	memberHandler := companieshttp.NewMemberHandler(memberService).WithTalentBaseAccess(talentBase)

	// Candidates wiring: candidates repo (pgxpool for the atomic
	// language-replace tx) -> service (uses identity user repo) ->
	// handler (reads JWT subject from context).
	candidateRepo := candidatespostgres.NewCandidateRepository(pool)
	candidateService := candidatesusecases.NewCandidateService(candidateRepo, identityUserRepo, geography)
	candidateHandler := candidateshttp.NewCandidateHandler(candidateService)
	// CV_STORAGE selects disk (CV_STORAGE_ROOT) or S3 (CV_S3_*). A disabled storage (disk without root) turns off only
	// CV routes, after their usual identity gates.
	var cvHandler *cvshttp.Handler
	var siteStorage sitesapp.Storage
	var movementStorage movementpostgres.Storage
	var manualStorage manualCVStorage
	var privateCVStorage cvs.Storage
	switch {
	case cvConfig.Mode == "s3":
		// Site media is on S3 too (enforced by the config): there is no shared disk root.
		s3CVStorage, err := cvss3.New(ctx, cvss3.Options{Bucket: cvConfig.Bucket, Region: cvConfig.Region, Prefix: cvConfig.Prefix, Endpoint: cvConfig.Endpoint, ForcePathStyle: cvConfig.ForcePathStyle})
		if err != nil {
			return staticFailure(startupClassStorage, "initialize private CV storage", err)
		}
		privateCVStorage = s3CVStorage
	case cvConfig.Root != "":
		localCVStorage, err := cvstorage.NewLocal(cvConfig.Root)
		if err != nil {
			return staticFailure(startupClassStorage, "initialize private CV storage", err)
		}
		defer localCVStorage.Close()
		privateCVStorage = localCVStorage
		// Disk-mode site media (images and hero videos) share the CV root and its flat 64-hex layout through their own
		// adapter (streamed video writes, seekable reads); the CV reconciliation keeps every company_site_media key.
		siteDisk, err := sitesdisk.New(cvConfig.Root)
		if err != nil {
			return staticFailure(startupClassStorage, "initialize site media storage", err)
		}
		defer siteDisk.Close()
		siteStorage = siteDisk
	}
	// Explicit allowlist; never log the root, the SDK config, endpoint or credentials.
	slog.Info("CV storage", "enabled", cvConfig.Enabled(), "mode", cvConfig.Mode, "bucket", cvConfig.Bucket, "region", cvConfig.Region, "prefix", cvConfig.Prefix)
	if privateCVStorage != nil {
		movementStorage = privateCVStorage
		manualStorage = manualCVStorage{local: privateCVStorage}
		cvHandler = cvshttp.NewHandler(cvspostgres.NewLibrary(pool, privateCVStorage), draftjson.Decode)
	}
	if siteConfig.Mode == "s3" {
		siteStorage, err = sitess3.New(ctx, sitess3.Options{Bucket: siteConfig.Bucket, Region: siteConfig.Region, Prefix: siteConfig.Prefix, Endpoint: siteConfig.Endpoint, ForcePathStyle: siteConfig.ForcePathStyle})
		if err != nil {
			return staticFailure(startupClassStorage, "initialize site media storage", err)
		}
	}
	// Explicit allowlist; never log the SDK config, endpoint or credentials.
	slog.Info("site media storage", "mode", siteConfig.Mode, "bucket", siteConfig.Bucket, "region", siteConfig.Region, "prefix", siteConfig.Prefix)
	// Placement and vacancy documents: the storage is built from DOCUMENT_* (its own root/prefix, never the CV or
	// site-media ones). The list route reads only the database and works without it; the routes that move files (later
	// slices) answer 503 document_storage_unavailable while it is nil.
	documentStorage, closeDocumentStorage, err := newDocumentStorage(ctx, documentConfig)
	if err != nil {
		return staticFailure(startupClassStorage, "initialize document storage", err)
	}
	defer closeDocumentStorage()
	// Q8: reconcile once at startup and then every 24 h, one instance at a time (advisory lock). Stopped, and waited for, on
	// shutdown before the storage and the pool are closed (deferred calls run last-in first); nil storage = disabled.
	stopDocumentReconcile := startDocumentReconcile(ctx, newDocumentReconcileScheduler(pool, documentStorage))
	defer stopDocumentReconcile()
	// notifications-v1 D4: fan-out of captured notification events, every 2 s in every instance (SKIP LOCKED). Stopped, and
	// waited for, on shutdown before the pool is closed (deferred calls run last-in first). notifications-v2 D8: with
	// NOTIFICATIONS_MAILER ≠ off the fan-out and the scheduler also create the email deliveries of the rows they insert.
	stopNotificationFanOut := startNotificationFanOut(ctx, newNotificationFanOut(pool, notificationsEmail.Enabled()))
	defer stopNotificationFanOut()
	// notifications-v1 D20: delivery and recruiter deadline items, once at startup and every 15 min, one instance at a time
	// (advisory lock notif_sc). Stopped, and waited for, on shutdown before the pool is closed (deferred calls run last-in first).
	stopNotificationSchedule := startNotificationSchedule(ctx, newNotificationScheduler(pool, notificationsEmail.Enabled()))
	defer stopNotificationSchedule()
	// notifications-v2 D12: the email sender loop, every 5 s in every instance (SKIP LOCKED + lease), only when
	// NOTIFICATIONS_MAILER ≠ off. Started after the fan-out and the scheduler; stopped first, and waited for (its in-flight
	// delivery finalizes), before the pool is closed (deferred calls run last-in first).
	if notificationSender != nil {
		stopNotificationSender := startNotificationSender(ctx, notificationSender)
		defer stopNotificationSender()
	}
	slog.Info("document storage", "enabled", documentConfig.Enabled(), "mode", documentConfig.Mode, "bucket", documentConfig.Bucket, "region", documentConfig.Region, "prefix", documentConfig.Prefix)
	draftStore := draftstore.NewStore(pool, auditRepo).WithMemberMutationGuard(postgres.LockMemberMutation).WithPsychometricDefault(emptyPsychometricProfile)
	// Carried replacement candidates trigger the same stage-entry effects (psychometric auto-send) as an intake.
	draftStore.WithStageEntryHook(entered{newPsychometricStageEntryHook(draftStore)}).WhenMarked(happened(automations.ChecklistDone))
	participationHandler := applicationsv2http.NewHandler(applicationsv2postgres.NewStore(pool, auditRepo, participationRules{}, draftStore).WithStageEntryHook(entered{newPsychometricStageEntryHook(draftStore)}), draftjson.Decode)

	// Jobs wiring: jobs repo (sqlc data layer over the same pool)
	// -> service -> handler. Public read slice — no identity user
	// repo, no JWT context, no RequireAuth (spec scenario "GET /jobs
	// is public"). The repo takes the *db.Queries handle, not the
	// raw pool, because the jobs read path is pure sqlc — no
	// candidate-style atomic-replace transaction is needed for a
	// read-only slice.
	jobRepo := jobspostgres.NewJobRepository(queries)
	jobService := jobsusecases.NewJobService(jobRepo)
	jobHandler := jobshttp.NewJobHandler(jobService)
	publicJobsHandler := jobshttp.NewPublicJobsHandler(publicjobs.NewCatalog(publicjobsstore.NewStore(queries)))

	// Private vacancy drafts wiring: the pool-owning draft store opens one
	// transaction per operation so authorization, the draft write, its audit
	// event and (for create) the idempotency record commit atomically. The
	// store owns the owner-or-active-tramo rule and every precondition; the HTTP
	// adapter is a thin transport over drafts.Store.
	boardStore := movementpostgres.NewStore(pool, auditRepo, movementContext{draftStore}, movementStorage, draftjson.Decode).WithStageEntryHook(entered{newPsychometricStageEntryHook(draftStore)})
	boardStore.WithCalendar(businesscalendar.IsBusinessDay)
	draftStore.WithColumnMover(boardStore.MoveOutOfColumn)
	// client-approval-v1 §2: what a client answered takes effect ten minutes later, every 5 s in every instance. Stopped, and
	// waited for, on shutdown before the pool is closed.
	stopClientAnswers := startNotificationFanOut(ctx, newClientAnswers(pool, boardStore, auditRepo))
	defer stopClientAnswers()
	// automations-v1 §4: what a rule waits for takes effect ten seconds later, in the same way.
	stopAutomations := startNotificationFanOut(ctx, newAutomations(pool, boardStore))
	defer stopAutomations()
	// column-questions-v1 §2.3: what the team answers takes effect ten seconds later too.
	stopApprovals := startNotificationFanOut(ctx, newApprovals(pool, boardStore, auditRepo))
	defer stopApprovals()
	stopClientMailer := startNotificationFanOut(ctx, clientMailer)
	defer stopClientMailer()
	stopInterviewMailer := startNotificationFanOut(ctx, interviewMailer)
	defer stopInterviewMailer()
	movementHandler := movementhttp.NewHandler(boardStore).WithManualCVPorts(manualCVInspector{}, manualStorage)
	candidatePoolHandler := poolhttp.NewHandler(poolapp.NewService(poolpostgres.NewStore(pool, auditRepo, poolStageNames).WithStorage(movementStorage))).WithManualCVPorts(manualCVInspector{}, manualStorage)
	draftHandler := jobshttp.NewDraftHandler(draftStore)
	draftV2Handler := jobshttp.NewDraftV2Handler(draftStore, draftStore, draftStore)
	draftListHandler := jobshttp.NewDraftListHandler(draftStore)
	pipelineHandler := jobshttp.NewPipelineHandler(draftStore)
	substatesHandler := jobshttp.NewSubstatesHandler(draftStore)
	checklistHandler := jobshttp.NewChecklistHandler(draftStore)
	checklistMarksHandler := jobshttp.NewChecklistMarksHandler(draftStore)
	deliveryHandler := jobshttp.NewDeliveryHandler(draftStore)
	managementHandler := jobshttp.NewManagementHandler(draftStore)
	publicationHandler := jobshttp.NewPublicationHandler(draftStore)
	lifecycleHandler := jobshttp.NewLifecycleHandler(draftStore)
	// The requester catalog shares the draft store's transactional gates.
	requesterHandler := jobshttp.NewRequesterHandler(draftStore)

	// Clients and contacts (client-approval-v1 §5.1).
	clientsHandler := newClientsHandler(pool, auditRepo)

	// Submissions (client-approval-v1 §5.2).
	submissionsSwitch, err := runtimeconfig.LoadClientSubmissionsSwitch(os.Getenv)
	if err != nil {
		return configFailure("client submissions configuration", err)
	}

	// Applications wiring: the pool-owning applications repo (D5/D9) +
	// the stateless audit adapter (already constructed above, before
	// the companies wiring block so the `companyRepo` constructor
	// could take it as its second arg — companies-audit WU2 / D4
	// hoist). Create/Transition open their own pool.Begin and co-write
	// the application write + the audit event append atomically
	// (fail-closed: an audit failure rolls the write back). The
	// service uses the identity user repo for the cognitoSub →
	// users.id resolution seam; the handler's per-method accessor
	// lets the composition root gate candidate-apply and recruiter
	// routes differently.
	applicationRepo := applicationspostgres.NewApplicationRepository(pool, auditRepo)
	applicationService := applicationsusecases.NewApplicationService(applicationRepo, identityUserRepo)
	applicationHandler := applicationshttp.NewApplicationHandler(applicationService)

	// Phase 6 D8 hoist: requireAuth + requireRecruiter are now used by
	// BOTH the /me/* subtree AND the jobs write route (PATCH /jobs/{id}),
	// so they're hoisted to run() scope; requireOwner is passed to newRouter.
	//
	// require-company-role-tombstone-gate slice: the same postgres
	// `*companyRepo` is reused as the narrow `CompanyLivenessRepository`
	// (`IsCompanyLive(ctx, companyID) (bool, error)`); the gate runs
	// after membership resolution and before role comparison so a
	// tombstoned or missing company returns 403 with reason
	// "company is inactive" before the handler runs. The same hoisted
	// instance is consumed at both `RequireCompanyRole` call sites
	// (`requireRecruiter` + `requireOwner`).
	requireAuth := identityhttp.RequireAuth(verifier)
	requireCandidate := identityhttp.RequireCandidateRole(identityUserRepo)
	requireRecruiter := identityhttp.RequireCompanyRole(identityUserRepo, memberRepo, companyRepo, valueobjects.RecruiterRole)
	requireOwner := identityhttp.RequireCompanyRole(identityUserRepo, memberRepo, companyRepo, valueobjects.OwnerRole)
	// Owners and stakeholders only (stakeholder-metrics-v1 §1.2): the metrics routes.
	requireMetricsViewer := identityhttp.RequireMetricsViewer(identityUserRepo, memberRepo, companyRepo)
	// Owners, recruiters and stakeholders (placement-vacancy-documents-v1): the documents read routes.
	requireDocumentReader := identityhttp.RequireDocumentReader(identityUserRepo, memberRepo, companyRepo)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	// Typed runtime configuration (WS6B-1a): conservative hardening
	// timeouts; server.New validates that every one of them is positive.
	cfg := runtimeconfig.DefaultServerConfig(":" + port)

	// Task 6.3 (ws6c-5a): every readiness ping samples the current pool
	// state. The metrics-owned decorator wraps the pool ONLY as the
	// readiness pinger passed through routerDeps.pool; every repository
	// above keeps the original *pgxpool.Pool. Each ping (success or
	// failure) samples pgxpool.Stat() exactly once and forwards the
	// acquired/idle/max counts to DBMetrics.ObservePool. Still no
	// exporter, no metrics endpoint, no background goroutine.
	poolPinger := runtimemetrics.NewDBObservedPinger(pool, func() (int32, int32, int32) {
		s := pool.Stat()
		return s.AcquiredConns(), s.IdleConns(), s.MaxConns()
	}, runtimemetrics.Default)

	// WS6B-1b-b: router.go owns the chi router; the composition root passes it.
	r := newRouter(routerDeps{
		siteHandler: newCompanySiteHandler(pool, auditRepo, siteStorage),
		requireAuth: requireAuth, requireRecruiter: requireRecruiter, requireOwner: requireOwner,
		requireMetricsViewer:                    requireMetricsViewer,
		requireDocumentReader:                   requireDocumentReader,
		documentHandler:                         newDocumentHandler(pool, draftStore, documentStorage),
		notificationsHandler:                    newNotificationsHandler(pool),
		candidateNotificationsHandler:           newCandidateNotificationsHandler(pool),
		notificationPreferencesHandler:          newNotificationPreferencesHandler(pool),
		avatarsHandler:                          newAvatarsHandler(pool),
		candidateNotificationPreferencesHandler: newCandidateNotificationPreferencesHandler(pool),
		notificationUnsubscribeHandler:          newNotificationUnsubscribeHandler(pool, notificationUnsubscribeSigner, notificationsunsubscribe.NewLimiter(notificationsunsubscribe.DefaultLimits(), nil)),
		stakeholderVacanciesHandler:             jobshttp.NewStakeholderVacanciesHandler(draftStore),
		metricsHandler:                          newMetricsHandler(newMetricsService(pool, auditRepo)),
		stakeholderInvitationHandler:            companieshttp.NewStakeholderInvitationHandler(usecases.NewStakeholderInvitationService(postgres.NewStakeholderInvitationRepository(pool, auditRepo), identityUserRepo)),
		requireCandidate:                        requireCandidate, identityHandler: identityHandler, sessionHandler: newSessionHandler(pool, auditRepo),
		cvHandler: cvHandler, participationHandler: participationHandler, movementHandler: movementHandler,
		candidatePoolHandler: candidatePoolHandler,
		talentBaseHandler:    talentbasehttp.NewHandler(talentbaseapp.NewService(talentBase)),
		requireTalentBase:    talentbasehttp.Gate(talentBase),
		companyHandler:       companyHandler, memberHandler: memberHandler,
		candidateHandler: candidateHandler, jobHandler: jobHandler, applicationHandler: applicationHandler,
		draftHandler: draftHandler, draftV2Handler: draftV2Handler, draftListHandler: draftListHandler,
		vacancyPermissionsHandler: jobshttp.NewVacancyPermissionsHandler(draftStore), teamHandler: jobshttp.NewTeamHandler(draftStore),
		offboardHandler:    jobshttp.NewOffboardHandler(draftStore),
		pipelineHandler:    pipelineHandler,
		substatesHandler:   substatesHandler,
		deliveryHandler:    deliveryHandler,
		managementHandler:  managementHandler,
		publicationHandler: publicationHandler,
		lifecycleHandler:   lifecycleHandler,
		publicJobsHandler:  publicJobsHandler,
		savedJobsHandler:   jobshttp.NewSavedJobsHandler(savedjobsstore.NewStore(pool)),
		requesterHandler:   requesterHandler, clientsHandler: clientsHandler, submissionsHandler: newSubmissionsHandler(boardStore, auditRepo, submissionsSwitch.Enabled()),
		portalHandler:      clientportal.NewHandler(clientportal.NewStore(pool, auditRepo, movementStorage), clientportal.NewLimiter(), draftjson.Decode),
		portalVacancies:    newPortalVacancies(pool, submissionsSwitch.Enabled()),
		inboxHandler:       newInboxHandler(pool),
		automationsHandler: newAutomationsHandler(boardStore),
		interviewsHandler:  newInterviewsHandler(pool, boardStore, auditRepo), interviewGuestHandler: interviewGuestHandler,
		processTemplateHandler: newProcessTemplateHandler(pool, auditRepo),
		vacancyTemplateHandler: jobshttp.NewVacancyTemplateHandler(draftStore),
		vacancyProcessHandler:  jobshttp.NewVacancyProcessHandler(draftStore),
		approverHandler:        jobshttp.NewApproverHandler(draftStore),
		approvalsHandler:       newApprovalsHandler(pool, boardStore, auditRepo),
		clientViewHandler:      jobshttp.NewClientViewHandler(draftStore),
		queries:                queries, pool: poolPinger, readinessTimeout: cfg.ReadinessTimeout,
		// Task 6.3 (design §8.3): compose the no-op HTTP metrics default —
		// zero-dependency, no exporter, no metrics endpoint in this change.
		httpMetrics: runtimemetrics.Default,
		// Task 6.3 (ws6c-4a): inject the readiness-boundary logger and the
		// shared no-op readiness gauge explicitly; health.Readyz keeps safe
		// nil defaults for both. Still no exporter, no metrics endpoint.
		readinessLogger: slog.Default(), readinessMetrics: runtimemetrics.Default,

		psychometricProfileHandler:     newPsychometricProfileHandler(pool, draftStore),
		psychometricInvitationsHandler: newPsychometricInvitationsHandler(pool, draftStore),
		psychometricAssessmentHandler:  newPsychometricAssessmentHandler(pool, draftStore),
		publicAssessmentLimit:          ratelimit.NewAssessment(ratelimit.DefaultLimits(), trustedProxies, nil).Middleware,
		requestMeta:                    requestmeta.Middleware(requestmeta.Config{ProxySecret: auditProxySecret, TrustedProxies: trustedProxies}),
		checklistHandler:               checklistHandler,
		checklistMarksHandler:          checklistMarksHandler,
		fieldsHandler:                  movementhttp.NewFieldsHandler(boardStore),
		auditHandler:                   newAuditHandler(pool, auditRepo),
	})
	// Hardened server + lifecycle from the runtime packages (WS6B-1a):
	// Run serves until ctx is cancelled, drains with the configured
	// deadline, and force-closes only if the drain deadline expires.
	srv, err := server.New(cfg, r)
	if err != nil {
		return configFailure("server configuration", err)
	}
	// Task 6.3 (ws6c-3a): one structured startup event with an explicit
	// non-secret allowlist (address, effective timeouts, enforced JSON body
	// cap), after server.New validates the config and before server.Run.
	// Replaces the former addr-only slog.Info("listening", ...) record.
	logStartupConfig(slog.Default(), cfg, startupMaxJSONBodyBytes)
	if err := server.Run(ctx, srv, cfg.DrainTimeout); err != nil {
		return serverRunFailure(err)
	}
	return nil
}

// startupMaxJSONBodyBytes is the currently enforced 1 MiB JSON request-body
// cap, reported at startup. It is deliberately NOT a centralization: each
// JSON-accepting feature handler compiles its own identical constant, and
// TestBodyLimitBinding_Guarded pins every copy to the same value so the
// startup event stays truthful (changing any copy without the others fails).
const startupMaxJSONBodyBytes int64 = 1_048_576

// logStartupConfig emits the single structured startup event: an explicit
// allowlist of effective, non-secret values — the listen address, every
// server/readiness/drain timeout (canonical time.Duration.String() form), and
// the numeric JSON request-body cap. It accepts only these narrow typed
// inputs, structurally preventing any environment map, DSN, JWT/JWKS/PEM or
// token material, arbitrary config object, or raw error from leaking into
// the record.
func logStartupConfig(logger *slog.Logger, cfg runtimeconfig.ServerConfig, maxBodyBytes int64) {
	logger.Info("startup",
		"event", "startup",
		"action", "startup_config",
		"addr", cfg.Addr,
		"read_header_timeout", cfg.ReadHeaderTimeout.String(),
		"read_timeout", cfg.ReadTimeout.String(),
		"write_timeout", cfg.WriteTimeout.String(),
		"idle_timeout", cfg.IdleTimeout.String(),
		"readiness_timeout", cfg.ReadinessTimeout.String(),
		"drain_timeout", cfg.DrainTimeout.String(),
		"max_json_body_bytes", maxBodyBytes,
	)
}

// documentAccess adapts the draft store's vacancy authorization and idempotency bookkeeping to the documents store's
// ports. The documents feature cannot import the jobs feature (archguard), so this composition root translates the results
// and the draft errors into the documents sentinels the HTTP layer maps to the catalog.
type documentAccess struct{ drafts *draftstore.Store }

func (a documentAccess) AuthorizeDocuments(ctx context.Context, tx pgx.Tx, companyID, actorID, draftID uuid.UUID) (documentspostgres.Access, error) {
	access, err := a.drafts.AuthorizeDocuments(ctx, tx, companyID, actorID, draftID)
	if err != nil {
		return documentspostgres.Access{}, mapDocumentAccessError(err)
	}
	return documentspostgres.Access{Role: access.Role, CanManage: access.CanManage}, nil
}

func (a documentAccess) AuthorizeDocumentsManage(ctx context.Context, tx pgx.Tx, companyID, actorID, draftID uuid.UUID, lock bool) (documentspostgres.Access, error) {
	access, err := a.drafts.AuthorizeDocumentsManage(ctx, tx, companyID, actorID, draftID, lock)
	if err != nil {
		return documentspostgres.Access{}, mapDocumentAccessError(err)
	}
	return documentspostgres.Access{Role: access.Role, CanManage: access.CanManage}, nil
}

func (documentAccess) Replay(ctx context.Context, tx pgx.Tx, companyID, actorID uuid.UUID, key string, fingerprint []byte) ([]byte, bool, error) {
	body, found, err := draftstore.ReplayDocumentUpload(ctx, tx, companyID, actorID, key, fingerprint)
	if errors.Is(err, drafts.ErrIdempotencyConflict) {
		return nil, false, documentsapp.ErrIdempotencyConflict
	}
	return body, found, err
}

func (documentAccess) Record(ctx context.Context, tx pgx.Tx, companyID, actorID uuid.UUID, key string, fingerprint, body []byte) error {
	return draftstore.RecordDocumentUpload(ctx, tx, companyID, actorID, key, fingerprint, body)
}

// mapDocumentAccessError maps the draft authorization errors onto the documents sentinels; any other error (a failed
// query) passes through and becomes the generic 500.
func mapDocumentAccessError(err error) error {
	switch {
	case errors.Is(err, drafts.ErrNotFound):
		return documentsapp.ErrScopeNotFound
	case errors.Is(err, drafts.ErrTeamAccessEnded):
		return documentsapp.ErrTeamAccessEnded
	case errors.Is(err, drafts.ErrForbidden):
		return documentsapp.ErrForbidden
	case errors.Is(err, drafts.ErrUnauthenticated):
		return documentsapp.ErrUnauthenticated
	case errors.Is(err, drafts.ErrCompanyInactive):
		return documentsapp.ErrCompanyInactive
	case errors.Is(err, drafts.ErrCompanyNotActive):
		return documentsapp.ErrCompanyNotActive
	}
	return err
}

// emptyPsychometricProfile is the one of a vacancy that nobody configured: a template only adds which columns send the test.
func emptyPsychometricProfile() ([]byte, error) { return json.Marshal(psychometricprofile.Empty()) }

func newProcessTemplateHandler(pool *pgxpool.Pool, events auditrepositories.AuditEventRepository) *jobshttp.ProcessTemplateHandler {
	return jobshttp.NewProcessTemplateHandler(draftstore.NewProcessTemplateStore(pool, events))
}

// newDocumentHandler composes the documents routes over the pool, the draft authorization and the (possibly nil) storage.
// tune adjusts the store before it is shared (tests use it for a small overview cap).
func newDocumentHandler(pool *pgxpool.Pool, draftStore *draftstore.Store, storage documentsapp.Storage, tune ...func(*documentspostgres.Store)) *documentshttp.Handler {
	access := documentAccess{drafts: draftStore}
	store := documentspostgres.NewStore(pool, access, access, notifcapture.New(auditpostgres.NewAuditEventRepository()), storage).WithStages(documentStages)
	for _, adjust := range tune {
		adjust(store)
	}
	return documentshttp.NewHandler(store, documentsapp.NewService(storage, store))
}

// newDocumentStorage builds the documents storage of cfg. A disabled configuration returns a nil storage and a
// no-op closer, so the rest of the API is unaffected. Initialization errors are static: no path, bucket or SDK detail.
func newDocumentStorage(ctx context.Context, cfg runtimeconfig.DocumentStorageConfig) (documentsapp.Storage, func(), error) {
	switch {
	case !cfg.Enabled():
		return nil, func() {}, nil
	case cfg.Mode == "s3":
		storage, err := documentss3.New(ctx, documentss3.Options{Bucket: cfg.Bucket, Region: cfg.Region, Prefix: cfg.Prefix, Endpoint: cfg.Endpoint, ForcePathStyle: cfg.ForcePathStyle})
		if err != nil {
			return nil, nil, errors.New("initialize document storage")
		}
		return storage, func() {}, nil
	default:
		storage, err := documentsstorage.NewLocal(cfg.Root)
		if err != nil {
			return nil, nil, errors.New("initialize document storage")
		}
		return storage, func() { _ = storage.Close() }, nil
	}
}
