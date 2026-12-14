// Package http exposes the companies bounded-context HTTP handlers.
//
// The MemberHandler is the transport adapter for the company_membership
// subdomain — it owns the five routes under /me/company that the spec
// requires (GetMyMembership, ListMembers, AddMember, UpdateRole,
// RemoveMember). It composes against the CompanyMemberService, NOT
// directly against the repository (the service owns the IDOR-resistant
// `sub → users.id → company_members` resolver chain — design D6).
//
// Authorization layering (production wiring):
//
//	GET    /me/company              — behind RequireAuth only (UNGATED)
//	GET    /me/company/members      — behind RequireAuth + RequireCompanyRole(recruiter) (GATED)
//	POST   /me/company/members      — behind RequireAuth + RequireCompanyRole(owner)      (GATED)
//	PATCH  /me/company/members/{id} — behind RequireAuth + RequireCompanyRole(owner)      (GATED)
//	DELETE /me/company/members/{id} — behind RequireAuth + RequireCompanyRole(owner)      (GATED)
//
// D6 — "resolves once" contract: the middleware resolves the
// `sub → users.id → company_members` chain ONCE per request and injects
// the result as `security.CompanyContext{company_id, role}` into the
// request context. The four GATED handlers read it via
// `security.CompanyContextFromContext` (wrapped by the
// `requireCompanyContext` helper) and pass `cc.CompanyID` straight to
// the service — the JWT subject is NEVER consulted again on the gated
// path, so the gated use cases no longer need (and no longer accept)
// a `cognitoSub` argument. The UNGATED `getMyMembership` handler reads
// the JWT subject via `requireSub` (the middleware does not run there
// — no role gate).
package http

