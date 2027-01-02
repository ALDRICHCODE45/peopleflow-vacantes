// router.go owns chi router construction, middleware, health, and feature registrations;
// main.go stays the composition root, wiring via routerDeps.
package main

import (
	"context"
	avatarshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/avatars/infrastructure/http"
	"log/slog"
	"net/http"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	applicationshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http"
	movementhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http/board"
	poolhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http/pool"
	applicationsv2http "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/http/v2"
	approvalshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/approvals/infrastructure/http"
	audithttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/infrastructure/http"
	automationshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/automations/infrastructure/http"
	candidateshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/http"
	cvshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/candidates/infrastructure/http/cvs"
	catalogshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/catalogs/infrastructure/http"
	clientshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/infrastructure/http"
	companieshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/infrastructure/http"
	talentbasehttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/infrastructure/http/talentbase"
	siteshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companysites/infrastructure/http"
	documentshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/documents/infrastructure/http"
	geohttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/geo/infrastructure/http"
	geopostgres "github.com/aldrichcode45/peopleflow-vacantes/internal/features/geo/infrastructure/postgres"
	identityhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/infrastructure/http"
	inboxhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/infrastructure/http"
	industrieshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/industries/infrastructure/http"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/guest"
	interviewshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/infrastructure/http"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	jobshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/http"
	metricshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/metrics/infrastructure/http"
	notificationsinbox "github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/inbox"
	notificationspreferences "github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/preferences"
	notificationsunsubscribe "github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/unsubscribe"
	profilehttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/psychometrics/infrastructure/http"
	clientportal "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/clientportal"
	submissionshttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/infrastructure/http"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/health"
	rtmetrics "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/metrics"
	runtimemw "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/middleware"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/ratelimit"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/requestmeta"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
)

// routerDeps = the composition root's explicit dependencies (gates built in main.go,
// handlers, health ports); no globals, no init().
type routerDeps struct {
	siteHandler      *siteshttp.Handler
	requireAuth      func(http.Handler) http.Handler
	requireCandidate func(http.Handler) http.Handler
	identityHandler  *identityhttp.CandidateIdentityHandler
	requireRecruiter func(http.Handler) http.Handler
	requireOwner     func(http.Handler) http.Handler
	// requireMetricsViewer passes owners and stakeholders; it guards the
	// company metrics routes (stakeholder-metrics-v1 §3, slice 3c).
	requireMetricsViewer func(http.Handler) http.Handler
	// metricsHandler serves the company metrics read API (§3).
	metricsHandler *metricshttp.Handler
	// stakeholderVacanciesHandler serves the stakeholder's own vacancy list (placement-vacancy-documents-v1, P7c) behind requireMetricsViewer.
	stakeholderVacanciesHandler *jobshttp.StakeholderVacanciesHandler
	// vacancyPermissionsHandler answers which listed vacancies the caller may manage (vacancy-permissions-v1).
	vacancyPermissionsHandler *jobshttp.VacancyPermissionsHandler
	// requireDocumentReader passes owners, recruiters and stakeholders; it guards the read
	// routes of placement and vacancy documents (placement-vacancy-documents-v1 «Authorization»).
	requireDocumentReader func(http.Handler) http.Handler
	// documentHandler serves the documents routes; its store re-checks the vacancy access.
	documentHandler *documentshttp.Handler
	// notificationsHandler serves the member notifications API (notifications-v1 N4, N5)
	// behind requireDocumentReader; its store scopes every read to the session user and company.
	notificationsHandler *notificationsinbox.Handler
	// candidateNotificationsHandler serves the candidate notifications API (notifications-v1 N6)
	// behind requireCandidate; its store scopes every read and mark to the session's candidate rows.
	candidateNotificationsHandler *notificationsinbox.Handler
	// notificationPreferencesHandler serves the member preferences (notifications-v2 §Preferences)
	// behind requireDocumentReader; key = session user + CompanyContext company.
	notificationPreferencesHandler *notificationspreferences.Handler
	// avatarsHandler serves the faces of the members (avatars-v1).
	avatarsHandler *avatarshttp.Handler
	// candidateNotificationPreferencesHandler serves the candidate preferences behind
	// requireCandidate; key = the session's candidate account, company NULL.
	candidateNotificationPreferencesHandler *notificationspreferences.Handler
	// notificationUnsubscribeHandler serves the public one-click unsubscribe (notifications-v2
	// §Unsubscribe): no session, the HMAC token is the only credential. It carries its own limiter
	// (invalid tokens per requestmeta client IP, valid tokens per preference key).
	notificationUnsubscribeHandler *notificationsunsubscribe.Handler
	// stakeholderInvitationHandler serves the invitation routes (§1.3).
	stakeholderInvitationHandler *companieshttp.StakeholderInvitationHandler
	companyHandler               *companieshttp.CompanyHandler
	memberHandler                *companieshttp.MemberHandler
	candidateHandler             *candidateshttp.CandidateHandler
	publicJobsHandler            *jobshttp.PublicJobsHandler
	savedJobsHandler             *jobshttp.SavedJobsHandler
	jobHandler                   *jobshttp.JobHandler
	draftHandler                 *jobshttp.DraftHandler
	draftV2Handler               *jobshttp.DraftV2Handler
	teamHandler                  *jobshttp.TeamHandler
	offboardHandler              *jobshttp.OffboardHandler
	draftListHandler             *jobshttp.DraftListHandler
	pipelineHandler              *jobshttp.PipelineHandler
	substatesHandler             *jobshttp.SubstatesHandler
	deliveryHandler              *jobshttp.DeliveryHandler
	managementHandler            *jobshttp.ManagementHandler
	publicationHandler           *jobshttp.PublicationHandler
	lifecycleHandler             *jobshttp.LifecycleHandler
	requesterHandler             *jobshttp.RequesterHandler
	applicationHandler           *applicationshttp.ApplicationHandler
	cvHandler                    *cvshttp.Handler
	participationHandler         *applicationsv2http.Handler
	movementHandler              *movementhttp.Handler
	candidatePoolHandler         *poolhttp.Handler
	talentBaseHandler            *talentbasehttp.Handler
	// requireTalentBase gates the company-wide candidate routes after the role gate.
	requireTalentBase func(http.Handler) http.Handler
	queries           *db.Queries
	pool              health.Pinger
	readinessTimeout  time.Duration
	// httpMetrics = the no-op HTTP metrics default composed by the
	// composition root (main.go); RequestObservability also defaults the
	// completion logger to slog.Default() when nil. No exporter/endpoint.
	httpMetrics rtmetrics.HTTPMetrics
	// readinessLogger/readinessMetrics = the readiness-boundary observability
	// dependencies (Task 6.3, ws6c-4a); health.Readyz applies safe nil
	// defaults (slog.Default / no-op) when either is nil. The metrics value
	// is the shared no-op default composed by the composition root (main.go).
	// No exporter/endpoint.
	readinessLogger  *slog.Logger
	readinessMetrics rtmetrics.ReadinessMetrics

	psychometricAssessmentHandler  *profilehttp.AssessmentHandler
	psychometricProfileHandler     *profilehttp.Handler
	psychometricInvitationsHandler *profilehttp.InvitationsHandler
	// publicAssessmentLimit guards only the public token prefix (B8).
	publicAssessmentLimit func(http.Handler) http.Handler
	// requestMeta stores the audit request metadata (client IP, browser, IP
	// source) in the context of every request (audit-log-v1 §4).
	requestMeta            func(http.Handler) http.Handler
	checklistHandler       *jobshttp.ChecklistHandler
	checklistMarksHandler  *jobshttp.ChecklistMarksHandler
	sessionHandler         *identityhttp.SessionHandler     // BFF sign-in/sign-out reports (audit-log-v1 §3)
	auditHandler           *audithttp.Handler               // owner-only audit screen API (audit-log-v1 §8)
	clientsHandler         *clientshttp.Handler             // clients and contacts (client-approval-v1 §5.1)
	submissionsHandler     *submissionshttp.Handler         // send candidates to client (client-approval-v1 §5.2)
	portalHandler          *clientportal.Handler            // portal access (client-approval-v1 §6)
	inboxHandler           *inboxhttp.Handler               // recruiter inbox (recruiter-inbox-v1)
	automationsHandler     *automationshttp.Handler         // what a rule did or proposed (automations-v1 §4)
	interviewsHandler      *interviewshttp.Handler          // interview scheduling (interviews-v1 §2)
	interviewGuestHandler  *guest.Handler                   // the page of whoever is invited (interviews-v1 §3)
	processTemplateHandler *jobshttp.ProcessTemplateHandler // process templates (process-templates-v1 §3)
	vacancyTemplateHandler *jobshttp.VacancyTemplateHandler // what a vacancy has of a template (§4)
	vacancyProcessHandler  *jobshttp.VacancyProcessHandler  // the process of a vacancy (vacancy-process-v1 §2)
	approverHandler        *jobshttp.ApproverHandler        // who approves candidates (column-questions-v1 §2.2)
	approvalsHandler       *approvalshttp.Handler           // team approval requests (column-questions-v1 §2.3)
	clientViewHandler      *jobshttp.ClientViewHandler      // client portal config (client-portal-v1 §6)
	portalVacancies        *clientportal.Vacancies          // what the client sees of their vacancies (client-portal-v1 §5)
	fieldsHandler          *movementhttp.FieldsHandler      // process field values (process-fields-v1 §3)
}

