//go:build integration

package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

// The interviews in the recruiter's inbox, and the one about to start (interviews-v1 §6).

func (w *portalWorld) next(t *testing.T, who draftFlowActor) string {
	t.Helper()
	r := w.h.do(t, "GET", "/v2/me/company/inbox/count", "", who.token, nil)
	var out struct {
		Next *struct {
			ID        string
			Candidate string `json:"candidate_name"`
			Mode      string
		} `json:"next_interview"`
	}
	if err := json.Unmarshal(r.body, &out); err != nil || r.status != 200 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	if out.Next == nil {
		return ""
	}
	return out.Next.ID + " " + out.Next.Candidate + " " + out.Next.Mode
}

func TestInboxInterviews_FromTheInvitationToWhatFollows(t *testing.T) {
	w := newPortalWorld(t)
	w.sentLongAgo(t)
	pid := w.seed(t, 0)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(pid, 5*tomorrow).with(meeting{"place": "https://meet.example/a", "guests": meeting{"contact_ids": []string{w.contact}}})), 201)
	base := w.kinds(t, w.actor)
	want := func(when, kind string) {
		t.Helper()
		got := []string{}
		for _, item := range w.inbox(t, w.actor, "view=todo").Items {
			if strings.HasPrefix(item.Kind, "interview") {
				got = append(got, item.Kind)
				if item.ID != item.Kind+":"+out.ID || item.Candidates[0].Participation != pid || item.Total != 1 {
					t.Errorf("%s: %+v", when, item)
				}
			}
		}
		is(t, when, strings.Join(got, ", "), kind)
	}
	want("nothing yet", "")
	w.exec(t, `UPDATE interview_guests SET response='declined',responded_at=now(),note='Viajo' WHERE interview_id=$1 AND kind='candidate'`, out.ID)
	want("somebody cannot", "interview_declined")
	if page := w.inbox(t, w.actor, "type=interview&q=laura"); page.Types.Interview != 1 || len(page.Items) != 1 {
		t.Errorf("by type and by who comes: %+v", page)
	}
	moved := w.met(t, w.change(t, out, meeting{"starts_at": time.Now().Add(20 * time.Hour).UTC().Format(time.RFC3339), "place": "https://meet.example/a"}), 200)
	want("moved to tomorrow, everybody is asked again", "interview_unconfirmed")
	w.exec(t, `UPDATE interview_guests SET response='confirmed',responded_at=now() WHERE interview_id=$1`, out.ID)
	want("everybody comes", "")
	w.exec(t, `UPDATE interviews SET place=NULL WHERE id=$1`, out.ID)
	want("without a link", "interview_no_link")
	w.exec(t, `UPDATE interviews SET place='https://meet.example/a',starts_at=now()-interval '2 hours' WHERE id=$1`, out.ID)
	want("it ended", "interview_how")

	w.met(t, w.meet(t, w.actor, "PUT", "/"+out.ID+"/outcome", meeting{"version": moved.Version, "outcome": "took_place"}), 200)
	is(t, "answering closes it and nothing else", w.kinds(t, w.actor), base)
	if done := w.inbox(t, w.actor, "view=done").Items[0]; done.Done.Result != "took_place" || done.Done.By == nil {
		t.Errorf("%+v", done.Done)
	}
	// «Recordármelo antes».
	later := "interview_next:" + out.ID
	if r := w.postpone(t, w.actor, later, time.Now().Add(tomorrow)); r.status != 204 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	want("it waits for its day", "")
	if page := w.inbox(t, w.actor, "view=snoozed"); page.Counts.Snoozed != 1 || page.Items[0].ID != later {
		t.Errorf("%+v", page)
	}
	if r := w.h.do(t, "DELETE", "/v2/me/company/inbox/"+later+"/snooze", "", w.actor.token, nil); r.status != 204 {
		t.Fatalf("%d", r.status)
	}
	want("brought back", "interview_next")
	// Its date passed days ago, and postponing something else forgets what expired: this one stays.
	w.exec(t, `UPDATE inbox_snoozes SET until=now()-interval '2 days' WHERE item_id=$1`, later)
	w.stay(t, w.seed(t, 0), 20)
	if r := w.postpone(t, w.actor, "stalled:"+w.vacancy+":"+w.stages[0].ID, time.Now().Add(tomorrow)); r.status != 204 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	want("still there", "interview_next")
	w.moveTo(t, pid, w.stages[1].ID)
	want("somebody moved them", "")
}

// Whoever leaves the process with an interview to come is not forgotten, and it is told to whoever it belongs to.
func TestInboxInterviews_WhoLeftAndWhose(t *testing.T) {
	w := newPortalWorld(t)
	pid := w.seed(t, 0)
	sender := w.member(t, "recruiter", "collaborator")
	w.met(t, w.meet(t, sender, "POST", "", plan(pid, 5*tomorrow)), 201)
	w.discards(t, pid)
	if got := w.inbox(t, sender, "type=interview").Items; len(got) != 1 || got[0].Kind != "interview_left" {
		t.Errorf("%+v", got)
	}
	if got := w.inbox(t, w.actor, "type=interview").Items; len(got) != 0 {
		t.Errorf("somebody else's: %+v", got)
	}
}

// The one that starts in a quarter of an hour, for whoever it belongs to and for who is invited, also outside the vacancy.
func TestInboxInterviews_AboutToStart(t *testing.T) {
	w := newPortalWorld(t)
	invited, outside := w.member(t, "recruiter"), w.member(t, "recruiter")
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), 5*tomorrow).with(meeting{"guests": meeting{"user_ids": []string{invited.userID.String()}}})), 201)
	is(t, "in five days", w.next(t, w.actor), "")
	w.exec(t, `UPDATE interviews SET starts_at=now()+interval '14 minutes' WHERE id=$1`, out.ID)
	want := out.ID + " " + out.Candidate.Name + " video"
	is(t, "theirs", w.next(t, w.actor), want)
	is(t, "invited", w.next(t, invited), want)
	is(t, "neither", w.next(t, outside), "")
	w.exec(t, `UPDATE interview_guests SET response='declined',responded_at=now() WHERE interview_id=$1 AND kind='member'`, out.ID)
	is(t, "who said no", w.next(t, invited), "")
	w.exec(t, `UPDATE interviews SET starts_at=now()-interval '1 second' WHERE id=$1`, out.ID)
	is(t, "started", w.next(t, w.actor), "")
}

// Ending a process does not forget its interviews: they are the only thing of it that is still told, until somebody cancels them.
func TestInboxInterviews_TheProcessEnded(t *testing.T) {
	w := newPortalWorld(t)
	w.sentLongAgo(t)
	out := w.met(t, w.meet(t, w.actor, "POST", "", plan(w.seed(t, 0), 5*tomorrow)), 201)
	w.exec(t, `UPDATE vacancy_processes SET status='closed',process_status='finished',closed_at=now(),process_finished_at=now() WHERE id=$1`, w.vacancy)
	page := w.inbox(t, w.actor, "")
	if len(page.Items) != 1 || page.Counts.Todo != 1 || page.Counts.Waiting != 0 || page.Items[0].ID != "interview_left:"+out.ID {
		t.Fatalf("%+v", page)
	}
	w.met(t, w.meet(t, w.actor, "POST", "/"+out.ID+"/cancel", meeting{"version": 1, "message": nil}), 200)
	w.wantKinds(t, "cancelled", "")
}
