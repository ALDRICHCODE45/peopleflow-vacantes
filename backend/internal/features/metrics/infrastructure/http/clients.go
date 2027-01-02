package http

import "net/http"

// Clients serves GET /v2/me/company/metrics/clients (clients-report-v1 §2).
func (h *Handler) Clients(w http.ResponseWriter, r *http.Request) {
	cc, ok := companyContext(w, r)
	if !ok {
		return
	}
	body, err := h.service.Clients(r.Context(), cc.CompanyID, r.URL.RawQuery)
	respond(w, body, err)
}
