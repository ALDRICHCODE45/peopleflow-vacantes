package http

import "net/http"

// DeliveryTime serves GET /v2/me/company/metrics/delivery-time (delivery-time-v1 §2).
func (h *Handler) DeliveryTime(w http.ResponseWriter, r *http.Request) {
	cc, ok := companyContext(w, r)
	if !ok {
		return
	}
	body, err := h.service.DeliveryTime(r.Context(), cc.CompanyID, r.URL.RawQuery)
	respond(w, body, err)
}
