//go:build integration

package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
)

type meeting map[string]any

func (m meeting) with(changes meeting) meeting {
	out := meeting{}
	for _, part := range []meeting{m, changes} {
		for key, value := range part {
			out[key] = value
		}
	}
	return out
}

type meetingAnswer struct {
	ID        string
	Vacancy   struct{ ID, Title string }
	Client    *struct{ ID, Kind, Name string }
	Candidate struct {
		Participation string `json:"participation_id"`
		Name          string `json:"full_name"`
		Active        bool
	}
	StartsAt    time.Time `json:"starts_at"`
	Minutes     int       `json:"duration_minutes"`
	Mode        string
	Place       *string
	Message     *string
	Status      string
	Outcome     *string
	Sequence    int
	Version     int64
	ScheduledBy string `json:"scheduled_by_name"`
	Mine        bool
	Guests      []struct {
		Kind, Name, Response string
		Email                *string
		Told, Me             bool
	}
	Can struct{ Change, Cancel, Outcome bool }
}

func (a meetingAnswer) guests() string {
	out := []string{}
	for _, guest := range a.Guests {
		out = append(out, guest.Kind+" "+guest.Name+" "+guest.Response)
	}
	return strings.Join(out, ", ")
}

type calendarAnswer struct {
	Items      []meetingAnswer
	ToSchedule []struct {
		Candidate struct {
			Participation string `json:"participation_id"`
			Name          string `json:"full_name"`
		}
		Vacancy struct{ ID string }
		Client  *struct{ Name string }
		Reason  string
		With    *string
		Stage   *struct{ ID, Name string }
		Days    []string `json:"client_days"`
		Note    *string  `json:"client_note"`
	} `json:"to_schedule"`
	Now time.Time
	Me  string
}

const tomorrow = 24 * time.Hour

func plan(participation string, in time.Duration) meeting {
	return meeting{"id": uuid.NewString(), "participation_id": participation, "starts_at": time.Now().Add(in).UTC().Format(time.RFC3339), "duration_minutes": 45, "mode": "video"}
}

func (w *portalWorld) meet(t *testing.T, who draftFlowActor, method, path string, body any) draftFlowResponse {
	t.Helper()
	raw := ""
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		raw = string(encoded)
	}
	r := w.h.do(t, method, draftFlowV2Path+"/"+w.vacancy+"/interviews"+path, raw, who.token, nil)
	draftFlowAssertNoStore(t, r)
	return r
}

func (w *portalWorld) met(t *testing.T, r draftFlowResponse, status int) (out meetingAnswer) {
	t.Helper()
	if r.status != status {
		t.Fatalf("%d %s, want %d", r.status, r.body, status)
	}
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *portalWorld) refused(t *testing.T, name string, r draftFlowResponse, status int, code string, fields ...string) {
	t.Helper()
	got := draftFlowObject(t, r.body)
	if r.status != status || got["code"] != code {
		t.Errorf("%s: %d %s, want %d %s", name, r.status, r.body, status, code)
		return
	}
	for _, field := range fields {
		if !strings.Contains(string(r.body), field) {
			t.Errorf("%s: %s, want %s", name, r.body, field)
		}
	}
}

