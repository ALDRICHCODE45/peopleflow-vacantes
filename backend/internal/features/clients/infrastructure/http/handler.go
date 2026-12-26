package http

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/domain"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

const maxContactBodyBytes = 4096

type Handler struct {
	store        application.Store
	decodeCursor application.CursorDecoder
}

func NewHandler(store application.Store, decodeCursor application.CursorDecoder) *Handler {
	return &Handler{store: store, decodeCursor: decodeCursor}
}

// RegisterRoutes mounts the routes for owners and recruiters; a stakeholder reads neither clients nor their contacts.
func (h *Handler) RegisterRoutes(r chi.Router, requireRecruiter func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireRecruiter)
		r.Get("/v2/me/company/clients", h.listClients)
		r.Get("/v2/me/company/clients/{id}", h.getClient)
		r.Get("/v2/me/company/clients/{id}/contacts", h.listContacts)
		r.Post("/v2/me/company/clients/{id}/contacts", h.createContact)
		r.Put("/v2/me/company/clients/{id}/contacts/{cid}", h.updateContact)
		r.Delete("/v2/me/company/clients/{id}/contacts/{cid}", h.disableContact)
	})
}

type clientItem struct {
	ID             string `json:"id"`
	Kind           string `json:"kind"`
	Name           string `json:"name"`
	ActiveContacts int64  `json:"active_contacts"`
}

type clientPageResponse struct {
	Items      []clientItem `json:"items"`
	NextCursor *string      `json:"next_cursor"`
}

type contactItem struct {
	ID         string  `json:"id"`
	ClientID   string  `json:"client_id"`
	FullName   string  `json:"full_name"`
	Email      string  `json:"email"`
	Phone      *string `json:"phone"`
	CanDecide  bool    `json:"can_decide"`
	DisabledAt *string `json:"disabled_at"`
	CreatedAt  string  `json:"created_at"`
	// Only in the list.
	EmailBounced *bool `json:"email_bounced,omitempty"`
	RemindersOff *bool `json:"reminders_off,omitempty"`
}

type contactList struct {
	Items []contactItem `json:"items"`
}

func (h *Handler) listClients(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}

	values, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return
	}

	req := application.ListClientsRequest{Limit: 20}
	if v := values.Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 50 {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
			return
		}
		req.Limit = n
	}
	if v := values.Get("cursor"); v != "" {
		nameKey, id, err := h.decodeCursor(v)
		if err != nil {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
			return
		}
		req.AfterNameKey = nameKey
		req.AfterID = id
	}

	page, err := h.store.ListClients(r.Context(), cc.CompanyID, req)
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return
	}

	out := clientPageResponse{Items: make([]clientItem, 0, len(page.Items))}
	for _, c := range page.Items {
		out.Items = append(out.Items, clientItem{
			ID: c.ID.String(), Kind: c.Kind, Name: c.Name, ActiveContacts: c.ActiveContacts,
		})
	}
	if page.NextCursor != "" {
		out.NextCursor = &page.NextCursor
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) getClient(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	clientID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	c, err := h.store.GetClient(r.Context(), cc.CompanyID, clientID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, clientItem{
		ID: c.ID.String(), Kind: c.Kind, Name: c.Name, ActiveContacts: c.ActiveContacts,
	})
}

func (h *Handler) listContacts(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	clientID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	contacts, err := h.store.ListContacts(r.Context(), cc.CompanyID, clientID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	out := contactList{Items: make([]contactItem, 0, len(contacts))}
	for _, c := range contacts {
		out.Items = append(out.Items, toContactItem(c))
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

type createContactBody struct {
	FullName  *string `json:"full_name"`
	Email     *string `json:"email"`
	Phone     *string `json:"phone"`
	CanDecide *bool   `json:"can_decide"`
}

func (h *Handler) createContact(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	clientID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}

	body, err := readBody(w, r)
	if err != nil {
		return
	}
	var req createContactBody
	if err := decodeStrict(body, &req); err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return
	}

	canDecide := true
	if req.CanDecide != nil {
		canDecide = *req.CanDecide
	}

	fullName := ""
	if req.FullName != nil {
		fullName = *req.FullName
	}
	email := ""
	if req.Email != nil {
		email = *req.Email
	}

	contact, err := h.store.CreateContact(r.Context(), cc.CompanyID, clientID, cc.UserID, domain.CreateContactInput{
		FullName:  fullName,
		Email:     email,
		Phone:     req.Phone,
		CanDecide: canDecide,
	})
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusCreated, toContactItem(contact))
}

