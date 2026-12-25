package application

import "testing"

func TestAdvance(t *testing.T) {
	stages := []Stage{{ID: "new"}, {ID: "client"}, {ID: "interview"}, {ID: "placement", Placement: true}}
	for name, c := range map[string]struct {
		awaiting       string
		candidate      *Candidate
		target, reason string
	}{
		"one step":                 {"client", &Candidate{StageID: "client"}, "interview", ""},
		"never hires":              {"interview", &Candidate{StageID: "interview"}, "", OutcomeNextIsPlacing},
		"somebody moved them":      {"client", &Candidate{StageID: "new"}, "", OutcomeAlreadyMoved},
		"discarded":                {"client", &Candidate{StageID: "client", Discarded: true}, "", OutcomeDiscarded},
		"the stage was removed":    {"gone", &Candidate{StageID: "gone"}, "", OutcomeAlreadyMoved},
		"no longer in the vacancy": {"client", nil, "", OutcomeAlreadyMoved},
	} {
		if target, reason := Advance(stages, c.awaiting, c.candidate); target != c.target || reason != c.reason {
			t.Errorf("%s: %q %q", name, target, reason)
		}
	}
}