func (w *portalWorld) calendar(t *testing.T, who draftFlowActor) (out calendarAnswer) {
	t.Helper()
	query := url.Values{"from": {time.Now().Add(-10 * tomorrow).UTC().Format(time.RFC3339)}, "to": {time.Now().Add(30 * tomorrow).UTC().Format(time.RFC3339)}}
	r := w.h.do(t, "GET", "/v2/me/company/interviews?"+query.Encode(), "", who.token, nil)
	if r.status != 200 {
		t.Fatalf("calendar %d %s", r.status, r.body)
	}
	if err := json.Unmarshal(r.body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *portalWorld) rows(t *testing.T) string {
	t.Helper()
	var out string
	if err := w.h.pool.QueryRow(t.Context(), `SELECT jsonb_build_object('interviews',(SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM interviews i WHERE i.company_id=$1),
 'guests',(SELECT jsonb_agg(to_jsonb(g) ORDER BY g.id) FROM interview_guests g JOIN interviews i ON i.id=g.interview_id WHERE i.company_id=$1),
 'emails',(SELECT jsonb_agg(jsonb_build_object('kind',e.kind,'status',e.status,'guest_id',e.guest_id,'sequence',e.sequence) ORDER BY e.id) FROM interview_emails e JOIN interviews i ON i.id=e.interview_id WHERE i.company_id=$1),
 'audit',(SELECT count(*) FROM audit_events WHERE company_id=$1 AND entity_type='interview'))::text`, w.company.companyID).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestInterviews_ScheduleSaysEverythingAndTwiceIsOnce(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	member := w.member(t, "recruiter")
	body := plan(pid, tomorrow).with(meeting{"starts_at": "2099-01-07T18:15:42-06:00", "duration_minutes": 200, "place": "  https://meet.example/ana ", "message": "Trae una identificación.\nPregunta por Laura.",
		"guests": meeting{"contact_ids": []string{w.contact}, "user_ids": []string{member.userID.String()}, "others": []meeting{{"name": " Óscar Leal ", "email": "Oscar@Cliente.example"}}}})
	// Far ahead is a mistyped year; the same day of next month is not.
	w.refused(t, "too far", w.meet(t, w.actor, "POST", "", body), 400, "validation_error", `"starts_at"`, `"too_far"`)
	at := time.Now().Add(30 * tomorrow).UTC().Truncate(time.Hour).Add(15*time.Minute + 42*time.Second)
	body["starts_at"] = at.In(time.FixedZone("", -6*3600)).Format(time.RFC3339)
	out := w.met(t, w.meet(t, w.actor, "POST", "", body), 201)
	if !out.StartsAt.Equal(at.Truncate(time.Minute)) || out.Minutes != 200 || *out.Place != "https://meet.example/ana" || !strings.Contains(*out.Message, "\n") || out.Status != "scheduled" || out.Sequence != 1 || out.Version != 1 || !out.Mine {
		t.Errorf("%+v", out)
	}
	if out.Vacancy.ID != w.vacancy || out.Vacancy.Title == "" || out.Client.ID != w.client || out.Candidate.Participation != pid || out.Candidate.Name == "" || !out.Candidate.Active || out.ScheduledBy == "" {
		t.Errorf("%+v", out)
	}
	if got := out.guests(); got != "candidate "+out.Candidate.Name+" pending, contact Laura Méndez pending, member Draft Flow pending, other Óscar Leal pending" || *out.Guests[3].Email != "oscar@cliente.example" {
		t.Error(got)
	}
	if out.Can.Outcome || !out.Can.Change || !out.Can.Cancel {
		t.Errorf("%+v", out.Can)
	}
	before := w.rows(t)
	if again := w.met(t, w.meet(t, w.actor, "POST", "", body), 201); again.ID != out.ID || w.rows(t) != before {
		t.Error("a retry wrote something")
	}
	w.refused(t, "same id, other content", w.meet(t, w.actor, "POST", "", body.with(meeting{"duration_minutes": 60})), 409, "interview_exists")
	other := newPortalWorld(t)
	w.refused(t, "same id, other company", other.meet(t, other.actor, "POST", "", plan(other.seed(t, 0), tomorrow).with(meeting{"id": body["id"]})), 409, "interview_exists")
	if n := draftFlowAuditCount(t, w.h.pool, uuid.MustParse(out.ID), audit.EventInterviewScheduled); n != 1 {
		t.Errorf("%d audit events", n)
	}
	r := w.meet(t, w.actor, "GET", "?participation_id="+pid, nil)
	if r.status != 200 || len(draftFlowObject(t, r.body)["items"].([]any)) != 1 {
		t.Errorf("%d %s", r.status, r.body)
	}
	// The whole vacancy: only what still asks for something.
	count := func(want int) {
		t.Helper()
		r := w.meet(t, w.actor, "GET", "", nil)
		if r.status != 200 || len(draftFlowObject(t, r.body)["items"].([]any)) != want {
			t.Errorf("%d, want %d: %s", r.status, want, r.body)
		}
	}
	count(1)
	w.exec(t, `UPDATE interviews SET outcome='took_place',outcome_at=now(),outcome_by=$2 WHERE id=$1`, out.ID, w.actor.userID)
	count(0)
	w.refused(t, "not a candidate", w.meet(t, w.actor, "GET", "?participation_id=x", nil), 400, "invalid_request")
}

func TestInterviews_WhatIsRefusedWritesNothing(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	stranger := newPortalWorld(t)
	guests := func(value meeting) meeting { return meeting{"guests": value} }
	many := make([]meeting, 10)
	for i := range many {
		many[i] = meeting{"name": "Alguien", "email": fmt.Sprintf("a%d@cliente.example", i)}
	}
	before := w.rows(t)
	for name, tc := range map[string]struct {
		change meeting
		fields []string
	}{
		"past":                       {meeting{"starts_at": time.Now().Add(-time.Minute).UTC().Format(time.RFC3339)}, []string{`"starts_at"`, `"past"`}},
		"four minutes":               {meeting{"duration_minutes": 4}, []string{`"duration_minutes"`, `"out_of_range"`}},
		"more than twelve hours":     {meeting{"duration_minutes": 721}, []string{`"duration_minutes"`, `"out_of_range"`}},
		"no mode":                    {meeting{"mode": "fax"}, []string{`"mode"`, `"invalid"`}},
		"two lines of place":         {meeting{"place": "Calle 1\r\nBcc: x"}, []string{`"place"`, `"invalid"`}},
		"eleven with the candidate":  {guests(meeting{"others": many}), []string{`"guests"`, `"too_many"`}},
		"an email that is not one":   {guests(meeting{"others": []meeting{{"name": "Óscar", "email": "Oscar <o@x.example>"}}}), []string{`"guests.others"`, `"invalid_email"`}},
		"nobody's name":              {guests(meeting{"others": []meeting{{"name": " ", "email": "o@x.example"}}}), []string{`"guests.others"`, `"required"`}},
		"a contact of another":       {guests(meeting{"contact_ids": []string{stranger.contact}}), []string{`"guests.contact_ids"`, `"invalid"`}},
		"somebody of another agency": {guests(meeting{"user_ids": []string{stranger.actor.userID.String()}}), []string{`"guests.user_ids"`, `"invalid"`}},
	} {
		w.refused(t, name, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow).with(tc.change)), 400, "validation_error", tc.fields...)
	}
	w.refused(t, "an unknown key", w.meet(t, w.actor, "POST", "", plan(pid, tomorrow).with(meeting{"color": "blue"})), 400, "invalid_request")
	w.refused(t, "a candidate of another vacancy", w.meet(t, w.actor, "POST", "", plan(stranger.seed(t, 0), tomorrow)), 404, "not_found")
	if w.rows(t) != before {
		t.Error("something refused was written")
	}
}

