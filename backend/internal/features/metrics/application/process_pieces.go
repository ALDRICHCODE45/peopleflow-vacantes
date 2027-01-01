package application

import (
	"cmp"
	"slices"
	"time"

	"github.com/google/uuid"
)

// What the company configured in a column, and what came of it (process-report-v1 §4). Every fact belongs to one stay in one
// column. People are counted once; what happened is counted every time: a no of the client is a no although the same person
// was sent again and then it was a yes.

// The kinds of ProcessFact.
const (
	FactInterview = "interview"
	FactClient    = "client"
	FactTeam      = "team"
	FactRun       = "run"
	FactTest      = "test"
	FactMark      = "mark"
	FactNotice    = "notice"
)

// ProcessFact is something that a piece of the process left about somebody: an interview, an answer, a move of its own.
type ProcessFact struct {
	Kind string
	// StageID is the column it is of; Nil when it only says when it happened.
	StageID uuid.UUID
	At      time.Time
	// Until is when it was answered, done or finished; of an interview, its hour.
	Until  *time.Time
	Result string
	// Name is the trigger of a run.
	Name string
	// Alone says that the system moved the person by itself after it.
	Alone bool
}

// ColumnPieces are the pieces that a column of a vacancy has on.
type ColumnPieces struct {
	Interview    string // recruiter | client | both
	Client, Team bool
	Advance      string // what moves somebody: answers_wanted…
	Notice       bool
	Test         bool
	Requirements bool
}

// ProcessPieces are the figures of each piece; null for the ones that the column does not have and never used.
type ProcessPieces struct {
	Interviews   *InterviewPiece    `json:"interviews"`
	Client       *ClientPiece       `json:"client"`
	Team         *TeamPiece         `json:"team"`
	Automations  []AutomationPiece  `json:"automations"`
	Tests        *TestPiece         `json:"tests"`
	Requirements *RequirementsPiece `json:"requirements"`
	Notices      *NoticePiece       `json:"notices"`
}

type InterviewPiece struct {
	Configured bool `json:"configured"`
	// With is who meets them, when every vacancy says the same.
	With             string   `json:"with"`
	Scheduled        int      `json:"scheduled"`
	TookPlace        int      `json:"took_place"`
	NoShow           int      `json:"no_show"`
	ToReschedule     int      `json:"to_reschedule"`
	Upcoming         int      `json:"upcoming"`
	Unrecorded       int      `json:"unrecorded"`
	Cancelled        int      `json:"cancelled"`
	MedianToSchedule *float64 `json:"median_business_days_to_schedule"`
}

type AfterNo struct {
	MovedOn   int `json:"moved_on"`
	MovedBack int `json:"moved_back"`
	Left      int `json:"left"`
	Here      int `json:"here"`
}

type ClientAnswers struct {
	Name     *string  `json:"name"`
	Answered int      `json:"answered"`
	Median   *float64 `json:"median_business_days"`
}

type ClientPiece struct {
	Configured     bool            `json:"configured"`
	Asked          int             `json:"asked"`
	Approved       int             `json:"approved"`
	Rejected       int             `json:"rejected"`
	Waiting        int             `json:"waiting"`
	Withdrawn      int             `json:"withdrawn"`
	MovedAlone     int             `json:"moved_alone"`
	MedianToAnswer *float64        `json:"median_business_days_to_answer"`
	AfterNo        AfterNo         `json:"after_no"`
	ByClient       []ClientAnswers `json:"by_client"`
}

type TeamPiece struct {
	Configured     bool     `json:"configured"`
	Asked          int      `json:"asked"`
	Approved       int      `json:"approved"`
	Rejected       int      `json:"rejected"`
	Waiting        int      `json:"waiting"`
	Closed         int      `json:"closed"`
	MovedAlone     int      `json:"moved_alone"`
	MedianToAnswer *float64 `json:"median_business_days_to_answer"`
	AfterNo        AfterNo  `json:"after_no"`
}

