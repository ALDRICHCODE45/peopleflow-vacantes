//go:build integration

package main

import (
	"context"
	"net/http"
	"testing"

	"github.com/google/uuid"
)

// Clients and contacts through the real router (client-approval-v1 §5.1): a recruiter manages them, another company
// sees nothing, and every answer is no-store.
func TestClientsFlow_ThroughTheRealRouter(t *testing.T) {
	h := newDraftFlowHarness(t)
	company, _, _ := draftFlowNewPrincipal(t, h.pool, "active")
	_, recruiterSub := company.addUser(t, "recruiter")
	recruiter := h.signer.validToken(t, recruiterSub)
	_, _, foreignSub := draftFlowNewPrincipal(t, h.pool, "active")
	foreign := h.signer.validToken(t, foreignSub)
	json := map[string]string{"Content-Type": "application/json"}

	created := h.do(t, "POST", "/me/company/requesters", `{"kind":"client","name":"Cerro Alto"}`, recruiter, json)
	if created.status != http.StatusCreated {
		t.Fatalf("requester %d %s", created.status, created.body)
	}
	client := draftFlowObject(t, created.body)["id"].(string)
	contacts := "/v2/me/company/clients/" + client + "/contacts"

	list := h.do(t, "GET", "/v2/me/company/clients", "", recruiter, nil)
	draftFlowAssertNoStore(t, list)
	shAssertBody(t, list, 200, map[string]any{"next_cursor": nil, "items": []any{
		map[string]any{"id": client, "kind": "client", "name": "Cerro Alto", "active_contacts": float64(0)},
	}})

	body := `{"full_name":"Laura Méndez","email":"Laura@cerroalto.example","phone":null,"can_decide":true}`
	first := h.do(t, "POST", contacts, body, recruiter, json)
	if first.status != http.StatusCreated {
		t.Fatalf("contact %d %s", first.status, first.body)
	}
	contact := draftFlowObject(t, first.body)
	if contact["email"] != "Laura@cerroalto.example" || contact["phone"] != nil || contact["disabled_at"] != nil {
		t.Fatalf("contact %v", contact)
	}
	draftFlowAssertCatalogError(t, h.do(t, "POST", contacts, body, recruiter, json), 409, "contact_email_duplicate")
	draftFlowAssertCatalogError(t, h.do(t, "POST", contacts, `{"full_name":"Ana","email":"a@b.example,c@d.example","can_decide":true}`, recruiter, json), 400, "validation_error")

	one := contacts + "/" + contact["id"].(string)
	for _, tc := range []struct{ method, path, body string }{
		{"GET", "/v2/me/company/clients/" + client, ""},
		{"GET", contacts, ""},
		{"POST", contacts, `{"full_name":"Intruso","email":"x@y.example","can_decide":true}`},
		{"PUT", one, `{"full_name":"Intruso","phone":null,"can_decide":false}`},
		{"DELETE", one, ""},
	} {
		draftFlowAssertCatalogError(t, h.do(t, tc.method, tc.path, tc.body, foreign, json), 404, "not_found")
	}
	draftFlowAssertCatalogError(t, h.do(t, "PUT", "/v2/me/company/clients/"+uuid.NewString()+"/contacts/"+contact["id"].(string), `{"full_name":"Otra","phone":null,"can_decide":false}`, recruiter, json), 404, "not_found")

	// The list also says what happened with their emails.
	contact["email_bounced"], contact["reminders_off"] = false, false
	shAssertBody(t, h.do(t, "GET", contacts, "", recruiter, nil), 200, map[string]any{"items": []any{contact}})
	t.Cleanup(func() {
		_, _ = h.pool.Exec(context.Background(), `DELETE FROM email_suppressions WHERE address='laura@cerroalto.example'`)
	})
	for _, happened := range []string{`INSERT INTO email_suppressions(address,reason) VALUES('laura@cerroalto.example','bounce')`, `UPDATE client_contacts SET reminder_unsubscribed_at=now() WHERE id='` + contact["id"].(string) + `'`} {
		if _, err := h.pool.Exec(t.Context(), happened); err != nil {
			t.Fatal(err)
		}
	}
	contact["email_bounced"], contact["reminders_off"] = true, true
	shAssertBody(t, h.do(t, "GET", contacts, "", recruiter, nil), 200, map[string]any{"items": []any{contact}})
	if gone := h.do(t, "DELETE", one, "", recruiter, nil); gone.status != http.StatusNoContent {
		t.Fatalf("disable %d %s", gone.status, gone.body)
	}
	if again := h.do(t, "POST", contacts, body, recruiter, json); again.status != http.StatusCreated {
		t.Fatalf("the disabled contact must free its email: %d %s", again.status, again.body)
	}
}