func TestInterviews_PeopleNobodyKnowsHaveADailyLimit(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	with := func(from, n int) meeting {
		others := make([]meeting, n)
		for i := range others {
			others[i] = meeting{"name": "Alguien", "email": fmt.Sprintf("a%d@cliente.example", from+i)}
		}
		return plan(pid, tomorrow).with(meeting{"guests": meeting{"others": others}})
	}
	for i := range 5 {
		w.met(t, w.meet(t, w.actor, "POST", "", with(i*9, 9)), 201)
	}
	before := w.rows(t)
	w.refused(t, "the 51st", w.meet(t, w.actor, "POST", "", with(100, 6)), 400, "validation_error", `"guests.others"`, `"daily_limit"`)
	if w.rows(t) != before {
		t.Error("something refused was written")
	}
	w.met(t, w.meet(t, w.actor, "POST", "", with(100, 5)), 201)
	w.exec(t, `UPDATE interview_guests SET created_at=created_at-interval '25 hours' WHERE interview_id IN (SELECT id FROM interviews WHERE company_id=$1)`, w.company.companyID)
	w.met(t, w.meet(t, w.actor, "POST", "", with(200, 9)), 201)
}

func TestInterviews_WhoMay(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	inside, outside, stakeholder := w.member(t, "recruiter", "collaborator"), w.member(t, "recruiter"), w.member(t, "stakeholder")
	stranger := newPortalWorld(t)
	w.met(t, w.meet(t, inside, "POST", "", plan(pid, tomorrow)), 201)
	before := w.rows(t)
	for _, tc := range []struct{ method, path, body string }{
		{"POST", "", ""}, {"GET", "?participation_id=" + pid, ""}, {"PATCH", "/" + out.ID, "x"}, {"DELETE", "/" + out.ID, ""}, {"POST", "/" + out.ID + "/cancel", "v"}, {"PUT", "/" + out.ID + "/outcome", "o"}, {"POST", "/" + out.ID + "/nudge", "n"},
	} {
		var body any
		switch {
		case tc.method == "POST" && tc.path == "":
			body = plan(pid, tomorrow)
		case tc.body == "x":
			change := plan(pid, 2*tomorrow).with(meeting{"version": 1})
			delete(change, "id")
			delete(change, "participation_id")
			body = change
		case tc.body == "v":
			body = meeting{"version": 1}
		case tc.body == "o":
			body = meeting{"version": 1, "outcome": "took_place"}
		case tc.body == "n":
			body = meeting{"guest_id": uuid.NewString()}
		}
		name := tc.method + " " + tc.path
		w.refused(t, "a stakeholder: "+name, w.meet(t, stakeholder, tc.method, tc.path, body), 403, "forbidden")
		w.refused(t, "a recruiter of another vacancy: "+name, w.meet(t, outside, tc.method, tc.path, body), 404, "not_found")
		if r := w.meet(t, stranger.actor, tc.method, tc.path, body); r.status != 404 {
			t.Errorf("another agency: %s: %d %s", name, r.status, r.body)
		}
	}
	w.leaves(t, inside)
	w.refused(t, "who left", w.meet(t, inside, "POST", "", plan(pid, tomorrow)), 404, "team_access_ended")
	if r := w.h.do(t, "GET", "/v2/me/company/interviews?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z", "", stakeholder.token, nil); r.status != 403 {
		t.Errorf("a stakeholder reads the calendar: %d", r.status)
	}
	if w.rows(t) != before {
		t.Error("something refused was written")
	}
}