type AutomationPiece struct {
	When       string `json:"when"`
	Configured bool   `json:"configured"`
	Moved      int    `json:"moved"`
	Undone     int    `json:"undone"`
	Proposed   int    `json:"proposed"`
	Accepted   int    `json:"accepted"`
	Dismissed  int    `json:"dismissed"`
	Waiting    int    `json:"waiting"`
}

type TestPiece struct {
	Configured     bool     `json:"configured"`
	Sent           int      `json:"sent"`
	Finished       int      `json:"finished"`
	Waiting        int      `json:"waiting"`
	Cancelled      int      `json:"cancelled"`
	MedianToFinish *float64 `json:"median_business_days_to_finish"`
}

// RequirementsPiece are the requirements that the recruiter marked while the person was in the column.
type RequirementsPiece struct {
	Configured bool `json:"configured"`
	People     int  `json:"people"`
	Met        int  `json:"met"`
	NotMet     int  `json:"not_met"`
}

type NoticePiece struct {
	Configured bool `json:"configured"`
	Told       int  `json:"told"`
	Done       int  `json:"done"`
	Waiting    int  `json:"waiting"`
}

// attach gives each fact to its stay: the one in its column when it happened, or the nearest before it. A fact without a
// column is of the stay there was at that moment.
func attach(stays []*stay, facts []ProcessFact) {
	for _, f := range facts {
		var best *stay
		for _, s := range stays {
			if f.StageID != uuid.Nil && f.StageID != s.stage {
				continue
			}
			if best == nil && f.StageID != uuid.Nil || !s.from.After(f.At) {
				best = s
			}
		}
		if best != nil {
			best.facts = append(best.facts, f)
		}
	}
}

func (a *AfterNo) add(outcome string) {
	switch outcome {
	case stayMovedOn:
		a.MovedOn++
	case stayMovedBack:
		a.MovedBack++
	case stayLeft:
		a.Left++
	default:
		a.Here++
	}
}

