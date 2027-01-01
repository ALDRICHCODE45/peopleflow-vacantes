package application

import (
	"testing"

	"github.com/google/uuid"
)

func (b *journeyBuilder) fact(kind, column string, at, until int, result string, more ...string) *journeyBuilder {
	f := ProcessFact{Kind: kind, At: day(at), Result: result}
	if column != "" {
		f.StageID = b.v.column(column)
	}
	if until != 0 {
		then := day(until)
		f.Until = &then
	}
	for _, m := range more {
		if m == "alone" {
			f.Alone = true
		} else {
			f.Name = m
		}
	}
	b.j.Facts = append(b.j.Facts, f)
	return b
}

func TestProcessPieces_Interviews(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	v.Pieces = map[uuid.UUID]ColumnPieces{v.column("Quick Meeting"): {Interview: "recruiter"}, v.column("Nuevos"): {}}
	v.person("Done", "Quick Meeting", 2).fact(FactInterview, "", 5, 7, "took_place").move("Terna al cliente", 8).done()
	v.person("Did not come, and another one", "Quick Meeting", 2).fact(FactInterview, "", 3, 4, "no_show").fact(FactInterview, "", 5, 25, "").done()
	v.person("Nobody said", "Quick Meeting", 2).fact(FactInterview, "", 3, 4, "").fact(FactInterview, "", 4, 5, "cancelled").fact(FactInterview, "", 4, 5, "to_reschedule").done()
	v.person("In the next column", "Quick Meeting", 2).move("Terna al cliente", 6).fact(FactInterview, "", 9, 12, "took_place").done()
	r := report(t, nil, 20, v)
	got := columnOf(t, r, "Quick Meeting").Pieces.Interviews
	three := 1.0
	equal(t, &InterviewPiece{Configured: true, With: "recruiter", Scheduled: 6, TookPlace: 1, NoShow: 1, ToReschedule: 1, Upcoming: 1, Unrecorded: 1, Cancelled: 1, MedianToSchedule: &three}, got)
	next := columnOf(t, r, "Terna al cliente").Pieces.Interviews
	equal(t, 1, next.TookPlace, "the interview is of the column where they were when it was scheduled")
	holds(t, !next.Configured)
	holds(t, columnOf(t, r, "Nuevos").Pieces.Interviews == nil, "nothing to say where there was none")
}

func TestProcessPieces_TheClientAndTheirNo(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	id, name := uuid.New(), "Grupo Bimbo"
	v.Requester = &Requester{Kind: "client", ID: &id, Name: &name}
	v.Pieces = map[uuid.UUID]ColumnPieces{v.column("Terna al cliente"): {Client: true}}
	c := "Terna al cliente"
	v.person("Yes", c, 2).fact(FactClient, c, 2, 5, "approved", "alone").move("Placement", 5).done()
	v.person("No, and back", c, 2).fact(FactClient, c, 2, 3, "rejected").move("Quick Meeting", 3).done()
	v.person("No, and out", c, 2).fact(FactClient, c, 2, 4, "rejected").leave("other_candidate_selected", 5).done()
	v.person("No, and still there", c, 2).fact(FactClient, c, 2, 12, "rejected").done()
	v.person("Waiting", c, 2).fact(FactClient, c, 2, 0, "sent").done()
	v.person("Taken back", c, 2).fact(FactClient, c, 2, 0, "withdrawn").done()
	got := columnOf(t, report(t, nil, 20, v), c).Pieces.Client
	median := 2.5
	equal(t, &ClientPiece{Configured: true, Asked: 6, Approved: 1, Rejected: 3, Waiting: 1, Withdrawn: 1, MovedAlone: 1, MedianToAnswer: &median,
		AfterNo: AfterNo{MovedBack: 1, Left: 1, Here: 1}, ByClient: []ClientAnswers{{Name: &name, Answered: 4, Median: &median}}}, got)
}