// discards takes somebody out of the process, as the recruiter does it.
func (w *portalWorld) discards(t *testing.T, participation string) {
	t.Helper()
	item := w.recruiter(t, "GET", "/participations/"+participation, "", nil)
	if r := w.recruiter(t, "POST", "/participations/"+participation+"/discard", `{"reason":{"group":"recruiter","key":"profile_mismatch"}}`, map[string]string{"If-Match": draftFlowObject(t, item.body)["etag"].(string)}); r.status != 200 {
		t.Fatalf("discard %d %s", r.status, r.body)
	}
}

func TestInterviews_NeedsAnActiveCandidateAndProcess(t *testing.T) {
	w := newPortalWorld(t)
	pid, gone := w.seed(t, 0), w.seed(t, 0)
	w.exec(t, `UPDATE vacancy_processes SET status='paused',paused_at=now() WHERE id=$1`, w.vacancy)
	paused := w.met(t, w.meet(t, w.actor, "POST", "", plan(gone, tomorrow)), 201)
	w.discards(t, gone)
	w.refused(t, "discarded", w.meet(t, w.actor, "POST", "", plan(gone, tomorrow)), 409, "candidate_discarded")
	// The one they had stays until somebody cancels it: it can no longer be changed.
	if now := w.calendar(t, w.actor).Items; len(now) != 1 || now[0].Candidate.Active || now[0].Can.Change || !now[0].Can.Cancel {
		t.Errorf("%+v", now)
	}
	if out := w.met(t, w.meet(t, w.actor, "POST", "/"+paused.ID+"/cancel", meeting{"version": 1, "message": "Ya no seguimos."}), 200); out.Status != "cancelled" || out.Can.Cancel || out.Sequence != 2 {
		t.Errorf("%+v", out)
	}
	if left := w.calendar(t, w.actor).Items; len(left) != 0 {
		t.Errorf("a cancelled interview is in the calendar: %+v", left)
	}
	w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished' WHERE id=$1`, w.vacancy)
	w.refused(t, "finished", w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 409, "process_finished")

	// One that was left standing can still be cancelled, or answered for, and nothing else.
	w.exec(t, `UPDATE vacancy_processes SET status='published',process_status='active',closed_at=NULL,process_finished_at=NULL WHERE id=$1`, w.vacancy)
	standing, over := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, inFiveDays)), 201), w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '2 hours' WHERE id=$1`, over.ID)
	w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished',process_finished_at=now() WHERE id=$1`, w.vacancy)
	for _, item := range w.calendar(t, w.actor).Items {
		if item.Candidate.Active || item.Can.Change || item.Can.Cancel != (item.ID == standing.ID) || item.Can.Outcome != (item.ID == over.ID) {
			t.Errorf("%+v", item)
		}
	}
	w.refused(t, "changing it", w.change(t, standing, meeting{"message": "Otra cosa"}), 409, "process_finished")
	stranger := w.member(t, "recruiter")
	w.refused(t, "somebody outside the vacancy", w.meet(t, stranger, "POST", "/"+standing.ID+"/cancel", meeting{"version": 1, "message": nil}), 404, "not_found")
	if out := w.met(t, w.meet(t, w.actor, "POST", "/"+standing.ID+"/cancel", meeting{"version": 1, "message": nil}), 200); out.Status != "cancelled" {
		t.Errorf("%+v", out)
	}
	w.met(t, w.meet(t, w.actor, "PUT", "/"+over.ID+"/outcome", meeting{"version": 1, "outcome": "took_place"}), 200)
}

