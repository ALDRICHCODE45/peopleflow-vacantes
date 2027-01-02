package board

import (
	"context"
	"net/http"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/google/uuid"
)

// FieldStore writes what the company wants to know of somebody (process-fields-v1 §3).
type FieldStore interface {
	PutFields(ctx context.Context, company, actor, id, pid uuid.UUID, body []byte) ([]app.FilledField, error)
}

type FieldsHandler struct{ store FieldStore }

func NewFieldsHandler(store FieldStore) *FieldsHandler { return &FieldsHandler{store: store} }

func (h *FieldsHandler) Put(w http.ResponseWriter, r *http.Request) {
	cc, id, pid, ok := paramsOf(w, r, true, h != nil && h.store != nil)
	if !ok {
		return
	}
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	out, err := h.store.PutFields(r.Context(), cc.CompanyID, cc.UserID, id, pid, body)
	if err != nil {
		writeError(w, err)
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, struct {
		Fields []app.FilledField `json:"fields"`
	}{out})
}
