//go:build integration

package main

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Who asks for vacancies and how they answer (clients-report-v1), over candidates really sent to a client.

type clientsReportAnswer struct {
	Total struct {
		Asked, Answers int
		ToAnswer       *float64 `json:"median_business_days_to_answer"`
	}
	Clients []struct {
		Requester *struct {
			Kind string
			ID   uuid.UUID
			Name string
		}
		Asked, Open int
		Answers     *struct {
			Total, Yes, Waiting int
			Median              *float64 `json:"median_business_days"`
			Reasons             []struct {
				Reason  string
				Answers int
			}
		}
		Vacancies []struct {
			State string
			Asked bool
		}
	}
	Waiting []struct {
		Candidates int
		Since      time.Time
	}
}

func clientsReport(t *testing.T, h *draftFlowHarness, as draftFlowActor, query string) clientsReportAnswer {
	t.Helper()
	r := h.do(t, "GET", "/v2/me/company/metrics/clients?"+query, "", as.token, nil)
	var out clientsReportAnswer
	if err := json.Unmarshal(r.body, &out); err != nil || r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	return out
}

func TestClientsReport(t *testing.T) {
	h, _, actor := sendHarness(t)
	w := newSendWorld(t, h, actor)
	run := func(query string, args ...any) {
		t.Helper()
		if _, err := h.pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	// June of 2026, with no holiday: published and sent on Monday the 1st.
	yes, no, quiet, gone := w.seed(t, 0), w.seed(t, 0), w.seed(t, 0), w.seed(t, 0)
	w.mustSend(t, w.body(yes, no, quiet, gone))
	run(`UPDATE vacancy_processes SET published_at='2026-06-01T18:00:00Z' WHERE id=$1`, w.vacancy)
	run(`UPDATE client_batches SET sent_at='2026-06-01T18:00:00Z' WHERE vacancy_id=$1`, w.vacancy)
	run(`UPDATE client_submissions SET status='approved', decided_at='2026-06-03T18:00:00Z' WHERE participation_id=$1`, yes)
	run(`UPDATE client_submissions SET status='rejected', decided_at='2026-06-09T18:00:00Z', decision_reason_code='wrong_profile' WHERE participation_id=$1`, no)
	// Nobody waits for the answer about somebody who is not in the vacancy any more.
	run(`UPDATE process_participations SET discarded_at=now(), previous_stage_id=$2, reason_group='recruiter', reason_code='other', comment='Ya no' WHERE id=$1`, gone, w.stages[0].ID)

	const june = "from=2026-06-01&to=2026-06-30"
	got := clientsReport(t, h, actor, june)
	if len(got.Clients) != 1 || got.Total.Asked != 1 || got.Total.Answers != 2 || got.Total.ToAnswer == nil || *got.Total.ToAnswer != 4 {
		t.Fatalf("%+v", got)
	}
	c := got.Clients[0]
	if c.Requester == nil || c.Requester.ID.String() != w.client || c.Requester.Name == "" || c.Asked != 1 || c.Open != 1 || len(c.Vacancies) != 1 || c.Vacancies[0].State != "open" || !c.Vacancies[0].Asked {
		t.Errorf("who asked: %+v", c)
	}
	if a := c.Answers; a == nil || a.Total != 2 || a.Yes != 1 || a.Waiting != 1 || *a.Median != 4 || len(a.Reasons) != 1 || a.Reasons[0].Reason != "wrong_profile" {
		t.Errorf("two and six business days, and one awaited: %+v", c.Answers)
	}
	if len(got.Waiting) != 1 || got.Waiting[0].Candidates != 1 || got.Waiting[0].Since.Day() != 1 {
		t.Errorf("%+v", got.Waiting)
	}
	// It was an area of the company who asked and answered: both can.
	if c.Requester.Kind != "internal_area" {
		t.Errorf("%+v", c.Requester)
	}
	if none := clientsReport(t, h, actor, june+"&requester_kind=client"); len(none.Clients) != 0 || len(none.Waiting) != 0 {
		t.Errorf("%+v", none)
	}

	other := newProcessCase(t)
	if strange := clientsReport(t, other.draftFlowHarness, other.stakeholder, june); len(strange.Clients) != 0 {
		t.Errorf("the clients of another company: %+v", strange)
	}
	other.want(t, other.do(t, "GET", "/v2/me/company/metrics/clients?"+june, "", other.recruiter.token, nil), 403, "")
	other.want(t, other.do(t, "GET", "/v2/me/company/metrics/clients?"+june+"&process_kind=original", "", other.owner.token, nil), 422, "invalid_filter")
}