func TestInterviews_SomebodyWithoutEmailIsNamed(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seedManualWithEmail(t, w.company, 0, "manual@correo.example")
	w.cleanup(t, pid)
	w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	w.exec(t, `UPDATE company_candidates SET email=NULL,email_normalized=NULL,phone='+528112345678' WHERE company_id=$1`, w.company.companyID)
	before := w.rows(t)
	w.refused(t, "no email", w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 409, "guest_without_email", `"Manual Match"`)
	if w.rows(t) != before {
		t.Error("something refused was written")
	}
	w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow).with(meeting{"tell_without_email": true})), 201)
}

func (w *portalWorld) change(t *testing.T, from meetingAnswer, changes meeting) draftFlowResponse {
	t.Helper()
	body := meeting{"version": from.Version, "starts_at": from.StartsAt.Format(time.RFC3339), "duration_minutes": from.Minutes, "mode": from.Mode, "place": from.Place, "message": from.Message,
		"guests": meeting{"contact_ids": []string{w.contact}}}
	return w.meet(t, w.actor, "PATCH", "/"+from.ID, body.with(changes))
}

func TestInterviews_AChangeAsksAgainOnlyWhenItMatters(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow).with(meeting{"guests": meeting{"contact_ids": []string{w.contact}}})), 201)
	w.exec(t, `UPDATE interview_guests SET response='confirmed',responded_at=now() WHERE interview_id=$1`, out.ID)
	confirmed := "candidate " + out.Candidate.Name + " confirmed, contact Laura Méndez confirmed"
	want := func(name string, got meetingAnswer, sequence int, guests string) {
		t.Helper()
		if got.Sequence != sequence || got.guests() != guests {
			t.Errorf("%s: sequence %d, %s", name, got.Sequence, got.guests())
		}
	}
	out = w.met(t, w.change(t, out, meeting{"message": "Trae tu CV."}), 200)
	want("a message is no news", out, 1, confirmed)
	out = w.met(t, w.change(t, out, meeting{"place": "https://meet.example/ana"}), 200)
	want("the link is news, and nobody has to confirm it", out, 2, confirmed)
	out = w.met(t, w.change(t, out, meeting{"guests": meeting{"contact_ids": []string{w.contact}, "others": []meeting{{"name": "Óscar", "email": "o@x.example"}}}}), 200)
	want("somebody else comes", out, 2, confirmed+", other Óscar pending")
	out = w.met(t, w.change(t, out, meeting{"mode": "in_person", "place": "Calle 1"}), 200)
	want("another way, without Óscar", out, 3, strings.ReplaceAll(confirmed, "confirmed", "pending"))
	w.exec(t, `UPDATE interview_guests SET response='declined',responded_at=now(),note='No puedo',can_days=ARRAY['2026-01-08'::date],can_part='any' WHERE interview_id=$1 AND removed_at IS NULL`, out.ID)
	out = w.met(t, w.change(t, out, meeting{"starts_at": time.Now().Add(3 * tomorrow).UTC().Format(time.RFC3339)}), 200)
	want("another day", out, 4, strings.ReplaceAll(confirmed, "confirmed", "pending"))
	stale := out
	out = w.met(t, w.change(t, out, meeting{"guests": meeting{}}), 200)
	want("only the candidate", out, 4, "candidate "+out.Candidate.Name+" pending")
	w.refused(t, "seen before", w.change(t, stale, meeting{"duration_minutes": 30}), 409, "interview_changed", fmt.Sprintf(`"version":%d`, out.Version))
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '5 minutes' WHERE id=$1`, out.ID)
	w.refused(t, "it started", w.change(t, out, meeting{"starts_at": time.Now().Add(tomorrow).UTC().Format(time.RFC3339)}), 409, "interview_closed")
	if n := draftFlowAuditCount(t, w.h.pool, uuid.MustParse(out.ID), audit.EventInterviewChanged); n != 6 {
		t.Errorf("%d audit events", n)
	}
}

func TestInterviews_HowItWentMovesNobody(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	stage := w.stage(t, pid)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	w.refused(t, "not yet", w.meet(t, w.actor, "PUT", "/"+out.ID+"/outcome", meeting{"version": 1, "outcome": "took_place"}), 409, "interview_not_started")
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '2 hours' WHERE id=$1`, out.ID)
	w.refused(t, "it is over", w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": 1}), 409, "interview_closed")
	w.refused(t, "another answer", w.meet(t, w.actor, "PUT", "/"+out.ID+"/outcome", meeting{"version": 1, "outcome": "great"}), 400, "validation_error")
	for i, outcome := range []any{"took_place", nil, "no_show"} {
		got := w.met(t, w.meet(t, w.actor, "PUT", "/"+out.ID+"/outcome", meeting{"version": i + 1, "outcome": outcome}), 200)
		if (outcome == nil) != (got.Outcome == nil) || outcome != nil && *got.Outcome != outcome || !got.Can.Outcome || got.Can.Change || got.Can.Cancel {
			t.Errorf("%v: %+v", outcome, got)
		}
	}
	if w.stage(t, pid) != stage {
		t.Error("the answer moved the candidate")
	}
	waiting := w.calendar(t, w.actor).ToSchedule
	if len(waiting) != 1 || waiting[0].Reason != "no_show" || waiting[0].Candidate.Participation != pid {
		t.Errorf("%+v", waiting)
	}
	w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	if waiting := w.calendar(t, w.actor).ToSchedule; len(waiting) != 0 {
		t.Errorf("they already have another: %+v", waiting)
	}
}