import (
	"errors"
	"net/http"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/dtos"
	talentbase "github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/talentbase"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/usecases"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	geo "github.com/aldrichcode45/peopleflow-vacantes/internal/features/geo/application"
	identityentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/entities"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// MemberHandler is the HTTP adapter for the company_membership use
// cases. It depends only on the application service; the persistence
// and identity ports are owned by the service.
type MemberHandler struct {
	service *usecases.CompanyMemberService
	// talentBase feeds can.view_talent_base. Without it only owners are told
	// they can view the talent base (fail closed).
	talentBase talentbase.Access
}

// WithTalentBaseAccess adds the talent base capability source.
func (h *MemberHandler) WithTalentBaseAccess(access talentbase.Access) *MemberHandler {
	h.talentBase = access
	return h
}

// NewMemberHandler wires the handler around the membership service.
// Composition root (cmd/api/main.go, WU4) builds the service and passes
// it in; this constructor does no IO.
func NewMemberHandler(service *usecases.CompanyMemberService) *MemberHandler {
	return &MemberHandler{service: service}
}

// Routes returns the feature-scoped router, mounted under /me/company.
// The full paths are:
//
//	GET    /me/company             → getMyMembership
//	GET    /me/company/members     → listMembers
//	POST   /me/company/members     → addMember
//	PATCH  /me/company/members/{id} → updateMemberRole
//	DELETE /me/company/members/{id} → removeMember
//
// Authorization is layered in main.go (WU4): every route here assumes
// the request context already carries identitysecurity.Claims (RequireAuth
// runs first) and that role gates have already filtered non-members
// out of the mutations (RequireCompanyRole).
func (h *MemberHandler) Routes() chi.Router {
	r := chi.NewRouter()
	r.Get("/", h.getMyMembership)
	r.Get("/members", h.listMembers)
	r.Post("/members", h.addMember)
	r.Route("/members/{id}", func(r chi.Router) {
		r.Patch("/", h.updateMemberRole)
		r.Delete("/", h.removeMember)
	})
	return r
}

// MemberHandlers exposes each endpoint as a public http.HandlerFunc so
// the composition root (cmd/api/main.go, WU4) can apply per-method
// middleware — specifically, the per-route RequireCompanyRole gates
// the spec demands. The chi subrouter returned by Routes() bundles all
// five endpoints with NO gates; that surface is exercised by the
// handler-level unit tests where the test injects the JWT subject
// directly into the context. The production wiring layers
// `r.With(requireOwner)` (or recruiter) at the parent for each method.
//
// Each field is a thin http.HandlerFunc adapter over the unexported
// method body; the unexported bodies stay in this file so the handler
// stays the single source of truth for endpoint logic. Tests that need
// to call an individual handler directly use these adapters instead
// of poking at unexported methods.
type MemberHandlers struct {
	GetMyMembership  http.HandlerFunc
	ListMembers      http.HandlerFunc
	AddMember        http.HandlerFunc
	UpdateMemberRole http.HandlerFunc
	RemoveMember     http.HandlerFunc
}

// MemberHandlers returns the per-endpoint http.HandlerFunc surface for
// main.go to mount with per-method middleware. The returned struct
// shares state with the receiver — calling any of its handler funcs
// is exactly equivalent to calling the corresponding unexported
// method body.
func (h *MemberHandler) MemberHandlers() MemberHandlers {
	return MemberHandlers{
		GetMyMembership:  http.HandlerFunc(h.getMyMembership),
		ListMembers:      http.HandlerFunc(h.listMembers),
		AddMember:        http.HandlerFunc(h.addMember),
		UpdateMemberRole: http.HandlerFunc(h.updateMemberRole),
		RemoveMember:     http.HandlerFunc(h.removeMember),
	}
}

// --- request / response shapes ---------------------------------------------

// addMemberRequest is the JSON body accepted by POST /me/company/members.
// CompanyID is intentionally absent: the spec scenario "body company_id
// is ignored" forbids resolving the row from the body; the service
// resolves company_id from the caller's membership row, period. The
// field is documented as ignored on the DTO and tested as such in
// companyMemberService_test.go::TestAddMember_UsesCallersCompanyIgnoresBodyCompanyID.
type addMemberRequest struct {
	UserID string `json:"user_id"`
	Role   string `json:"role"`
}

// updateMemberRoleRequest is the JSON body accepted by PATCH
// /me/company/members/{id}. Only `role` is patchable; the target id
// comes from the URL path.
type updateMemberRoleRequest struct {
	Role string `json:"role"`
}

// memberResponse is the wire shape for a single membership record.
// Returned by GetMyMembership, AddMember, and PATCH responses.
type memberResponse struct {
	ID        string `json:"id"`
	UserID    string `json:"user_id"`
	CompanyID string `json:"company_id"`
	Role      string `json:"role"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

// companySummaryResponse is the wire shape for the company record
// embedded in the GetMyMembership response. We use a minimal subset of
// the public company profile shape; this is intentionally not a full
// Company entity because the spec scenario "owner gets their membership"
// only requires the (company_id, role) + company record.
//
// (Named "companySummaryResponse" instead of "companyResponse" to
// avoid the name collision with the full-record response shape in
// handler.go.)
type companySummaryResponse struct {
	ID         string            `json:"id"`
	Name       string            `json:"name"`
	Rfc        string            `json:"rfc"`
	IndustryID string            `json:"industry_id"`
	Status     string            `json:"status"`
	Location   *geo.ReadLocation `json:"location"`
	// LogoURL is the company logo (set by PUT /v2/me/company/logo); null
	// when there is none, so settings can show it after a reload.
	LogoURL   *string `json:"logo_url"`
	UpdatedAt string  `json:"updated_at"`
}

// myMembershipResponse is the wire shape for GET /me/company. It is the
// union of (company_id, role) + company record (spec scenario "owner
// gets their membership").
type myMembershipResponse struct {
	CompanyID string                 `json:"company_id"`
	Role      string                 `json:"role"`
	Company   companySummaryResponse `json:"company"`
	Can       capabilitiesResponse   `json:"can"`
}

// capabilitiesResponse tells the client what the caller may use, so it can hide
// an entry without provoking a 403 first.
type capabilitiesResponse struct {
	ViewTalentBase bool `json:"view_talent_base"`
	// ViewMetrics: owners and stakeholders see the company metrics
	// (stakeholder-metrics-v1 §1.2, D2).
	ViewMetrics bool `json:"view_metrics"`
}

// listMembersResponse is the wire shape for GET /me/company/members.
// The slice is always non-nil so JSON encoding produces `[]` not `null`
// — clients depend on the array shape.
type listMembersResponse struct {
	Members []memberListItemResponse `json:"members"`
}

// memberListItemResponse is the wire shape for one entry in the list
// endpoint. It carries the member's own fields plus a nested `user`
// (id, full_name, email); `user` is null when the member's user can't
// be resolved.
type memberListItemResponse struct {
	ID        string          `json:"id"`
	CompanyID string          `json:"company_id"`
	Role      string          `json:"role"`
	CreatedAt string          `json:"created_at"`
	UpdatedAt string          `json:"updated_at"`
	User      *userSummaryDTO `json:"user"`
	Workload  memberWorkload  `json:"workload"`
}

// memberWorkload is a member's recruiting workload (audit gap D5), always
// present and identical for every viewer: only a count, never titles.
type memberWorkload struct {
	ActiveVacancies int64 `json:"active_vacancies"`
}

// userSummaryDTO is the public identity of a member's user on the list
// endpoint. It intentionally omits cognito_sub and user_type.
type userSummaryDTO struct {
	ID       string `json:"id"`
	FullName string `json:"full_name"`
	Email    string `json:"email"`
}

// --- handlers --------------------------------------------------------------

// getMyMembership implements GET /me/company. It returns the caller's
// (company_id, role) and the company record. The route is ungated by
// role (any sub with a membership row gets a 200; sub with no row gets
// 404; unknown sub gets 401).
func (h *MemberHandler) getMyMembership(w http.ResponseWriter, r *http.Request) {
	sub, ok := requireSub(w, r)
	if !ok {
		return
	}

	member, company, err := h.service.GetMyMembership(r.Context(), sub)
	var location *geo.ReadLocation
	var can capabilitiesResponse
	if err == nil {
		location, err = h.service.ReadLocation(r.Context(), company.Location)
	}
	if err == nil {
		can.ViewTalentBase, err = h.canViewTalentBase(r, member)
		can.ViewMetrics = member.Role == valueobjects.OwnerRole || member.Role == valueobjects.StakeholderRole
	}
	if err != nil {
		def := classifyMemberError(err)
		if def.Code == httpjson.CodeInternalError {
			logCompanyInternalError(r, "get my membership failed")
		}
		httpjson.WriteCatalogError(w, def)
		return
	}

	resp := toMyMembershipResponse(member, company, location)
	resp.Can = can
	httpjson.WriteJSON(w, http.StatusOK, resp)
}

func (h *MemberHandler) canViewTalentBase(r *http.Request, m *entities.CompanyMember) (bool, error) {
	// A stakeholder reaches no talent base route in v1 (D3), whatever the mode.
	if m.Role == valueobjects.StakeholderRole {
		return false, nil
	}
	if h.talentBase == nil {
		return m.Role == valueobjects.OwnerRole, nil
	}
	return h.talentBase.CanView(r.Context(), m.CompanyID, m.UserID, m.Role.String())
}

// listMembers implements GET /me/company/members. The production
// wiring layers RequireCompanyRole(recruiter) on this route, so
// non-members never reach the handler. The handler reads the
// caller's company_id from the CompanyContext that the middleware
// injected (design D6 — "resolves once") and passes it to the
// service; the JWT sub is NEVER consulted here (the middleware has
// already done the resolver chain).
func (h *MemberHandler) listMembers(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}

	members, err := h.service.ListMembers(r.Context(), cc.CompanyID)
	if err != nil {
		def := classifyMemberError(err)
		if def.Code == httpjson.CodeInternalError {
			logCompanyInternalError(r, "list members failed")
		}
		httpjson.WriteCatalogError(w, def)
		return
	}

	httpjson.WriteJSON(w, http.StatusOK, toListMembersResponse(members))
}

// addMember implements POST /me/company/members. The body company_id is
// IGNORED (spec scenario "body company_id is ignored"): the service
// uses the callerCompanyID passed in (sourced from the CompanyContext
// the middleware injected — design D6 "resolves once") to attach the
// new member row.
func (h *MemberHandler) addMember(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}

	var req addMemberRequest
	if def := httpjson.DecodeJSON(w, r, &req, maxJSONBodyBytes); def != nil {
		if def.Code == httpjson.CodeInvalidRequest {
			*def = httpjson.SafeMessage(*def, "invalid JSON body")
		}
		httpjson.WriteCatalogError(w, *def)
		return
	}

	userID, err := uuid.Parse(req.UserID)
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeInvalidRequest), "invalid user_id"))
		return
	}

	created, err := h.service.AddMember(r.Context(), cc.CompanyID, cc.UserID, dtos.AddMemberDto{
		UserID: userID,
		Role:   req.Role,
	})
	if err != nil {
		def := classifyMemberError(err)
		if def.Code == httpjson.CodeInternalError {
			logCompanyInternalError(r, "add member failed")
		}
		httpjson.WriteCatalogError(w, def)
		return
	}

	httpjson.WriteJSON(w, http.StatusCreated, toMemberResponse(created))
}

// updateMemberRole implements PATCH /me/company/members/{id}. The
// target id comes from the URL path; the company_id comes from the
// CompanyContext that the middleware injected (design D6 — "resolves
// once"). A foreign target (cross-company) surfaces as
// ErrMemberNotFound → 404 (the repository's same-company SQL guard,
// design D7).
func (h *MemberHandler) updateMemberRole(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}

	memberID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeInvalidRequest), "invalid member id"))
		return
	}

	var req updateMemberRoleRequest
	if def := httpjson.DecodeJSON(w, r, &req, maxJSONBodyBytes); def != nil {
		if def.Code == httpjson.CodeInvalidRequest {
			*def = httpjson.SafeMessage(*def, "invalid JSON body")
		}
		httpjson.WriteCatalogError(w, *def)
		return
	}

	if err := h.service.UpdateRole(r.Context(), cc.CompanyID, cc.UserID, memberID, dtos.UpdateMemberRoleDto{
		Role: req.Role,
	}); err != nil {
		def := classifyMemberError(err)
		if def.Code == httpjson.CodeInternalError {
			logCompanyInternalError(r, "update member role failed")
		}
		httpjson.WriteCatalogError(w, def)
		return
	}

	w.WriteHeader(http.StatusOK)
}

// removeMember implements DELETE /me/company/members/{id}. The same
// IDOR-resistant boundary as updateMemberRole: the target id is from
// the path; the company_id is from the CompanyContext that the
// middleware injected (design D6 — "resolves once"). A foreign target
// surfaces as ErrMemberNotFound → 404.
func (h *MemberHandler) removeMember(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}

	memberID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeInvalidRequest), "invalid member id"))
		return
	}

	if err := h.service.RemoveMember(r.Context(), cc.CompanyID, cc.UserID, memberID); err != nil {
		def := classifyMemberError(err)
		if def.Code == httpjson.CodeInternalError {
			logCompanyInternalError(r, "remove member failed")
		}
		httpjson.WriteCatalogError(w, def)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// --- mappers / helpers ------------------------------------------------------

// toMyMembershipResponse maps (member, company) into the wire shape for
// GET /me/company.
func toMyMembershipResponse(m *entities.CompanyMember, c *entities.Company, location *geo.ReadLocation) myMembershipResponse {
	return myMembershipResponse{
		CompanyID: m.CompanyID.String(),
		Role:      m.Role.String(),
		Company:   toCompanySummaryResponse(c, location),
	}
}

// toCompanySummaryResponse maps the domain company entity into the
// minimal wire shape embedded in myMembershipResponse. It mirrors the
// toCompanyResponse in the same package but intentionally does NOT
// re-export it — the two helpers are for different surfaces and may
// diverge (e.g. one day the public profile gets a logo, the embedded
// form does not).
func toCompanySummaryResponse(c *entities.Company, location *geo.ReadLocation) companySummaryResponse {
	return companySummaryResponse{
		ID:         c.ID.String(),
		Name:       c.Name.Value(),
		Rfc:        c.Rfc.Value(),
		IndustryID: c.IndustryID,
		Status:     c.Status.String(),
		Location:   location,
		LogoURL:    c.LogoURL,
		UpdatedAt:  c.UpdatedAt.UTC().Format(time.RFC3339Nano),
	}
}

// toMemberResponse maps the domain member entity into the wire shape
// for memberResponse.
func toMemberResponse(m *entities.CompanyMember) memberResponse {
	return memberResponse{
		ID:        m.ID.String(),
		UserID:    m.UserID.String(),
		CompanyID: m.CompanyID.String(),
		Role:      m.Role.String(),
		CreatedAt: m.CreatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
		UpdatedAt: m.UpdatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
	}
}

// toListMembersResponse maps a slice of member read-model rows into the
// wire shape for GET /me/company/members.
func toListMembersResponse(in []entities.MemberListRow) listMembersResponse {
	out := listMembersResponse{Members: make([]memberListItemResponse, 0, len(in))}
	for _, m := range in {
		out.Members = append(out.Members, memberListItemResponse{
			ID:        m.ID.String(),
			CompanyID: m.CompanyID.String(),
			Role:      m.Role,
			CreatedAt: m.CreatedAt,
			UpdatedAt: m.UpdatedAt,
			User:      toUserSummary(m.User),
			Workload:  memberWorkload{ActiveVacancies: m.ActiveVacancies},
		})
	}
	return out
}

// toUserSummary maps a member's user (or nil) into the nested wire shape.
func toUserSummary(u *entities.MemberUser) *userSummaryDTO {
	if u == nil {
		return nil
	}
	return &userSummaryDTO{
		ID:       u.ID.String(),
		FullName: u.FullName,
		Email:    u.Email,
	}
}

// requireSub extracts the JWT subject from the request context. The
// production wiring places claims via identityhttp.RequireAuth; tests
// inject them directly with identitysecurity.ContextWithClaims. If the
// auth middleware was bypassed (or ran with an empty sub), we return
// 401 here so the handler never reaches the use case with a blank
// subject.
func requireSub(w http.ResponseWriter, r *http.Request) (string, bool) {
	claims := identitysecurity.ClaimsFromContext(r.Context())
	if claims.Subject == "" {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeUnauthenticated))
		return "", false
	}
	return claims.Subject, true
}

// requireCompanyContext reads the CompanyContext that RequireCompanyRole
// injected after resolving `sub → users.id → company_members` (design
// D6 — "resolves once"). It is the entry guard for every GATED use case
// in this file: the four use cases that take `companyID uuid.UUID` in
// the service layer.
//
// If CompanyContext is missing from the request context, the handler
// has been reached without going through the middleware — a routing
// misconfiguration. We short-circuit fail-closed with 500 (NOT 401):
// a 401 would mislead the client into re-authenticating; the real
// failure is internal and should be loud.
func requireCompanyContext(w http.ResponseWriter, r *http.Request) (identitysecurity.CompanyContext, bool) {
	cc, ok := identitysecurity.CompanyContextFromContext(r.Context())
	if !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return identitysecurity.CompanyContext{}, false
	}
	return cc, true
}

// classifyMemberError is the flat errors.Is dispatcher for every domain
// sentinel the membership use cases can surface. Returns the stable catalog
// Definition (Code + Status + safe Message). Adding a new sentinel means
// adding one branch here — no other call site needs to change.
//
// Catalog mapping (canonical spec):
//
//	ErrUnknownSubject      → CodeUnauthenticated   (401) + "unauthenticated"
//	ErrNotAMember          → CodeNotFound          (404) + "company member not found"
//	ErrMemberExists        → CodeAlreadyExists     (409) + "user already has a company membership"
//	ErrMemberNotFound      → CodeNotFound          (404) + "company member not found"
//	ErrLastOwner           → CodeLastOwner         (409) + "company must retain at least one owner"
//	ErrUserNotFound        → CodeNotFound          (404) + "user not found"
//	ErrTargetNotRecruiter  → CodeInvalidRequest    (400) + "target user is not a recruiter"
//	ErrInvalidMemberRole   → CodeInvalidRequest    (400) + "invalid member role"
//	ErrCompanyNotFound     → CodeNotFound          (404) + "company not found"
//	ErrStakeholderRoleChange, ErrInvitation*, ErrCandidateAccount,
//	ErrAlreadyCompanyMember → their stakeholder catalog codes
//
// Anything else falls through to CodeInternalError (500) + canonical generic
// message; the real error is logged separately and absent from the wire.
//
// Note: this function does NOT check ErrUserNotFound against the
// specific FK that tripped (user_id vs company_id). Both collapse to
// 404 because the HTTP wire cannot meaningfully distinguish them —
// adding a ConstraintName-aware branch here would surface a richer
// 4xx but break the design's "404 for any FK miss" decision.
func classifyMemberError(err error) httpjson.Definition {
	switch {
	case errors.Is(err, entities.ErrUnknownSubject):
		return httpjson.Resolve(httpjson.CodeUnauthenticated)
	case errors.Is(err, entities.ErrNotAMember):
		return httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeNotFound), "company member not found")
	case errors.Is(err, entities.ErrMemberExists):
		return httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeAlreadyExists), "user already has a company membership")
	case errors.Is(err, entities.ErrLastOwner):
		return httpjson.Resolve(httpjson.CodeLastOwner)
	case errors.Is(err, entities.ErrMemberNotFound):
		return httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeNotFound), "company member not found")
	case errors.Is(err, entities.ErrUserNotFound), errors.Is(err, identityentities.ErrUserNotFound):
		return httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeNotFound), "user not found")
	case errors.Is(err, entities.ErrTargetNotRecruiter):
		return httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeInvalidRequest), "target user is not a recruiter")
	case errors.Is(err, valueobjects.ErrInvalidMemberRole):
		return httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeInvalidRequest), "invalid member role")
	case errors.Is(err, entities.ErrCompanyNotFound):
		return httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeNotFound), "company not found")
	case errors.Is(err, entities.ErrStakeholderRoleChange):
		return httpjson.Resolve(httpjson.CodeStakeholderRoleChangeNotSupported)
	case errors.Is(err, entities.ErrInvitationInvalid):
		return httpjson.Resolve(httpjson.CodeInvitationInvalid)
	case errors.Is(err, entities.ErrInvitationLimitReached):
		return httpjson.Resolve(httpjson.CodeInvitationLimitReached)
	case errors.Is(err, entities.ErrCandidateAccount):
		return httpjson.Resolve(httpjson.CodeCandidateAccount)
	case errors.Is(err, entities.ErrAlreadyCompanyMember):
		return httpjson.Resolve(httpjson.CodeAlreadyCompanyMember)
	default:
		return httpjson.Resolve(httpjson.CodeInternalError)
	}
}
