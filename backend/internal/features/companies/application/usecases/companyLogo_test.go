// Unit tests for the company logo use cases (odd/tasks/company-logo-upload.md
// S5-S6): PUT /v2/me/company/logo and DELETE /v2/me/company/logo.
package usecases

import (
	"context"
	"errors"
	"testing"
	"time"

	auditentities "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/dtos"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/repositories"
	"github.com/google/uuid"
)

type logoSetCall struct {
	company, media uuid.UUID
	url            string
	event          auditentities.AuditEvent
}

type fakeLogoWriter struct {
	sets      []logoSetCall
	clears    []auditentities.AuditEvent
	updatedAt time.Time
	err       error
}

func (f *fakeLogoWriter) SetCompanyLogo(_ context.Context, company, media uuid.UUID, url string, event auditentities.AuditEvent) (time.Time, error) {
	f.sets = append(f.sets, logoSetCall{company, media, url, event})
	return f.updatedAt, f.err
}

func (f *fakeLogoWriter) ClearCompanyLogo(_ context.Context, company uuid.UUID, event auditentities.AuditEvent) error {
	f.clears = append(f.clears, event)
	return f.err
}

var _ repositories.CompanyLogoWriter = (*fakeLogoWriter)(nil)

func assertLogoEvent(t *testing.T, got auditentities.AuditEvent, company, user uuid.UUID) {
	t.Helper()
	if got.ID == uuid.Nil || got.ActorType != auditentities.ActorTypeUser || got.ActorID == nil || *got.ActorID != user ||
		got.EventType != auditentities.EventCompanyUpdated || got.EntityType != auditentities.EntityCompany || got.EntityID != company {
		t.Fatalf("event = %+v", got)
	}
	if got.Metadata == nil || len(got.Metadata) != 0 {
		t.Fatalf("metadata must be the empty object, got %#v", got.Metadata)
	}
}

func TestSetCompanyLogo_WritesAbsoluteURLAndAudit(t *testing.T) {
	company, user, media := uuid.New(), uuid.New(), uuid.New()
	at := time.Date(2026, 12, 12, 10, 0, 0, 123456000, time.FixedZone("x", -6*3600))
	w := &fakeLogoWriter{updatedAt: at}
	s := NewCompanyService(nil).WithLogo(w, "https://app.example.test")
	got, err := s.SetCompanyLogo(context.Background(), company, user, media)
	if err != nil {
		t.Fatal(err)
	}
	wantURL := "https://app.example.test/media/sitios/" + media.String()
	want := &dtos.CompanyLogoDto{LogoURL: wantURL, LogoMediaID: media.String(), UpdatedAt: at.UTC()}
	if *got != *want || got.UpdatedAt.Location() != time.UTC {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	if len(w.sets) != 1 || w.sets[0].company != company || w.sets[0].media != media || w.sets[0].url != wantURL {
		t.Fatalf("writer calls = %+v", w.sets)
	}
	assertLogoEvent(t, w.sets[0].event, company, user)
}

func TestSetCompanyLogo_FailsClosedWithoutWriting(t *testing.T) {
	company, user, media := uuid.New(), uuid.New(), uuid.New()
	for _, tc := range []struct {
		name  string
		base  string
		user  uuid.UUID
		media uuid.UUID
		want  error
	}{
		{"base url unset", "", user, media, ErrCompanyLogoUnavailable},
		{"zero actor", "https://app.example.test", uuid.Nil, media, ErrMissingActorIdentity},
		{"nil media", "https://app.example.test", user, uuid.Nil, entities.ErrCompanyLogoMediaInvalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := &fakeLogoWriter{}
			_, err := NewCompanyService(nil).WithLogo(w, tc.base).SetCompanyLogo(context.Background(), company, tc.user, tc.media)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
			if len(w.sets) != 0 {
				t.Fatal("writer called")
			}
		})
	}
}

func TestSetCompanyLogo_PropagatesWriterErrors(t *testing.T) {
	for _, want := range []error{entities.ErrCompanyLogoMediaInvalid, entities.ErrCompanyNotFound, errors.New("boom")} {
		w := &fakeLogoWriter{err: want}
		got, err := NewCompanyService(nil).WithLogo(w, "https://app.example.test").SetCompanyLogo(context.Background(), uuid.New(), uuid.New(), uuid.New())
		if got != nil || !errors.Is(err, want) {
			t.Fatalf("got %v, %v; want %v", got, err, want)
		}
	}
}

func TestSetCompanyLogo_WithoutWriterIsInternal(t *testing.T) {
	_, err := NewCompanyService(nil).SetCompanyLogo(context.Background(), uuid.New(), uuid.New(), uuid.New())
	if err == nil || errors.Is(err, ErrCompanyLogoUnavailable) {
		t.Fatalf("err = %v, want an internal error", err)
	}
}

// DELETE needs no base URL: clearing never builds a URL.
func TestClearCompanyLogo(t *testing.T) {
	company, user := uuid.New(), uuid.New()
	w := &fakeLogoWriter{}
	if err := NewCompanyService(nil).WithLogo(w, "").ClearCompanyLogo(context.Background(), company, user); err != nil {
		t.Fatal(err)
	}
	if len(w.clears) != 1 {
		t.Fatalf("clears = %d", len(w.clears))
	}
	assertLogoEvent(t, w.clears[0], company, user)

	w = &fakeLogoWriter{}
	if err := NewCompanyService(nil).WithLogo(w, "").ClearCompanyLogo(context.Background(), company, uuid.Nil); !errors.Is(err, ErrMissingActorIdentity) || len(w.clears) != 0 {
		t.Fatalf("zero actor: %v, %d clears", err, len(w.clears))
	}
}