// Somebody sent twice arrived once, and the client answered twice.
func TestProcessPieces_EveryAnswerCounts(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	c := "Terna al cliente"
	v.person("Twice", c, 2).fact(FactClient, c, 2, 3, "rejected").move("Quick Meeting", 3).move(c, 8).fact(FactClient, c, 8, 9, "approved").fact(FactMark, "", 2, 0, "met").fact(FactMark, "", 8, 0, "not_met").done()
	got := columnOf(t, report(t, nil, 20, v), c)
	equal(t, 1, got.Arrived)
	equal(t, [3]int{2, 1, 1}, [3]int{got.Pieces.Client.Asked, got.Pieces.Client.Approved, got.Pieces.Client.Rejected})
	equal(t, 1, got.Pieces.Client.AfterNo.MovedBack, "after the first no they went back")
	equal(t, 1, got.Pieces.Requirements.People)
}

func TestProcessPieces_TeamAutomationsTestsRequirementsAndNotices(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	c := "Quick Meeting"
	v.Pieces = map[uuid.UUID]ColumnPieces{v.column(c): {Team: true, Advance: "interview_done", Test: true, Requirements: true, Notice: true}}
	v.person("A", c, 2).fact(FactTeam, c, 2, 4, "approved", "alone").fact(FactRun, c, 3, 3, "accepted", "interview_done").fact(FactTest, c, 2, 5, "finished").fact(FactMark, "", 3, 0, "met").fact(FactMark, "", 3, 0, "not_met").fact(FactNotice, c, 2, 3, "done").move("Placement", 6).done()
	v.person("B", c, 2).fact(FactTeam, c, 2, 8, "rejected").fact(FactRun, c, 3, 3, "dismissed", "interview_done").fact(FactTest, c, 2, 0, "").fact(FactNotice, c, 2, 9, "").leave("other", 9).done()
	v.person("C", c, 2).fact(FactTeam, c, 2, 0, "waiting").fact(FactRun, c, 3, 3, "proposed", "interview_done").fact(FactTest, c, 2, 0, "revoked").fact(FactNotice, c, 2, 0, "").done()
	v.person("D", c, 2).fact(FactTeam, c, 2, 0, "closed").fact(FactRun, c, 3, 3, "undone", "checklist_done").fact(FactRun, c, 3, 3, "moved", "checklist_done").done()
	got := columnOf(t, report(t, nil, 20, v), c).Pieces
	four, three := 4.0, 3.0
	equal(t, &TeamPiece{Configured: true, Asked: 4, Approved: 1, Rejected: 1, Waiting: 1, Closed: 1, MovedAlone: 1, MedianToAnswer: &four, AfterNo: AfterNo{Left: 1}}, got.Team)
	equal(t, []AutomationPiece{{When: "checklist_done", Moved: 2, Undone: 1}, {When: "interview_done", Configured: true, Proposed: 3, Accepted: 1, Dismissed: 1, Waiting: 1}}, got.Automations)
	equal(t, &TestPiece{Configured: true, Sent: 3, Finished: 1, Waiting: 1, Cancelled: 1, MedianToFinish: &three}, got.Tests)
	equal(t, &RequirementsPiece{Configured: true, People: 1, Met: 1, NotMet: 1}, got.Requirements)
	equal(t, &NoticePiece{Configured: true, Told: 3, Done: 1, Waiting: 1}, got.Notices)
}

func TestProcessPieces_ConfiguredAndNeverUsed(t *testing.T) {
	v := processVacancy(nil, "", 1, agencyColumns()...)
	v.Pieces = map[uuid.UUID]ColumnPieces{v.column("Quick Meeting"): {Interview: "client", Client: true, Advance: "test_finished"}}
	got := columnOf(t, report(t, nil, 20, v), "Quick Meeting").Pieces
	equal(t, &InterviewPiece{Configured: true, With: "client"}, got.Interviews)
	holds(t, got.Client.Configured && got.Client.Asked == 0)
	equal(t, []AutomationPiece{{When: "test_finished", Configured: true}}, got.Automations)
	holds(t, got.Team == nil && got.Tests == nil && got.Requirements == nil && got.Notices == nil)
}
