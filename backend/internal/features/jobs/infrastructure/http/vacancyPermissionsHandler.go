package http

import (
	"errors"
	"net/http"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancypermissions"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
)

// VacancyPermissionsHandler serves GET /v2/me/company/vacancy-permissions?ids=
// (docs/contracts/vacancy-permissions-v1.md). The route sits behind NoStore +
// requireAuth + requireRecruiter; identity comes only from the session company
// context and the store re-checks the gates transactionally.
type VacancyPermissionsHandler struct {
	reader vacancypermissions.Reader
}

// NewVacancyPermissionsHandler builds the handler. Construction performs no IO.
func NewVacancyPermissionsHandler(reader vacancypermissions.Reader) *VacancyPermissionsHandler {
	return &VacancyPermissionsHandler{reader: reader}
}

// vacancyPermissionItem is the wire item; allowed_actions is always an array.
type vacancyPermissionItem struct {
	ID             string   `json:"id"`
	AllowedActions []string `json:"allowed_actions"`
}

type vacancyPermissionsPage struct {
	Items []vacancyPermissionItem `json:"items"`
}

// Get answers the ids the caller may manage, in the request's first-occurrence
// order. A grammar error is 400 invalid_request; more than MaxIDs distinct ids
// is 400 validation_error on field ids with code too_many.
func (h *VacancyPermissionsHandler) Get(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	ids, err := vacancypermissions.ParseIDs(r.URL.RawQuery)
	if errors.Is(err, vacancypermissions.ErrTooMany) {
		httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "ids", Code: "too_many"}})
		return
	}
	if err != nil {
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInvalidRequest))
		return
	}
	items, err := h.reader.VacancyPermissions(r.Context(), cc.CompanyID, cc.UserID, ids)
	if err != nil {
		writeDraftError(w, err)
		return
	}
	out := vacancyPermissionsPage{Items: make([]vacancyPermissionItem, 0, len(items))}
	for _, item := range items {
		actions := item.AllowedActions
		if actions == nil {
			actions = []string{}
		}
		out.Items = append(out.Items, vacancyPermissionItem{ID: item.ID.String(), AllowedActions: actions})
	}
	httpjson.WriteJSON(w, http.StatusOK, out)
}
