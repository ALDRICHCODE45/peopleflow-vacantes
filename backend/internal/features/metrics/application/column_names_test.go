package application

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// The columns with the names of the company in «Pipeline por etapa» and its lists (process-report-v1 §5).

func TestColumnNames_InThePipeline(t *testing.T) {
	fx := newPipelineFixture()
	fx.a.Pipeline.Retired[0].Position = 3
	fx.b.Pipeline.Stages[4].Name = " ENTREVISTA"
	s := fx.section(t, "")
	got := []string{}
	people, stalled := 0, 0
	for _, c := range s.Columns {
		got = append(got, c.Name)
		people, stalled = people+c.Candidates, stalled+c.Stalled
	}
	equal(t, []string{"NEW", "SCREENING", "Vieja", "IN_PROCESS", "Entrevista", "Placement"}, got)
	each := 0
	for _, k := range s.Stages {
		each += k.Candidates
		stalled -= k.Stalled
	}
	equal(t, each, people, "the same people told in another way")
	equal(t, 0, stalled)
	interview := s.Columns[4]
	equal(t, [2]int{2, 1}, [2]int{interview.Candidates, interview.Stalled}, "the same name in two vacancies")
	equal(t, 3.5, *interview.MedianBusinessDaysInStage)
	holds(t, strings.Contains(jsonOf(t, NewService(&pipelineStore{listStore: fx.store.listStore, pipeline: &PipelineData{}}, weekdays, nil).mustPipeline(t)), `"columns":[]`))
}

func (s *Service) mustPipeline(t *testing.T) *PipelineSection {
	t.Helper()
	out, err := s.Pipeline(context.Background(), uuid.New(), q1)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// Each column's figure is the total of its list, and each filter's facet ignores only itself.
func TestColumnNames_TheListOfEach(t *testing.T) {
	fx := newPipelineFixture()
	for _, c := range fx.section(t, "").Columns {
		ask := "&column_name=" + url.QueryEscape(strings.ToUpper(c.Name))
		l := fx.candidates(t, ask)
		equal(t, c.Candidates, l.Total, c.Name)
		equal(t, 7, len(l.Facets.Column), "the other columns are still there to choose")
		equal(t, any(strings.ToUpper(c.Name)), l.AppliedFilters["column_name"])
		equal(t, c.Stalled, fx.candidates(t, ask+"&stalled=true").Total)
	}
	stalled := fx.candidates(t, "&stalled=true")
	total := 0
	for _, c := range stalled.Facets.Column {
		total += c.Candidates
	}
	equal(t, stalled.Total, total)
	one := fx.candidates(t, "&column_name=Entrevista").Facets.StageKind
	equal(t, StageKindFacet{Custom: 1}, one)
	for _, bad := range []string{"&column_name=", "&column_name=%20", "&column_name=" + strings.Repeat("a", 41)} {
		var invalid *InvalidFilter
		_, err := fx.svc.ListCandidates(context.Background(), fx.company, fx.actor, q1+bad)
		holds(t, errors.As(err, &invalid), bad)
	}
}

func TestColumnNames_InTheDashboard(t *testing.T) {
	fx := newPipelineFixture()
	owner, recruiter := Viewer{UserID: uuid.New(), Owner: true}, Viewer{UserID: fx.u}
	all, err := fx.svc.DashboardPipeline(context.Background(), fx.company, owner, "window=30")
	holds(t, err == nil, err)
	equal(t, fx.section(t, "").Columns, all.Columns)
	mine, err := fx.svc.DashboardPipeline(context.Background(), fx.company, recruiter, "window=30")
	holds(t, err == nil, err)
	equal(t, 4, len(mine.Columns), "only those of their vacancies")
	for _, c := range mine.Columns {
		l, err := fx.svc.DashboardCandidateList(context.Background(), fx.company, recruiter, "window=30&column_name="+url.QueryEscape(c.Name))
		if err != nil {
			t.Fatal(err)
		}
		equal(t, c.Candidates, l.Total, c.Name)
		equal(t, 4, len(l.Facets.Column))
	}
}