// pieces counts what was configured in the column over every stay that began in the period.
func (c *column) pieces(days func(from, to time.Time) int, asOf time.Time) ProcessPieces {
	out := ProcessPieces{Automations: []AutomationPiece{}}
	interviews, client, team, tests, marks, notices := InterviewPiece{}, ClientPiece{ByClient: []ClientAnswers{}}, TeamPiece{}, TestPiece{}, RequirementsPiece{}, NoticePiece{}
	runs := map[string]*AutomationPiece{}
	run := func(when string) *AutomationPiece {
		if runs[when] == nil {
			runs[when] = &AutomationPiece{When: when}
		}
		return runs[when]
	}
	with := map[string]bool{}
	for _, p := range c.configured {
		if p.Interview != "" {
			interviews.Configured, with[p.Interview] = true, true
		}
		client.Configured, team.Configured = client.Configured || p.Client, team.Configured || p.Team
		tests.Configured, marks.Configured, notices.Configured = tests.Configured || p.Test, marks.Configured || p.Requirements, notices.Configured || p.Notice
		if p.Advance != "" {
			run(p.Advance).Configured = true
		}
	}
	if len(with) == 1 {
		for who := range with {
			interviews.With = who
		}
	}
	var toSchedule, clientDays, teamDays, testDays []int
	type byClient struct {
		name *string
		days []int
	}
	clients := map[string]*byClient{}
	people := map[*ProcessJourney]bool{}
	for _, s := range c.every {
		first, marked := true, false
		for _, f := range s.facts {
			took := func() int { return days(f.At, *f.Until) }
			switch f.Kind {
			case FactInterview:
				interviews.Scheduled++
				switch {
				case f.Result == "took_place":
					interviews.TookPlace++
				case f.Result == "no_show":
					interviews.NoShow++
				case f.Result == "to_reschedule":
					interviews.ToReschedule++
				case f.Result == "cancelled":
					interviews.Cancelled++
				case f.Until != nil && f.Until.After(asOf):
					interviews.Upcoming++
				default:
					interviews.Unrecorded++
				}
				if first {
					first, toSchedule = false, append(toSchedule, days(s.from, f.At))
				}
			case FactClient:
				client.Asked++
				switch f.Result {
				case "approved":
					client.Approved++
				case "rejected":
					client.Rejected++
					client.AfterNo.add(s.outcome)
				case "withdrawn":
					client.Withdrawn++
				default:
					client.Waiting++
				}
				if f.Alone && f.Result == "approved" {
					client.MovedAlone++
				}
				if f.Until != nil && (f.Result == "approved" || f.Result == "rejected") {
					clientDays = append(clientDays, took())
					key, name := "", (*string)(nil)
					if r := s.vac.Requester; r != nil && r.ID != nil {
						key, name = r.ID.String(), r.Name
					}
					if clients[key] == nil {
						clients[key] = &byClient{name: name}
					}
					clients[key].days = append(clients[key].days, took())
				}
			case FactTeam:
				team.Asked++
				switch f.Result {
				case "approved":
					team.Approved++
				case "rejected":
					team.Rejected++
					team.AfterNo.add(s.outcome)
				case "closed":
					team.Closed++
				default:
					team.Waiting++
				}
				if f.Alone && f.Result == "approved" {
					team.MovedAlone++
				}
				if f.Until != nil && (f.Result == "approved" || f.Result == "rejected") {
					teamDays = append(teamDays, took())
				}
			case FactRun:
				r := run(f.Name)
				switch f.Result {
				case "moved", "undone":
					r.Moved++
					if f.Result == "undone" {
						r.Undone++
					}
				case "proposed", "accepted", "dismissed":
					r.Proposed++
					switch f.Result {
					case "accepted":
						r.Accepted++
					case "dismissed":
						r.Dismissed++
					default:
						r.Waiting++
					}
				}
			case FactTest:
				tests.Sent++
				switch f.Result {
				case "finished":
					tests.Finished++
					testDays = append(testDays, took())
				case "revoked":
					tests.Cancelled++
				default:
					tests.Waiting++
				}
			case FactMark:
				marked = true
				if f.Result == "met" {
					marks.Met++
				} else {
					marks.NotMet++
				}
			case FactNotice:
				notices.Told++
				if f.Result == "done" {
					notices.Done++
				} else if f.Until == nil {
					notices.Waiting++
				}
			}
		}
		if marked && !people[s.who] {
			people[s.who] = true
			marks.People++
		}
	}
	interviews.MedianToSchedule, client.MedianToAnswer, team.MedianToAnswer, tests.MedianToFinish = Median(toSchedule), Median(clientDays), Median(teamDays), Median(testDays)
	for _, b := range clients {
		client.ByClient = append(client.ByClient, ClientAnswers{b.name, len(b.days), Median(b.days)})
	}
	slices.SortFunc(client.ByClient, func(a, b ClientAnswers) int {
		return cmp.Or(cmp.Compare(b.Answered, a.Answered), cmp.Compare(text(a.Name), text(b.Name)))
	})
	if interviews.Configured || interviews.Scheduled > 0 {
		out.Interviews = &interviews
	}
	if client.Configured || client.Asked > 0 {
		out.Client = &client
	}
	if team.Configured || team.Asked > 0 {
		out.Team = &team
	}
	if tests.Configured || tests.Sent > 0 {
		out.Tests = &tests
	}
	if marks.Configured || marks.People > 0 {
		out.Requirements = &marks
	}
	if notices.Configured || notices.Told > 0 {
		out.Notices = &notices
	}
	for _, r := range runs {
		if r.Configured || r.Moved+r.Proposed > 0 {
			out.Automations = append(out.Automations, *r)
		}
	}
	slices.SortFunc(out.Automations, func(a, b AutomationPiece) int { return cmp.Compare(a.When, b.When) })
	return out
}