func TestInterviews_TakenBackLeavesNothing(t *testing.T) {
	w := newPortalWorld(t)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), tomorrow)), 201)
	if r := w.meet(t, w.actor, "DELETE", "/"+out.ID, nil); r.status != http.StatusNoContent {
		t.Fatalf("%d %s", r.status, r.body)
	}
	w.refused(t, "twice", w.meet(t, w.actor, "DELETE", "/"+out.ID, nil), 404, "not_found")
	rows := w.rows(t)
	if !strings.Contains(rows, `"interviews": null`) {
		t.Error(rows)
	}
	if !strings.Contains(rows, `"emails": null`) {
		t.Errorf("emails left behind: %s", rows)
	}
}

// Whoever scheduled it, else the responsible, else the owners; and whoever is invited (E14).
func TestInterviews_WhoseCalendar(t *testing.T) {
	w := newPortalWorld(t)
	owner, sender := w.member(t, "owner"), w.member(t, "recruiter", "collaborator")
	other, guest, outside := w.member(t, "recruiter", "collaborator"), w.member(t, "recruiter"), w.member(t, "recruiter")
	out := w.met(t, w.meet(t, sender, "POST", "", plan(w.seed(t, 0), tomorrow).with(meeting{"guests": meeting{"user_ids": []string{guest.userID.String()}}})), 201)
	check := func(when string, sees map[string]draftFlowActor, blind ...draftFlowActor) {
		t.Helper()
		for name, who := range sees {
			page := w.calendar(t, who)
			items := page.Items
			if page.Me != who.userID.String() || len(items) == 1 && items[0].Guests[1].Me != (name == "guest") {
				t.Errorf("%s, the %s is not told who they are: %s %+v", when, name, page.Me, items)
			}
			if len(items) != 1 || items[0].ID != out.ID || items[0].Mine != (name != "guest") || items[0].Can.Change != (name != "guest") {
				t.Errorf("%s, the %s: %+v", when, name, items)
			}
		}
		for i, who := range blind {
			if items := w.calendar(t, who).Items; len(items) != 0 {
				t.Errorf("%s, somebody else (%d) sees %d", when, i, len(items))
			}
		}
	}
	check("scheduled", map[string]draftFlowActor{"sender": sender, "guest": guest}, other, outside, owner)
	w.leaves(t, w.actor)
	w.leaves(t, sender)
	check("the sender left and nobody is responsible", map[string]draftFlowActor{"owner": owner, "guest": guest}, sender, other, outside)
	responsible := w.member(t, "recruiter", "responsible")
	check("the sender left", map[string]draftFlowActor{"responsible": responsible, "guest": guest}, sender, other, outside, owner)
}

