//go:build integration

package v2

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/v2"
	"github.com/google/uuid"
)

func withSalary(body, salary string) string {
	return strings.TrimSuffix(body, "}") + `,"expected_salary":` + salary + `}`
}

func storedSalary(t *testing.T, f fixture, sub string) string {
	t.Helper()
	var got string
	if err := f.pool.QueryRow(context.Background(), `SELECT concat_ws(' ',p.expected_salary_amount,p.expected_salary_currency,p.expected_salary_period,p.expected_salary_basis) FROM process_participations p JOIN users u ON u.id=p.candidate_id WHERE p.process_id=$1 AND u.cognito_sub=$2`, f.vacancy, sub).Scan(&got); err != nil {
		t.Fatal(err)
	}
	return got
}

func TestApplyExpectedSalary(t *testing.T) {
	f := setup(t)
	ctx := context.Background()
	cv, err := f.library.Upload(ctx, f.sub, "Resume", "cv.pdf", []byte("%PDF-1"))
	if err != nil {
		t.Fatal(err)
	}
	other, err := f.library.Upload(ctx, f.other, "Resume", "cv.pdf", []byte("%PDF-1"))
	if err != nil {
		t.Fatal(err)
	}
	// A malformed salary writes nothing.
	before := f.effects(t)
	for _, raw := range []string{`null`, `32000`, `{"amount":32000.5,"currency":"MXN","period":"monthly","basis":"net"}`, `{"amount":32000,"currency":"MXN","period":"monthly"}`} {
		if w := applyHTTP(t, f, f.sub, withSalary(applyBody(f, cv.ID, ""), raw)); w.Code != 400 || !strings.Contains(w.Body.String(), `"code":"invalid_request"`) {
			t.Fatalf("%s: %d %s", raw, w.Code, w.Body.String())
		}
	}
	if got := f.effects(t); got != before {
		t.Fatal("a refused salary changed state", got)
	}
	const salary = `{"amount":32000,"currency":"MXN","period":"monthly","basis":"net"}`
	w := applyHTTP(t, f, f.sub, withSalary(applyBody(f, cv.ID, ""), salary))
	var created map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil || w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	if got := storedSalary(t, f, f.sub); got != "32000 MXN monthly net" {
		t.Fatal(got)
	}
	// It is frozen: what the profile says later is another matter.
	if _, err := f.pool.Exec(ctx, `UPDATE candidate_profiles SET expected_salary=99000,expected_salary_basis='gross' WHERE user_id=(SELECT id FROM users WHERE cognito_sub=$1)`, f.sub); err != nil {
		t.Fatal(err)
	}
	if got := storedSalary(t, f, f.sub); got != "32000 MXN monthly net" {
		t.Fatal(got)
	}
	// The amount is not logged.
	var metadata string
	if err := f.pool.QueryRow(ctx, `SELECT metadata::text FROM audit_events WHERE entity_id=$1 AND event_type='VacancyApplicationSubmitted'`, created["id"]).Scan(&metadata); err != nil || strings.Contains(metadata, "32000") || strings.Contains(metadata, "salary") {
		t.Fatal(metadata, err)
	}
	// Without it nothing is written, whatever the profile says.
	if w := applyHTTP(t, f, f.other, applyBody(f, other.ID, "")); w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	if got := storedSalary(t, f, f.other); got != "" {
		t.Fatal(got)
	}
}

func TestApplyExpectedSalaryReplay(t *testing.T) {
	f := setup(t)
	ctx := context.Background()
	cv, err := f.library.Upload(ctx, f.sub, "Resume", "cv.pdf", []byte("%PDF-1"))
	if err != nil {
		t.Fatal(err)
	}
	request := func(amount int) app.Request {
		return app.Request{CVID: cv.ID, Revision: f.form.Revision, Answers: []app.Answer{{QuestionID: f.form.Questions[0].ID, Text: "Because", HasText: true}}, ExpectedSalary: &app.ExpectedSalary{Amount: amount, Currency: "MXN", Period: "monthly", Basis: "net"}}
	}
	key := uuid.New()
	first, err := f.store.Apply(ctx, f.sub, f.vacancy, key, request(32000))
	if err != nil {
		t.Fatal(err)
	}
	again, err := f.store.Apply(ctx, f.sub, f.vacancy, key, request(32000))
	if err != nil || !again.Replayed {
		t.Fatal(again, err)
	}
	var a, b app.Submitted
	if json.Unmarshal(first.Body, &a) != nil || json.Unmarshal(again.Body, &b) != nil || a.ID != b.ID {
		t.Fatal(string(first.Body), string(again.Body))
	}
	if _, err = f.store.Apply(ctx, f.sub, f.vacancy, key, request(40000)); err != app.ErrIdempotencyConflict {
		t.Fatal("another salary with the same key must conflict", err)
	}
}
