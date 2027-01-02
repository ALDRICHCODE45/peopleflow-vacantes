package checklist

import (
	"encoding/json"
	"os"
	"testing"
)

type evaluationCase struct {
	Name, Kind string
	Params     json.RawMessage
	Mark       string
	Result     string
	Profile    struct {
		Years     *string `json:"years_of_experience"`
		Seniority *string
		Education struct {
			Studied  *string `json:"highest_completed"`
			Studying *string `json:"in_progress"`
		}
		Languages []Language
		Skills    []string
		Location  *struct {
			Country struct{ ID string }
			State   *struct{ ID string }
		}
	}
	Answers []struct {
		Question string `json:"question_id"`
		Option   string `json:"option_id"`
	}
}

func (c evaluationCase) person() Person {
	p := Person{Years: c.Profile.Years, Seniority: c.Profile.Seniority, Studied: c.Profile.Education.Studied, Studying: c.Profile.Education.Studying, Languages: c.Profile.Languages, Skills: c.Profile.Skills}
	if at := c.Profile.Location; at != nil {
		p.Country = at.Country.ID
		if at.State != nil {
			p.State = at.State.ID
		}
	}
	for _, answer := range c.Answers {
		p.Answers = append(p.Answers, Answer{Question: answer.Question, Option: answer.Option})
	}
	return p
}

// The page runs these same cases: whoever changes one side breaks the other.
func TestEvaluate_SaysTheSameAsThePage(t *testing.T) {
	raw, err := os.ReadFile("../../../../../../docs/contracts/checklist-evaluation-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []evaluationCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	covered := map[string]bool{}
	for _, c := range cases {
		covered[c.Kind] = true
		if got, err := Evaluate(Criterion{Kind: c.Kind, Params: c.Params}, c.person(), c.Mark); err != nil || got != c.Result {
			t.Errorf("%s: %q %v, want %q", c.Name, got, err, c.Result)
		}
	}
	for kind := range kinds {
		if !covered[kind] {
			t.Errorf("no case about %s", kind)
		}
	}
}

func TestEvaluate_WhatItDoesNotUnderstandIsAnError(t *testing.T) {
	bad := "many"
	for name, c := range map[string]Criterion{"kind": {Kind: "new_kind", Params: []byte(`{}`)}, "params": {Kind: "skill", Params: []byte(`[]`)}, "years": {Kind: "min_years_experience", Params: []byte(`{"min":"3"}`)}} {
		if got, err := Evaluate(c, Person{Years: &bad}, ""); err == nil {
			t.Errorf("%s: %q", name, got)
		}
	}
}

func TestChecklist_Done(t *testing.T) {
	manual := func(id, importance string) Criterion {
		return Criterion{ID: id, Importance: importance, Kind: "manual", Params: []byte(`{}`)}
	}
	sql := Criterion{ID: "sql", Importance: "required", Kind: "skill", Params: []byte(`{"name":"SQL"}`)}
	person := Person{Skills: []string{"sql"}}
	for name, tc := range map[string]struct {
		criteria []Criterion
		marks    map[string]string
		want     bool
	}{
		"everything required":         {[]Criterion{manual("A", "required"), sql, manual("b", "desirable")}, map[string]string{"a": "met"}, true},
		"one without a mark":          {[]Criterion{manual("a", "required"), manual("c", "required")}, map[string]string{"a": "met"}, false},
		"one that is not met":         {[]Criterion{manual("a", "required"), sql}, map[string]string{"a": "met", "sql": "not_met"}, false},
		"only desirable":              {[]Criterion{manual("b", "desirable")}, map[string]string{"b": "met"}, false},
		"a desirable one that is not": {[]Criterion{sql, manual("b", "desirable")}, map[string]string{"b": "not_met"}, true},
		"nothing at all":              {nil, nil, false},
	} {
		if got, err := (Checklist{Criteria: tc.criteria}).Done(person, tc.marks); err != nil || got != tc.want {
			t.Errorf("%s: %v %v", name, got, err)
		}
	}
}

func TestChecklist_Answered(t *testing.T) {
	manual := func(id, importance string) Criterion {
		return Criterion{ID: id, Importance: importance, Kind: "manual", Params: []byte(`{}`)}
	}
	sql := Criterion{ID: "sql", Importance: "required", Kind: "skill", Params: []byte(`{"name":"SQL"}`)}
	person := Person{Skills: []string{"sql"}}
	for name, tc := range map[string]struct {
		criteria []Criterion
		marks    map[string]string
		want     bool
	}{
		"everything answered":        {[]Criterion{manual("a", "required"), sql}, map[string]string{"a": "met"}, true},
		"not met counts as answered": {[]Criterion{manual("a", "required"), sql}, map[string]string{"a": "not_met"}, true},
		"one still unknown":          {[]Criterion{manual("a", "required"), manual("b", "required")}, map[string]string{"a": "met"}, false},
		"desirable unknown is fine":  {[]Criterion{sql, manual("b", "desirable")}, nil, true},
		"nothing required":           {[]Criterion{manual("b", "desirable")}, map[string]string{"b": "met"}, false},
		"nothing at all":             {nil, nil, false},
	} {
		if got, err := (Checklist{Criteria: tc.criteria}).Answered(person, tc.marks); err != nil || got != tc.want {
			t.Errorf("%s: %v %v", name, got, err)
		}
	}
}
