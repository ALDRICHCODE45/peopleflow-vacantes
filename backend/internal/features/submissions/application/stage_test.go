package application

import "testing"

func TestTarget(t *testing.T) {
	stages := []Stage{{ID: "new"}, {ID: "review"}, {ID: "client", AwaitsClient: true}, {ID: "interview"}, {ID: "hired", Placement: true}}
	at := func(id string) *string { return &id }
	for _, tc := range []struct {
		name, from   string
		wanted       *string
		want, reason string
	}{
		{"next by default", "review", nil, "client", ""},
		{"already where they wait for the client", "client", nil, "client", ""},
		{"out of there only if it is asked", "client", at("interview"), "interview", ""},
		{"next is placement", "interview", nil, "", ReasonPlacement},
		{"stay", "review", at("review"), "review", ""},
		{"go back", "client", at("new"), "new", ""},
		{"explicit next", "review", at("client"), "client", ""},
		{"skip", "review", at("interview"), "", ReasonStageSkip},
		{"skip into placement", "review", at("hired"), "", ReasonStageSkip},
		{"into placement", "interview", at("hired"), "", ReasonPlacement},
		{"already hired", "hired", at("interview"), "", ReasonPlacement},
		{"unknown target", "review", at("gone"), "", ReasonInvalidStage},
		{"unknown current", "gone", nil, "", ReasonInvalidStage},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got, reason := Target(stages, tc.from, tc.wanted); got != tc.want || reason != tc.reason {
				t.Fatalf("got %q %q, want %q %q", got, reason, tc.want, tc.reason)
			}
		})
	}
}