type updateContactBody struct {
	FullName  *string `json:"full_name"`
	Phone     *string `json:"phone"`
	CanDecide *bool   `json:"can_decide"`
}

func (h *Handler) updateContact(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	clientID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	contactID, err := uuid.Parse(chi.URLParam(r, "cid"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}

	body, err := readBody(w, r)
	if err != nil {
		return
	}
	var req updateContactBody
	if err := decodeStrict(body, &req); err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return
	}

	if req.CanDecide == nil {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "can_decide", Code: "required"}})
		return
	}
	fullName := ""
	if req.FullName != nil {
		fullName = *req.FullName
	}

	contact, err := h.store.UpdateContact(r.Context(), cc.CompanyID, clientID, contactID, cc.UserID, domain.UpdateContactInput{
		FullName:  fullName,
		Phone:     req.Phone,
		CanDecide: *req.CanDecide,
	})
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, toContactItem(contact))
}

func (h *Handler) disableContact(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	clientID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}
	contactID, err := uuid.Parse(chi.URLParam(r, "cid"))
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
		return
	}

	if err := h.store.DisableContact(r.Context(), cc.CompanyID, clientID, contactID, cc.UserID); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func toContactItem(c domain.Contact) contactItem {
	item := contactItem{
		ID:        c.ID.String(),
		ClientID:  c.ClientID.String(),
		FullName:  c.FullName,
		Email:     c.Email,
		CanDecide: c.CanDecide,
		CreatedAt: c.CreatedAt.Format("2006-01-02T15:04:05Z07:00"),
	}
	if c.Phone != nil {
		item.Phone = c.Phone
	}
	if c.DisabledAt != nil {
		s := c.DisabledAt.Format("2006-01-02T15:04:05Z07:00")
		item.DisabledAt = &s
	}
	if c.Delivery != nil {
		item.EmailBounced, item.RemindersOff = &c.Delivery.Bounced, &c.Delivery.RemindersOff
	}
	return item
}

func requireCompanyContext(w http.ResponseWriter, r *http.Request) (identitysecurity.CompanyContext, bool) {
	cc, ok := identitysecurity.CompanyContextFromContext(r.Context())
	if !ok {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
		return identitysecurity.CompanyContext{}, false
	}
	return cc, true
}

func writeStoreError(w http.ResponseWriter, err error) {
	var ve *domain.ValidationError
	switch {
	case errors.Is(err, domain.ErrNotFound):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
	case errors.Is(err, domain.ErrUnauthenticated):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeUnauthenticated))
	case errors.Is(err, domain.ErrCompanyInactive):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeCompanyInactive))
	case errors.Is(err, domain.ErrCompanyNotActive):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeCompanyNotActive))
	case errors.Is(err, domain.ErrForbidden):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeForbidden))
	case errors.Is(err, domain.ErrContactDisabled):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeNotFound))
	case errors.Is(err, domain.ErrEmailDuplicate):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeContactEmailDuplicate))
	case errors.As(err, &ve):
		fields := make([]httpjson.ValidationField, 0, len(ve.Fields))
		for _, f := range ve.Fields {
			fields = append(fields, httpjson.ValidationField{Field: f.Field, Code: f.Code})
		}
		httpjson.WriteValidationError(w, fields)
	default:
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
	}
}

func readBody(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxContactBodyBytes))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodePayloadTooLarge))
		} else {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		}
		return nil, err
	}
	return body, nil
}

func decodeStrict(raw []byte, dst any) error {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return errors.New("invalid request")
	}
	if !noDuplicateKeys(trimmed) {
		return errors.New("duplicate key")
	}
	dec := json.NewDecoder(bytes.NewReader(trimmed))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return errors.New("trailing data")
	}
	return nil
}

func noDuplicateKeys(raw []byte) bool {
	dec := json.NewDecoder(bytes.NewReader(raw))
	tok, err := dec.Token()
	if err != nil || tok != json.Delim('{') {
		return false
	}
	seen := map[string]bool{}
	for dec.More() {
		tok, err := dec.Token()
		name, ok := tok.(string)
		if err != nil || !ok || seen[name] {
			return false
		}
		seen[name] = true
		var skip json.RawMessage
		if err := dec.Decode(&skip); err != nil {
			return false
		}
	}
	return true
}