// newRouter builds the chi router: middleware, health, all feature registrations
// (exact multiset pinned by TestRouteTopology_ExactRegistrations).
func newRouter(d routerDeps) chi.Router {
	// A missing composition dependency fails closed, never grants candidate access.
	if d.requireCandidate == nil {
		d.requireCandidate = identityhttp.RequireCandidateRole(nil)
	}
	// The talent base is never served ungated: a missing gate refuses everyone.
	if d.requireTalentBase == nil {
		d.requireTalentBase = refuseTalentBase
	}
	// Metrics are never served ungated: a missing gate refuses everyone.
	if d.requireMetricsViewer == nil {
		d.requireMetricsViewer = refuseMetrics
	}
	// Documents are never served ungated: a missing read gate refuses everyone.
	if d.requireDocumentReader == nil {
		d.requireDocumentReader = refuseDocuments
	}
	// The public assessment prefix is never served unlimited.
	if d.publicAssessmentLimit == nil {
		d.publicAssessmentLimit = ratelimit.NewAssessment(ratelimit.DefaultLimits(), nil, nil).Middleware
	}
	// Without a composed handler (no keys) the public unsubscribe refuses every
	// token without touching the database, still limited (default limits).
	if d.notificationUnsubscribeHandler == nil {
		d.notificationUnsubscribeHandler = notificationsunsubscribe.NewHandler(nil, nil, nil)
	}
	// Audit metadata always exists; without a composed secret it is peer only.
	if d.requestMeta == nil {
		d.requestMeta = requestmeta.Middleware(requestmeta.Config{})
	}
	r := chi.NewRouter()
	// Task 6.3 production wiring (design §8.3): RequestID runs FIRST (the
	// completion record's request_id is read from the request context, never
	// a second generated ID), RequestObservability wraps Recoverer/handlers
	// so each request emits exactly one structured completion record and one
	// bounded metrics observation. chi's legacy middleware.Logger is removed:
	// it duplicated per-request logging now owned by RequestObservability.
	// requestMeta runs right after RequestID and before every auth gate.
	r.Use(middleware.RequestID, d.requestMeta, runtimemw.RequestObservability(nil, d.httpMetrics), middleware.Recoverer)

	// Health (§8.1): static liveness; readiness pings once under the timeout.
	r.Get("/healthz", health.Healthz(d.pool))
	r.Get("/readyz", health.Readyz(d.pool, d.readinessTimeout, d.readinessLogger, d.readinessMetrics))

	// The ONLY industries registration (TestIndustriesRoute_SingleCanonicalRegistration).
	industrieshttp.RegisterRoutes(r, d.queries)
	// Public reference lookups stay outside authentication and NoStore groups.
	geohttp.RegisterRoutes(r, geopostgres.NewReader(d.queries))
	r.Get("/v2/catalogs/languages", catalogshttp.Languages)

	// GET /{id} is a public profile; POST behind RequireAuth (creator becomes owner).
	companyHandlers := d.companyHandler.CompanyHandlers()
	r.Get("/companies/{id}", companyHandlers.GetCompany)
	r.With(d.requireAuth).Post("/companies", companyHandlers.CreateCompany)

	// /jobs is the public-read job board (spec: "GET /jobs is public").
	r.Mount("/jobs", d.jobHandler.Routes())
	// Additive anonymous catalog. Deliberately outside private NoStore/auth groups.
	r.Get("/v2/company-sites/media/{id}", d.siteHandler.GetMedia)
	r.Get("/v2/company-sites/{slug}", d.siteHandler.Public)
	r.Get("/v2/jobs", d.publicJobsHandler.List)
	r.Get("/v2/jobs/{id}", d.publicJobsHandler.Get)
	r.Get("/v2/jobs/{id}/screening", d.publicJobsHandler.Screening)
	r.Group(func(r chi.Router) {
		r.Use(profilehttp.AssessmentPrivacy, d.publicAssessmentLimit)
		// Unmatched paths and methods under a token stay limited and private.
		// Registered first: chi's Handle covers every method of the pattern, and
		// the method routes below then override it for their own methods.
		r.Handle("/v2/assessments/{token}", http.HandlerFunc(publicAssessmentNotFound))
		r.Handle("/v2/assessments/{token}/*", http.HandlerFunc(publicAssessmentNotFound))
		r.Get("/v2/assessments/{token}", d.psychometricAssessmentHandler.Get)
		r.Post("/v2/assessments/{token}/consent", d.psychometricAssessmentHandler.Consent)
		r.Post("/v2/assessments/{token}/finish", d.psychometricAssessmentHandler.Finish)
		r.Get("/v2/assessments/{token}/items", d.psychometricAssessmentHandler.Items)
		r.Put("/v2/assessments/{token}/answers/{position}", d.psychometricAssessmentHandler.Put)
		r.Delete("/v2/assessments/{token}/answers/{position}", d.psychometricAssessmentHandler.Delete)
	})
	// Public one-click unsubscribe (notifications-v2 D16, D17, §Unsubscribe): outside every auth gate, no
	// cookies or session read; the HMAC token is the only credential. Private (no-store, no-referrer); the
	// handler limits invalid tokens per requestmeta client IP (L6) and valid ones per token. GET never writes.
	r.Group(func(r chi.Router) {
		r.Use(notificationsunsubscribe.Privacy)
		r.Get("/v2/notifications/unsubscribe", d.notificationUnsubscribeHandler.Get)
		r.Post("/v2/notifications/unsubscribe", d.notificationUnsubscribeHandler.Post)
	})
	r.Group(func(r chi.Router) {
		r.Use(profilehttp.AssessmentPrivacy, d.requireAuth, d.requireCandidate)
		r.Get("/v2/me/assessments", d.psychometricAssessmentHandler.List)
		r.Get("/v2/me/assessments/{iid}", d.psychometricAssessmentHandler.Get)
		r.Post("/v2/me/assessments/{iid}/consent", d.psychometricAssessmentHandler.Consent)
		r.Post("/v2/me/assessments/{iid}/finish", d.psychometricAssessmentHandler.Finish)
		r.Get("/v2/me/assessments/{iid}/items", d.psychometricAssessmentHandler.Items)
		r.Put("/v2/me/assessments/{iid}/answers/{position}", d.psychometricAssessmentHandler.Put)
		r.Delete("/v2/me/assessments/{iid}/answers/{position}", d.psychometricAssessmentHandler.Delete)
	})
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireCandidate)
		r.Get("/v2/me/saved-jobs/ids", d.savedJobsHandler.IDs)
		r.Get("/v2/me/saved-jobs", d.savedJobsHandler.List)
		r.Put("/v2/me/saved-jobs/{jobId}", d.savedJobsHandler.Save)
		r.Delete("/v2/me/saved-jobs/{jobId}", d.savedJobsHandler.Remove)
		r.Delete("/v2/me/saved-jobs", d.savedJobsHandler.RemoveClosed)
		r.Get("/v2/me/cvs", d.cvHandler.List)
		r.Post("/v2/me/cvs", d.cvHandler.Upload)
		r.Patch("/v2/me/cvs/{id}", d.cvHandler.Rename)
		r.Delete("/v2/me/cvs/{id}", d.cvHandler.Remove)
		r.Get("/v2/me/cvs/{id}/file", d.cvHandler.File)
		r.Post("/v2/jobs/{id}/applications", d.participationHandler.Apply)
		r.Get("/v2/me/applications", d.participationHandler.List)
		r.Put("/v2/me/applications/{id}/message-read", d.participationHandler.MarkMessageRead)
	})

	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireRecruiter)
		r.Get("/v2/me/company/site", d.siteHandler.Get)
		r.Put("/v2/me/company/site/draft", d.siteHandler.Put)
		r.Post("/v2/me/company/site/media", d.siteHandler.UploadMedia)
		// Direct hero video upload (browser → S3 presigned PUT): issue, then complete.
		r.Post("/v2/me/company/site/media/uploads", d.siteHandler.IssueUpload)
		r.Post("/v2/me/company/site/media/uploads/{id}/complete", d.siteHandler.CompleteUpload)
		r.Get("/v2/me/company/site/slug-availability", d.siteHandler.SlugAvailability)
	})

	// Talent base visibility (contract talent-base-visibility-v1): any member
	// reads it, only the owner replaces it.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireRecruiter)
		r.Get("/v2/me/company/talent-base-visibility", d.talentBaseHandler.Get)
	})
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireOwner)
		r.Put("/v2/me/company/talent-base-visibility", d.talentBaseHandler.Put)
	})
	// Process templates (process-templates-v1 §3): recruiter reads, owner writes.
	if d.processTemplateHandler != nil {
		r.Group(func(r chi.Router) {
			r.Use(identityhttp.NoStore, d.requireAuth)
			r.Group(func(r chi.Router) {
				r.Use(d.requireRecruiter)
				r.Get("/v2/me/company/process-templates", d.processTemplateHandler.List)
				r.Get("/v2/me/company/job-drafts/{id}/process-template", d.vacancyTemplateHandler.Get)
				r.Put("/v2/me/company/job-drafts/{id}/process-template", d.vacancyTemplateHandler.Put)
				r.Put("/v2/me/company/job-drafts/{id}/automations/{stage_id}/{kind}", d.vacancyTemplateHandler.Adjust)
				r.Get("/v2/me/company/job-drafts/{id}/approver", d.approverHandler.Get)
				r.Put("/v2/me/company/job-drafts/{id}/approver", d.approverHandler.Put)
				// Whoever works the vacancy sees its map; only the owner makes a template of it.
				r.Get("/v2/me/company/job-drafts/{id}/as-template", d.vacancyTemplateHandler.AsTemplate)
				r.Get("/v2/me/company/job-drafts/{id}/process", d.vacancyProcessHandler.Get)
				r.Put("/v2/me/company/job-drafts/{id}/process", d.vacancyProcessHandler.Put)
				r.Post("/v2/me/company/job-drafts/{id}/process/preview", d.vacancyProcessHandler.Preview)
			})
			r.Group(func(r chi.Router) {
				r.Use(d.requireOwner)
				r.Post("/v2/me/company/process-templates", d.processTemplateHandler.Create)
				r.Put("/v2/me/company/process-templates/{id}", d.processTemplateHandler.Change)
				r.Post("/v2/me/company/process-templates/{id}/archive", d.processTemplateHandler.Archive)
				r.Put("/v2/me/company/process-template-uses", d.processTemplateHandler.Assign)
			})
		})
	}

	// Client portal configuration (client-portal-v1 §6): recruiter reads and writes.
	if d.clientViewHandler != nil {
		r.Group(func(r chi.Router) {
			r.Use(identityhttp.NoStore, d.requireAuth, d.requireRecruiter)
			r.Get("/v2/me/company/job-drafts/{id}/client", d.clientViewHandler.Get)
			r.Put("/v2/me/company/job-drafts/{id}/client/contacts/{contact}", d.clientViewHandler.Share)
			r.Put("/v2/me/company/job-drafts/{id}/client-view", d.clientViewHandler.Change)
		})
	}

	// Company logo (odd/tasks/company-logo-upload.md S5-S6): owner only, NoStore
	// before the gates so their rejections are uncacheable too.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireOwner)
		r.Put("/v2/me/company/logo", companyHandlers.PutLogo)
		r.Delete("/v2/me/company/logo", companyHandlers.DeleteLogo)
	})

	// Audit screen (audit-log-v1 §8): owner only, every response uncacheable,
	// the export streams a CSV and is itself audited.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireOwner)
		r.Get("/v2/me/company/audit-events", d.auditHandler.List)
		r.Get("/v2/me/company/audit-events/types", d.auditHandler.Types)
		r.Get("/v2/me/company/audit-events/actors", d.auditHandler.Actors)
		r.Get("/v2/me/company/audit-events/vacancies", d.auditHandler.Vacancies)
		r.Post("/v2/me/company/audit-events/export", d.auditHandler.Export)
	})

	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireOwner)
		r.Post("/v2/me/company/site/publish", d.siteHandler.Publish)
		r.Post("/v2/me/company/site/unpublish", d.siteHandler.Unpublish)
	})

	// Gated writes on the ROOT router (outside the public mount), each with
	// requireAuth + requireRecruiter (routing-split defense).
	jobHandlers := d.jobHandler.JobHandlers()
	r.With(d.requireAuth, d.requireRecruiter).Patch("/jobs/{id}", jobHandlers.UpdateJob)
	r.With(d.requireAuth, d.requireRecruiter).Post("/jobs", jobHandlers.CreateJob)
	r.With(d.requireAuth, d.requireRecruiter).Delete("/jobs/{id}", jobHandlers.SoftDeleteJob)

	// Stakeholder invitations (stakeholder-metrics-v1 §1.3): the owner creates,
	// lists and revokes; any signed-in user accepts.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireOwner)
		r.Post("/v2/me/company/stakeholder-invitations", d.stakeholderInvitationHandler.Create)
		r.Get("/v2/me/company/stakeholder-invitations", d.stakeholderInvitationHandler.List)
		r.Delete("/v2/me/company/stakeholder-invitations/{id}", d.stakeholderInvitationHandler.Revoke)
	})

	// Company metrics (stakeholder-metrics-v1 §3, v2 §4 sections, §5 lists,
	// §8 exports): owners and stakeholders read; detail reads and exports with
	// candidate names audit themselves.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireMetricsViewer)
		r.Get("/v2/me/company/metrics/summary", d.metricsHandler.Summary)
		r.Get("/v2/me/company/metrics/closures", d.metricsHandler.Closures)
		r.Get("/v2/me/company/metrics/compliance", d.metricsHandler.Compliance)
		r.Get("/v2/me/company/metrics/delays", d.metricsHandler.Delays)
		r.Get("/v2/me/company/metrics/origin", d.metricsHandler.Origin)
		r.Get("/v2/me/company/metrics/recruiters", d.metricsHandler.Recruiters)
		r.Get("/v2/me/company/metrics/recruiters/{userId}", d.metricsHandler.Recruiter)
		r.Get("/v2/me/company/metrics/vacancies", d.metricsHandler.Vacancies)
		r.Get("/v2/me/company/metrics/reassignments", d.metricsHandler.Reassignments)
		r.Get("/v2/me/company/metrics/vacancies/{draftId}/deliveries", d.metricsHandler.Deliveries)
		r.Get("/v2/me/company/metrics/vacancies/{draftId}/placements", d.metricsHandler.Placements)
		r.Get("/v2/me/company/metrics/deliveries", d.metricsHandler.DeliveryList)
		r.Get("/v2/me/company/metrics/placements", d.metricsHandler.PlacementList)
		r.Get("/v2/me/company/metrics/deliveries/export", d.metricsHandler.Export("deliveries"))
		r.Get("/v2/me/company/metrics/vacancies/export", d.metricsHandler.Export("vacancies"))
		r.Get("/v2/me/company/metrics/placements/export", d.metricsHandler.Export("placements"))
		r.Get("/v2/me/company/metrics/reassignments/export", d.metricsHandler.Export("reassignments"))
		r.Get("/v2/me/company/metrics/pipeline", d.metricsHandler.Pipeline)
		r.Get("/v2/me/company/metrics/delivery-time", d.metricsHandler.DeliveryTime)
		r.Get("/v2/me/company/metrics/clients", d.metricsHandler.Clients)
		r.Get("/v2/me/company/metrics/process", d.metricsHandler.Process)
		r.Get("/v2/me/company/metrics/process-people", d.metricsHandler.ProcessPeople)
		r.Get("/v2/me/company/metrics/process-people/export", d.metricsHandler.Export("process-people"))
		r.Get("/v2/me/company/metrics/candidates", d.metricsHandler.CandidateList)
		r.Get("/v2/me/company/metrics/applications", d.metricsHandler.ApplicationList)
		r.Get("/v2/me/company/metrics/candidates/export", d.metricsHandler.Export("candidates"))
		r.Get("/v2/me/company/metrics/applications/export", d.metricsHandler.Export("applications"))
	})

	// Member notifications (notifications-v1 D18, N4, N5): owners, recruiters and stakeholders
	// (the documents read gate); grouped list with attention, the bell counter, read / unread /
	// read-all marks and the filter facets. Reads and marks are not audited (D23). Personal
	// preferences (notifications-v2 D1–D5, D23): the member catalog for every role of the gate,
	// keyed by the session user and the CompanyContext company; not audited.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireDocumentReader)
		r.Get("/v2/me/company/notifications", d.notificationsHandler.List)
		r.Get("/v2/me/company/notifications/unread-count", d.notificationsHandler.UnreadCount)
		r.Post("/v2/me/company/notifications/read", d.notificationsHandler.Read)
		r.Post("/v2/me/company/notifications/unread", d.notificationsHandler.Unread)
		r.Post("/v2/me/company/notifications/read-all", d.notificationsHandler.ReadAll)
		r.Get("/v2/me/company/notifications/facets", d.notificationsHandler.Facets)
		r.Get("/v2/me/company/notifications/preferences", d.notificationPreferencesHandler.Get)
		r.Put("/v2/me/company/notifications/preferences", d.notificationPreferencesHandler.Put)
	})

	// The face of each member (avatars-v1): everybody of the company chooses their own; candidates never have one, nor
	// are these routes theirs. Not audited: it is a personal taste.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireDocumentReader)
		r.Get("/v2/me/company/avatars", d.avatarsHandler.List)
		r.Get("/v2/me/company/avatars/{user}/picture", d.avatarsHandler.Picture)
		r.Put("/v2/me/company/avatar", d.avatarsHandler.Put)
		r.Delete("/v2/me/company/avatar", d.avatarsHandler.Delete)
	})

	// Candidate notifications (notifications-v1 D18, N6): the same handlers and shapes behind the
	// candidate gate of /v2/me/applications; scope = the session's candidate account,
	// recipient_kind candidate, no company. Not audited (D23). Preferences (notifications-v2):
	// the candidate catalog, keyed by the candidate account with company NULL; not audited.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireCandidate)
		r.Get("/v2/me/notifications", d.candidateNotificationsHandler.List)
		r.Get("/v2/me/notifications/unread-count", d.candidateNotificationsHandler.UnreadCount)
		r.Post("/v2/me/notifications/read", d.candidateNotificationsHandler.Read)
		r.Post("/v2/me/notifications/unread", d.candidateNotificationsHandler.Unread)
		r.Post("/v2/me/notifications/read-all", d.candidateNotificationsHandler.ReadAll)
		r.Get("/v2/me/notifications/facets", d.candidateNotificationsHandler.Facets)
		r.Get("/v2/me/notifications/preferences", d.candidateNotificationPreferencesHandler.Get)
		r.Put("/v2/me/notifications/preferences", d.candidateNotificationPreferencesHandler.Put)
	})

	// The stakeholder's own vacancy list (placement-vacancy-documents-v1, P7c, L20): every vacancy of the company, never-published drafts
	// included, with its lifecycle header values, coverage and documents count. Owners and stakeholders read it behind the metrics
	// viewer gate; a recruiter is refused with the same 403 as on the metrics routes. NoStore runs before both gates.
	r.Group(func(r chi.Router) {
		r.Use(jobshttp.NoStore, d.requireAuth, d.requireMetricsViewer)
		r.Get("/v2/me/company/stakeholder/vacancies", d.stakeholderVacanciesHandler.List)
	})

	// Company dashboard v2 sections (company-dashboard-v2 §3): owners and
	// recruiters, served by the metrics engine; the scope follows the role.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireRecruiter)
		r.Get("/v2/me/company/dashboard/summary", d.metricsHandler.DashboardSummary)
		r.Get("/v2/me/company/dashboard/attention", d.metricsHandler.DashboardAttention)
		r.Get("/v2/me/company/dashboard/pipeline", d.metricsHandler.DashboardPipeline)
		r.Get("/v2/me/company/dashboard/vacancies", d.metricsHandler.DashboardVacancies)
		r.Get("/v2/me/company/dashboard/recent", d.metricsHandler.DashboardRecent)
		r.Get("/v2/me/company/dashboard/origin", d.metricsHandler.DashboardOrigin)
		// Lists (§5) under /lists/: /dashboard/vacancies is the §3.4 section.
		r.Get("/v2/me/company/dashboard/lists/candidates", d.metricsHandler.DashboardCandidateList)
		r.Get("/v2/me/company/dashboard/lists/deliveries", d.metricsHandler.DashboardDeliveryList)
		r.Get("/v2/me/company/dashboard/lists/vacancies", d.metricsHandler.DashboardVacancyList)
		r.Get("/v2/me/company/dashboard/lists/applications", d.metricsHandler.DashboardApplicationList)
		r.Get("/v2/me/company/dashboard/lists/candidates/export", d.metricsHandler.DashboardExport("candidates"))
		r.Get("/v2/me/company/dashboard/lists/deliveries/export", d.metricsHandler.DashboardExport("deliveries"))
		r.Get("/v2/me/company/dashboard/lists/vacancies/export", d.metricsHandler.DashboardExport("vacancies"))
		r.Get("/v2/me/company/dashboard/lists/applications/export", d.metricsHandler.DashboardExport("applications"))
	})

	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth)
		r.Get("/v2/me", d.identityHandler.Me)
		r.Post("/v2/me/candidate-account", d.identityHandler.CreateCandidateAccount)
		r.Post("/v2/me/employer-account", d.identityHandler.CreateEmployerAccount) // embedded-auth-v1 D1
		r.Post("/v2/me/session/start", d.sessionHandler.Start)
		r.Post("/v2/me/session/end", d.sessionHandler.End)
		r.Post("/v2/me/stakeholder-invitations/accept", d.stakeholderInvitationHandler.Accept)
	})

	// Applications — candidate apply (RequireAuth + live candidate) + recruiter pipeline
	// (requireAuth + requireRecruiter); ROOT router so /jobs mount never serves them.
	applicationHandlers := d.applicationHandler.ApplicationHandlers()
	// One mount with per-method gates: a recruiter-gated mount at this same
	// path would also intercept the candidate POST before its own middleware.
	r.Route("/jobs/{jobId}/applications", func(r chi.Router) {
		r.With(identityhttp.NoStore, d.requireAuth, d.requireCandidate).Post("/", applicationHandlers.ApplyToJob)
		r.With(d.requireAuth, d.requireRecruiter).Get("/", applicationHandlers.ListJobApplications)
		r.With(d.requireAuth, d.requireRecruiter).Get("/{id}", applicationHandlers.GetApplication)
		r.With(d.requireAuth, d.requireRecruiter).Patch("/{id}/transition", applicationHandlers.TransitionApplication)
	})

	// Candidate self-service: NoStore wraps even authentication failures.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireCandidate)
		r.Mount("/me/profile", d.candidateHandler.Routes())
		r.Get("/me/applications", applicationHandlers.ListMyApplications)
	})

	// Company /me routes retain their existing authorization and status codes.
	r.Route("/me", func(r chi.Router) {
		r.Use(d.requireAuth)

		// Membership gates: GET /company UNGATED by role (spec "non-member gets 404");
		// reads need recruiter; mutations owner. requireOwner reuses companyRepo as the
		// narrow CompanyLivenessRepository (tombstone gate).
		handlers := d.memberHandler.MemberHandlers()
		r.Get("/company", handlers.GetMyMembership)
		r.With(d.requireRecruiter).Get("/company/members", handlers.ListMembers)
		r.With(d.requireOwner).Post("/company/members", handlers.AddMember)
		r.With(d.requireOwner).Patch("/company/members/{id}", handlers.UpdateMemberRole)
		removeMember := handlers.RemoveMember
		if d.offboardHandler != nil {
			removeMember = d.offboardHandler.Serve("remove")
		}
		r.With(d.requireOwner).Delete("/company/members/{id}", removeMember)
		r.With(d.requireOwner).Get("/company/members/{id}/offboard-preview", d.offboardHandler.Serve("preview"))
		r.With(d.requireOwner).Post("/company/members/{id}/offboard", d.offboardHandler.Serve("offboard"))

		// Companies-write (WU6): owner-only, no shadowing mount.
		r.With(d.requireOwner).Patch("/company", companyHandlers.UpdateCompany)
		r.With(d.requireOwner).Delete("/company", companyHandlers.DeleteCompany)
	})

	// Private vacancy drafts. Registered on the ROOT router (outside the /me
	// subtree) so the no-store middleware runs BEFORE the auth gates: a 401/403
	// produced by requireAuth/requireRecruiter must be as uncacheable as a
	// handler 404/412/428. The same requireAuth + requireRecruiter gates apply;
	// the finer owner-or-active-tramo rule lives in the store, which collapses
	// unauthorized or foreign drafts to 404 after the general gates.
	draftHandlers := d.draftHandler.DraftHandlers()
	r.Group(func(r chi.Router) {
		r.Use(jobshttp.NoStore, d.requireAuth, d.requireRecruiter)
		r.Post("/me/company/job-drafts", draftHandlers.CreateDraft)
		r.Get("/me/company/job-drafts/{id}", draftHandlers.GetDraft)
		r.Patch("/me/company/job-drafts/{id}", draftHandlers.SaveDraft)
	})
	// Schema-2 employer drafts use explicit v2 capabilities on the same store.
	// Keep NoStore before both gates, including their rejected responses.
	draftV2Handlers := d.draftV2Handler.DraftHandlers()
	pipelineHandlers := d.pipelineHandler.PipelineHandlers()
	substatesHandlers := d.substatesHandler.SubstatesHandlers()
	checklistHandlers := d.checklistHandler.ChecklistHandlers()
	deliveryHandlers := d.deliveryHandler.DeliveryHandlers()
	managementHandlers := d.managementHandler.ManagementHandlers()
	publicationHandlers := d.publicationHandler.PublicationHandlers()
	lifecycleHandlers := d.lifecycleHandler.LifecycleHandlers()
	replacementHandlers := d.lifecycleHandler.ReplacementHandlers()
	r.Group(func(r chi.Router) {
		r.Use(jobshttp.NoStore, d.requireAuth, d.requireRecruiter)
		r.Post("/v2/me/company/job-drafts", draftV2Handlers.CreateDraft)
		// The list applies the same owner-or-active-tramo rule in the store.
		r.Get("/v2/me/company/job-drafts", d.draftListHandler.ListDrafts)
		// Which of the given vacancies the caller may manage and their lifecycle actions (vacancy-permissions-v1):
		// the same owner-or-active-tramo rule, applied in the store; foreign, unknown and legacy ids are omitted.
		r.Get("/v2/me/company/vacancy-permissions", d.vacancyPermissionsHandler.Get)
		r.Get("/v2/me/vacancy-assignments/history", d.teamHandler.AssignmentHistory)
		r.Get("/v2/me/company/job-drafts/{id}", draftV2Handlers.GetDraft)
		r.Get("/v2/me/company/job-drafts/{id}/team", d.teamHandler.Get)
		r.Get("/v2/me/company/job-drafts/{id}/team/history", d.teamHandler.History)
		r.Post("/v2/me/company/job-drafts/{id}/team/members", d.teamHandler.Write("add"))
		r.Post("/v2/me/company/job-drafts/{id}/team/members/{user_id}/remove", d.teamHandler.Write("remove"))
		r.Post("/v2/me/company/job-drafts/{id}/team/leave", d.teamHandler.Write("leave"))
		r.Patch("/v2/me/company/job-drafts/{id}/team/members/{user_id}", d.teamHandler.Write("deadline"))
		r.Post("/v2/me/company/job-drafts/{id}/team/reassign-responsible", d.teamHandler.Write("reassign"))
		r.Put("/v2/me/company/job-drafts/{id}/team/mode", d.teamHandler.Write("mode"))
		r.Patch("/v2/me/company/job-drafts/{id}", draftV2Handlers.SaveDraft)
		r.Get("/v2/me/company/job-drafts/{id}/board", d.movementHandler.Board)
		r.Post("/v2/me/company/job-drafts/{id}/pipeline/candidates/manual/duplicates-check", d.movementHandler.DuplicatesCheck)
		r.Post("/v2/me/company/job-drafts/{id}/pipeline/candidates/manual", d.movementHandler.CreateManual)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/moves", d.movementHandler.Move)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/discard", d.movementHandler.Discard)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/recover", d.movementHandler.Recover)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/substate", d.movementHandler.SetSubstate)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}", d.movementHandler.Detail)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/history", d.movementHandler.History)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/placement-credits", d.movementHandler.PlacementCredits)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/placement-credits/{credit_id}/void", d.teamHandler.CorrectPlacementCredit(false))
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/placement-credits/{credit_id}/restore", d.teamHandler.CorrectPlacementCredit(true))
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/cv", d.movementHandler.File)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/cv/original", d.movementHandler.OriginalFile)
		r.Get("/v2/me/company/job-drafts/{id}/pipeline", pipelineHandlers.GetPipeline)
		r.Put("/v2/me/company/job-drafts/{id}/pipeline", pipelineHandlers.PutPipeline)
		r.Post("/v2/me/company/job-drafts/{id}/pipeline/preview", pipelineHandlers.PreviewPipeline)
		r.Get("/v2/me/company/job-drafts/{id}/checklist/marks", d.checklistMarksHandler.Get)
		r.Put("/v2/me/company/job-drafts/{id}/participations/{pid}/checklist-marks/{criterion_id}", d.checklistMarksHandler.Put)
		r.Delete("/v2/me/company/job-drafts/{id}/participations/{pid}/checklist-marks/{criterion_id}", d.checklistMarksHandler.Delete)
		r.Put("/v2/me/company/job-drafts/{id}/participations/{pid}/fields", d.fieldsHandler.Put)
		r.Get("/v2/me/company/job-drafts/{id}/psychometric-invitations", d.psychometricInvitationsHandler.List)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/psychometric-invitations", d.psychometricInvitationsHandler.Create)
		r.Post("/v2/me/company/job-drafts/{id}/psychometric-invitations/{iid}/link", d.psychometricInvitationsHandler.Link)
		r.Post("/v2/me/company/job-drafts/{id}/psychometric-invitations/{iid}/reminders", d.psychometricInvitationsHandler.Remind)
		r.Post("/v2/me/company/job-drafts/{id}/psychometric-invitations/{iid}/revoke", d.psychometricInvitationsHandler.Revoke)
		r.Get("/v2/me/company/job-drafts/{id}/psychometric-invitations/{iid}/result", d.psychometricInvitationsHandler.Result)
		r.Post("/v2/me/company/job-drafts/{id}/psychometric-invitations/{iid}/comparisons", d.psychometricInvitationsHandler.Compare)
		r.Get("/v2/me/company/job-drafts/{id}/psychometric-profile", d.psychometricProfileHandler.Get)
		r.Put("/v2/me/company/job-drafts/{id}/psychometric-profile", d.psychometricProfileHandler.Put)
		r.Get("/v2/me/company/job-drafts/{id}/checklist", checklistHandlers.GetChecklist)
		r.Put("/v2/me/company/job-drafts/{id}/checklist", checklistHandlers.PutChecklist)
		r.Get("/v2/me/company/job-drafts/{id}/pipeline/substates", substatesHandlers.GetSubstates)
		r.Put("/v2/me/company/job-drafts/{id}/pipeline/substates", substatesHandlers.PutSubstates)
		r.Get("/v2/me/company/job-drafts/{id}/pipeline/delivery", deliveryHandlers.GetDelivery)
		r.Put("/v2/me/company/job-drafts/{id}/pipeline/delivery", deliveryHandlers.PutDelivery)
		r.Post("/v2/me/company/job-drafts/{id}/commitment", deliveryHandlers.Commitment)
		r.Get("/v2/me/company/job-drafts/{id}/pipeline/delivery/status", deliveryHandlers.Status)
		r.Post("/v2/me/company/job-drafts/{id}/pipeline/delivery/preview", deliveryHandlers.Preview)
		r.Get("/v2/me/company/job-drafts/{id}/management", managementHandlers.GetManagement)
		r.Put("/v2/me/company/job-drafts/{id}/management", managementHandlers.PutManagement)
		r.Get("/v2/me/company/job-drafts/{id}/publication", publicationHandlers.GetPublication)
		r.Post("/v2/me/company/job-drafts/{id}/publication", publicationHandlers.Publish)
		r.Get("/v2/me/company/job-drafts/{id}/lifecycle", lifecycleHandlers.Get)
		r.Get("/v2/me/company/job-drafts/{id}/lifecycle/history", lifecycleHandlers.History)
		r.Post("/v2/me/company/job-drafts/{id}/lifecycle/pause", lifecycleHandlers.Pause)
		r.Post("/v2/me/company/job-drafts/{id}/lifecycle/resume", lifecycleHandlers.Resume)
		r.Post("/v2/me/company/job-drafts/{id}/lifecycle/close", lifecycleHandlers.Close)
		r.Post("/v2/me/company/job-drafts/{id}/lifecycle/finish-process", lifecycleHandlers.FinishProcess)
		r.Post("/v2/me/company/job-drafts/{id}/lifecycle/reopen", lifecycleHandlers.Reopen)
		r.Get("/v2/me/company/job-drafts/{id}/replacements", replacementHandlers.List)
		r.Post("/v2/me/company/job-drafts/{id}/replacements", replacementHandlers.Start)
		// Placement and vacancy documents, WRITE routes (placement-vacancy-documents-v1, D4): the recruiter ladder
		// refuses a stakeholder with 403 forbidden and the store applies owner-or-active-tramo. The upload is accepted
		// in every lifecycle state, closed and finished included (S4); it never goes through the board's mutation guard.
		r.Post("/v2/me/company/job-drafts/{id}/documents", d.documentHandler.Upload)
		// Replace (a new version, expected_version required) and delete are manage operations too, allowed after closure (S4).
		r.Post("/v2/me/company/job-drafts/{id}/documents/{doc}/versions", d.documentHandler.Replace)
		r.Delete("/v2/me/company/job-drafts/{id}/documents/{doc}", d.documentHandler.Delete)
		// Participation documents (P6, D3, D5): the same handlers and the same gate; the `{pid}` URL parameter makes the scope a
		// participation, whose only rule is «pid belongs to {id}» (no stage check, discarded included). Pool access
		// (/v2/me/company/candidates/*) grants nothing and has no route.
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/documents", d.documentHandler.Upload)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/documents/{doc}/versions", d.documentHandler.Replace)
		r.Delete("/v2/me/company/job-drafts/{id}/participations/{pid}/documents/{doc}", d.documentHandler.Delete)
		// Replacement links (P7, S3, D16-D19): linking and unlinking are manage operations too, on a replacement vacancy scope
		// or a carried participation scope, allowed after closure (S4). The link routes are literal siblings of `documents`.
		r.Post("/v2/me/company/job-drafts/{id}/document-links", d.documentHandler.Link)
		r.Delete("/v2/me/company/job-drafts/{id}/document-links/{link}", d.documentHandler.Unlink)
		r.Post("/v2/me/company/job-drafts/{id}/participations/{pid}/document-links", d.documentHandler.Link)
		r.Delete("/v2/me/company/job-drafts/{id}/participations/{pid}/document-links/{link}", d.documentHandler.Unlink)
	})
	// Placement and vacancy documents, READ routes (placement-vacancy-documents-v1, D4, D6): owners,
	// recruiters and stakeholders pass the coarse gate and the store applies the vacancy rule (owner,
	// active tramo, or stakeholder of the company, never-published drafts included). The write routes
	// belong in the recruiter group above, which refuses a stakeholder. NoStore runs before both gates.
	r.Group(func(r chi.Router) {
		r.Use(jobshttp.NoStore, d.requireAuth, d.requireDocumentReader)
		r.Get("/v2/me/company/job-drafts/{id}/documents", d.documentHandler.List)
		r.Get("/v2/me/company/job-drafts/{id}/documents/{doc}/file", d.documentHandler.File)
		r.Get("/v2/me/company/job-drafts/{id}/documents/{doc}/versions", d.documentHandler.Versions)
		r.Get("/v2/me/company/job-drafts/{id}/documents/{doc}/versions/{n}/file", d.documentHandler.FileVersion)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/documents", d.documentHandler.List)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/documents/{doc}/file", d.documentHandler.File)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/documents/{doc}/versions", d.documentHandler.Versions)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/documents/{doc}/versions/{n}/file", d.documentHandler.FileVersion)
		// Replacement links, read side (P7): the sources a replacement can link and the download of a link's pinned version. Both
		// re-evaluate source access in the store (D18); a stakeholder reads them.
		r.Get("/v2/me/company/job-drafts/{id}/document-sources", d.documentHandler.Sources)
		r.Get("/v2/me/company/job-drafts/{id}/document-links/{link}/file", d.documentHandler.FileLink)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/document-sources", d.documentHandler.Sources)
		r.Get("/v2/me/company/job-drafts/{id}/participations/{pid}/document-links/{link}/file", d.documentHandler.FileLink)
		// The vacancy's single table (P7b): the documents and links of the vacancy and of every participation of it, the vacancy
		// header and the participations, from one snapshot. Vacancy-only: there is no participation-scoped twin.
		r.Get("/v2/me/company/job-drafts/{id}/document-overview", d.documentHandler.Overview)
	})
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth, d.requireRecruiter, d.requireTalentBase)
		r.Get("/v2/me/company/candidates", d.candidatePoolHandler.List)
		r.Get("/v2/me/company/candidates/summary", d.candidatePoolHandler.Summary)
		r.Post("/v2/me/company/candidates/contacts", d.candidatePoolHandler.Contacts(draftjson.Decode))
		r.Get("/v2/me/company/candidates/{kind}/{id}", d.candidatePoolHandler.Detail)
		r.Patch("/v2/me/company/candidates/{kind}/{id}", d.candidatePoolHandler.Edit)
		r.Get("/v2/me/company/candidates/{kind}/{id}/history", d.candidatePoolHandler.History)
		r.Get("/v2/me/company/candidates/{kind}/{id}/participations/{participationId}/cv", d.candidatePoolHandler.File)
		r.Get("/v2/me/company/candidates/{kind}/{id}/participations/{participationId}/cv/original", d.candidatePoolHandler.OriginalFile)
		r.Post("/v2/me/company/candidates/{kind}/{id}/participations/{participationId}/cv", d.candidatePoolHandler.CorrectCV)
	})
	// Requester catalog (contract §7): private like the drafts, so NoStore runs
	// before both gates. The store re-checks user, company and membership.
	requesterHandlers := d.requesterHandler.RequesterHandlers()
	r.Group(func(r chi.Router) {
		r.Use(jobshttp.NoStore, d.requireAuth, d.requireRecruiter)
		r.Get("/me/company/requesters", requesterHandlers.ListRequesters)
		r.Post("/me/company/requesters", requesterHandlers.CreateRequester)
	})
	// Approvals of the team (column-questions-v1 §2.3): the vacancy team asks, the one chosen or an owner answers.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth)
		d.approvalsHandler.RegisterRoutes(r, d.requireRecruiter)
	})
	// Clients and contacts (client-approval-v1 §5.1): owner and recruiter only.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth)
		d.clientsHandler.RegisterRoutes(r, d.requireRecruiter)
	})
	// Submissions (client-approval-v1 §5.2): vacancy team.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth)
		d.submissionsHandler.RegisterRoutes(r, d.requireRecruiter)
	})
	// Recruiter inbox (recruiter-inbox-v1): owner and recruiter only.
	r.Group(func(r chi.Router) {
		r.Use(identityhttp.NoStore, d.requireAuth)
		d.inboxHandler.RegisterRoutes(r, d.requireRecruiter)
	})
	// Automations (automations-v1 §4): vacancy team answers what a rule did or proposed.
	if d.automationsHandler != nil {
		r.Group(func(r chi.Router) {
			r.Use(identityhttp.NoStore, d.requireAuth)
			d.automationsHandler.RegisterRoutes(r, d.requireRecruiter)
		})
	}
	// Interviews (interviews-v1 §2): vacancy team schedules interviews.
	if d.interviewsHandler != nil {
		r.Group(func(r chi.Router) {
			r.Use(identityhttp.NoStore, d.requireAuth)
			d.interviewsHandler.RegisterRoutes(r, d.requireRecruiter)
		})
	}
	// Portal access (client-approval-v1 §6): a client contact, never an account of the platform.
	if d.interviewGuestHandler != nil {
		d.interviewGuestHandler.RegisterRoutes(r)
	}
	d.portalHandler.RegisterRoutes(r, func(r chi.Router) {
		if d.interviewGuestHandler != nil {
			d.interviewGuestHandler.RegisterContact(r, func(ctx context.Context) uuid.UUID { return clientportal.FromContext(ctx).ContactID })
		}
		if d.portalVacancies != nil {
			d.portalVacancies.Routes(r)
		}
	})
	return r
}

// refuseTalentBase is the fail-closed default for a router built without a
// talent base gate.
func refuseTalentBase(http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeTalentBaseRestricted))
	})
}

// refuseMetrics is the fail-closed default for a router built without the
// metrics viewer gate.
func refuseMetrics(http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeForbidden))
	})
}

// refuseDocuments is the fail-closed default for a router built without the documents
// read gate.
func refuseDocuments(http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeForbidden))
	})
}

// publicAssessmentNotFound answers unmatched public token paths and methods
// with the catalog 404 after the privacy and rate-limit middleware ran.
func publicAssessmentNotFound(w http.ResponseWriter, _ *http.Request) {
	httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
}
