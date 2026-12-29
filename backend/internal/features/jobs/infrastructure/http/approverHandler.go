package http

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/infrastructure/postgres/draftstore"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/google/uuid"
)

// ApproverHandler serves column-questions-v1 §2.2.
type ApproverHandler struct{ store *draftstore.Store }

func NewApproverHandler(store *draftstore.Store) *ApproverHandler {
	return &ApproverHandler{store: store}
}

func (h *ApproverHandler) Get(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	out, err := h.store.GetApprover(r.Context(), who.CompanyID, who.UserID, id)
	if err != nil {
		writeDraftError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func (h *ApproverHandler) Put(w http.ResponseWriter, r *http.Request) {
	who, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	id, ok := draftID(w, r)
	var in struct {
		Version *int64          `json:"version"`
		UserID  json.RawMessage `json:"user_id"`
	}
	if !ok || !readTemplateBody(w, r, &in) {
		return
	}
	var invalid []httpjson.ValidationField
	if in.Version == nil {
		invalid = append(invalid, httpjson.ValidationField{Field: "version", Code: "required"})
	}
	// Nobody is said with null: a body that forgets the person never takes them away.
	var user *uuid.UUID
	if in.UserID == nil {
		invalid = append(invalid, httpjson.ValidationField{Field: "user_id", Code: "required"})
	} else if err := json.Unmarshal(in.UserID, &user); err != nil {
		invalid = append(invalid, httpjson.ValidationField{Field: "user_id", Code: "invalid"})
	}
	if len(invalid) > 0 {
		httpjson.WriteValidationError(w, invalid)
		return
	}
	out, err := h.store.PutApprover(r.Context(), who.CompanyID, who.UserID, id, *in.Version, user)
	if err != nil {
		writeApproverError(w, err, out)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}

func writeApproverError(w http.ResponseWriter, err error, current draftstore.ApproverView) {
	switch {
	case errors.Is(err, draftstore.ErrApproverChanged):
		httpjson.WriteProcessSettingsChanged(w, current)
	case errors.Is(err, draftstore.ErrApproverInvalid):
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "user_id", Code: "invalid"}})
	default:
		writeDraftError(w, err)
	}
}
