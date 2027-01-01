package http

import "net/http"

// Process serves GET /v2/me/company/metrics/process (process-report-v1 §2).
func (h *Handler) Process(w http.ResponseWriter, r *http.Request) {
	cc, ok := companyContext(w, r)
	if !ok {
		return
	}
	body, err := h.service.Process(r.Context(), cc.CompanyID, r.URL.RawQuery)
	respond(w, body, err)
}

// ProcessPeople serves GET /v2/me/company/metrics/process-people (process-report-v1 §3); each page is audited before it is
// served.
func (h *Handler) ProcessPeople(w http.ResponseWriter, r *http.Request) {
	cc, ok := companyContext(w, r)
	if !ok {
		return
	}
	body, err := h.service.ListProcessPeople(r.Context(), cc.CompanyID, cc.UserID, r.URL.RawQuery)
	respond(w, body, err)
}