// Who can be invited: the active candidates of what each one may open, whatever accents are typed.
func TestInterviews_Candidates(t *testing.T) {
	w := newPortalWorld(t)
	renata, out := w.seed(t, 0), w.seed(t, 0)
	w.exec(t, `UPDATE users SET full_name='Renáta Solís Núñez' WHERE id=(SELECT candidate_id FROM process_participations WHERE id=$1)`, renata)
	w.exec(t, `UPDATE users SET full_name='Renata Descartada' WHERE id=(SELECT candidate_id FROM process_participations WHERE id=$1)`, out)
	w.discards(t, out)
	find := func(who draftFlowActor, search string) string {
		t.Helper()
		r := w.h.do(t, "GET", "/v2/me/company/interviews/candidates?"+url.Values{"q": {search}}.Encode(), "", who.token, nil)
		var page struct {
			Items []struct {
				Vacancy   struct{ ID, Title string }
				Client    *struct{ Name string }
				Candidate struct {
					ID   string `json:"participation_id"`
					Name string `json:"full_name"`
				}
			}
		}
		if err := json.Unmarshal(r.body, &page); err != nil || r.status != 200 {
			t.Fatalf("%d %s", r.status, r.body)
		}
		names := []string{}
		for _, item := range page.Items {
			if item.Vacancy.ID != w.vacancy || item.Client == nil || item.Candidate.Name == "Renáta Solís Núñez" && item.Candidate.ID != renata {
				t.Errorf("%+v", item)
			}
			names = append(names, item.Candidate.Name)
		}
		return strings.Join(names, ", ")
	}
	for search, want := range map[string]string{"renata": "Renáta Solís Núñez", "NUNEZ  solis": "Renáta Solís Núñez", "backend renata": "Renáta Solís Núñez", "renata%": "", "_enata": "", "nadie": ""} {
		is(t, search, find(w.actor, search), want)
	}
	if all := find(w.actor, " "); strings.Count(all, ", ") < 2 || strings.Contains(all, "Descartada") {
		t.Errorf("everybody: %s", all)
	}
	is(t, "somebody outside the vacancy", find(w.member(t, "recruiter"), "renata"), "")
	if r := w.h.do(t, "GET", "/v2/me/company/interviews/candidates?q="+strings.Repeat("a", 101), "", w.actor.token, nil); r.status != 400 {
		t.Errorf("%d", r.status)
	}
}

func TestInterviews_AnApprovalWaitsForATime(t *testing.T) {
	w, laura, _, _, ids := twoReviewers(t)
	w.sentLongAgo(t)
	laura.ok(t, "PUT", "/submissions/"+ids[0]+"/answer", approve)
	if waiting := w.calendar(t, w.actor).ToSchedule; len(waiting) != 0 {
		t.Errorf("they may still change it: %+v", waiting)
	}
	w.expire(t)
	w.tick(t)
	w.exec(t, `UPDATE client_batches SET availability_days=ARRAY[(now() AT TIME ZONE 'America/Mexico_City')::date-1,(now() AT TIME ZONE 'America/Mexico_City')::date+2],client_note='Por la mañana' WHERE id=$1`, w.batch)
	pid := w.participation(t, ids[0])
	waiting := w.calendar(t, w.actor).ToSchedule
	if len(waiting) != 1 || waiting[0].Reason != "approved" || waiting[0].Candidate.Participation != pid || waiting[0].Candidate.Name == "" || waiting[0].Client == nil || len(waiting[0].Days) != 1 || *waiting[0].Note != "Por la mañana" {
		t.Fatalf("%+v", waiting)
	}
	if other := w.calendar(t, w.member(t, "recruiter", "collaborator")).ToSchedule; len(other) != 0 {
		t.Errorf("somebody else: %+v", other)
	}
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, tomorrow)), 201)
	if waiting := w.calendar(t, w.actor).ToSchedule; len(waiting) != 0 {
		t.Errorf("scheduled: %+v", waiting)
	}
	w.met(t, w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": 1}), 200)
	if waiting := w.calendar(t, w.actor).ToSchedule; len(waiting) != 1 {
		t.Errorf("cancelled, they wait again: %+v", waiting)
	}
	// An agency that schedules by phone moves them on, and is not told for ever.
	w.moveTo(t, pid, w.stages[3].ID)
	if waiting := w.calendar(t, w.actor).ToSchedule; len(waiting) != 0 {
		t.Errorf("moved on: %+v", waiting)
	}
}
