package application

import "testing"

func TestNext(t *testing.T) {
	stages := []Stage{{ID: "new"}, {ID: "screening"}, {ID: "in_process"}, {ID: "placement", Placement: true}}
	for name, tc := range map[string]struct {
		from           string
		person         *Person
		target, reason string
	}{
		"to the one that follows": {"new", &Person{StageID: "new"}, "screening", ""},
		"somebody moved them":     {"new", &Person{StageID: "screening"}, "", AlreadyMoved},
		"not in the process":      {"new", nil, "", AlreadyMoved},
		"out of the process":      {"new", &Person{StageID: "new", Discarded: true}, "", Discarded},
		"nobody is hired":         {"in_process", &Person{StageID: "in_process"}, "", NotApplicable},
		"a column that is gone":   {"own", &Person{StageID: "own"}, "", NotApplicable},
	} {
		if target, reason := Next(stages, tc.from, tc.person); target != tc.target || reason != tc.reason {
			t.Errorf("%s: %q %q", name, target, reason)
		}
	}
}

func TestAnsweredAsWanted(t *testing.T) {
	wanted := map[string][]string{"Q1": {"yes"}, "q2": {"b"}}
	for name, tc := range map[string]struct {
		asked   []string
		answers []Answer
		want    bool
	}{
		"all of them":                 {[]string{"q1", "q2", "q3"}, []Answer{{"q1", "YES"}, {"Q2", "b"}, {"q3", ""}}, true},
		"one is not":                  {[]string{"q1", "q2"}, []Answer{{"q1", "yes"}, {"q2", "a"}}, false},
		"one without answer":          {[]string{"q1", "q2"}, []Answer{{"q1", "yes"}}, false},
		"only those they were asked":  {[]string{"q1"}, []Answer{{"q1", "yes"}}, true},
		"nothing wanted of the asked": {[]string{"q3"}, []Answer{{"q3", "x"}}, false},
	} {
		if got := AnsweredAsWanted(wanted, tc.asked, tc.answers); got != tc.want {
			t.Errorf("%s: %v", name, got)
		}
	}
	if AnsweredAsWanted(nil, []string{"q1"}, []Answer{{"q1", "yes"}}) {
		t.Error("nothing is wanted")
	}
}

func TestAnsweredAsWanted_MultipleCorrect(t *testing.T) {
	wanted := map[string][]string{"Q1": {"a", "b"}, "q2": {"x"}}
	for name, tc := range map[string]struct {
		asked   []string
		answers []Answer
		want    bool
	}{
		"first good option":    {[]string{"q1", "q2"}, []Answer{{"q1", "A"}, {"q2", "X"}}, true},
		"second good option":   {[]string{"q1", "q2"}, []Answer{{"q1", "B"}, {"q2", "x"}}, true},
		"wrong option":         {[]string{"q1", "q2"}, []Answer{{"q1", "c"}, {"q2", "x"}}, false},
		"one good answer each": {[]string{"q1"}, []Answer{{"q1", "b"}}, true},
	} {
		if got := AnsweredAsWanted(wanted, tc.asked, tc.answers); got != tc.want {
			t.Errorf("%s: %v", name, got)
		}
	}
}
