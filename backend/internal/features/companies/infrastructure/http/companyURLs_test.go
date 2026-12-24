package http

import (
	"net/http"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/valueobjects"
	identitysecurity "github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/security"
	"github.com/google/uuid"
)

const companyURLsRejected = `{"error":"validation failed","code":"validation_error","fields":[{"field":"website","code":"invalid"},{"field":"logo_url","code":"invalid"}]}` + "\n"

func TestUpdateCompanyHandler_InvalidURLsReturn400WithFields(t *testing.T) {
	row := mustCompany(uuid.New())
	repo := &stubUpdateServiceRepo{getForUpdateOut: row}
	cc := identitysecurity.CompanyContext{CompanyID: row.ID, UserID: uuid.New(), Role: valueobjects.OwnerRole}
	body := `{"website":"javascript:alert(1)","logo_url":"http://acme.com/logo.png"}`

	rec := doPatch(t, newUpdateRouter(t, repo, cc), body, row.UpdatedAt.Format(time.RFC3339), cc)
	if rec.Code != http.StatusBadRequest || rec.Body.String() != companyURLsRejected {
		t.Errorf("got %d %s", rec.Code, rec.Body.String())
	}

	// A stale token still wins over field validation.
	rec = doPatch(t, newUpdateRouter(t, repo, cc), body, "", cc)
	if rec.Code != http.StatusConflict {
		t.Errorf("stale token: want 409, got %d %s", rec.Code, rec.Body.String())
	}
	if repo.updateCalls != 0 {
		t.Errorf("rejected request reached the repository %d times", repo.updateCalls)
	}
}

func TestCreateCompany_InvalidURLsReturn400WithFields(t *testing.T) {
	bootstrap := &stubBootstrapRepo{}
	router := newTestRouter(newTestHandlerWithBootstrap(&stubRepo{}, bootstrap))
	rec := doPost(t, router, `{"name":"Acme SA de CV","rfc":"AAA010101AAA","industry_id":"tech","website":"javascript:alert(1)","logo_url":"http://acme.com/logo.png"}`)
	if rec.Code != http.StatusBadRequest || rec.Body.String() != companyURLsRejected {
		t.Errorf("got %d %s", rec.Code, rec.Body.String())
	}
	if bootstrap.company != nil {
		t.Error("a company with invalid URLs was saved")
	}
}
