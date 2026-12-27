package entities

import (
	"sort"
	"testing"
)

// TestCatalogRegistersInterviewTypes pins the interviews-v1 §5 events.
func TestCatalogRegistersInterviewTypes(t *testing.T) {
	for eventType, w := range map[string]struct {
		category Category
		keys     []string
	}{
		EventInterviewScheduled:       {CategoryCandidate, []string{"interview_id", "participation_id", "vacancy_id"}},
		EventInterviewChanged:         {CategoryCandidate, []string{"interview_id", "participation_id", "vacancy_id"}},
		EventInterviewOutcomeRecorded: {CategoryCandidate, []string{"interview_id", "outcome", "participation_id", "vacancy_id"}},
		EventInterviewAnswered:        {CategoryCandidate, []string{"guest_kind", "interview_id", "participation_id", "response", "vacancy_id"}},
		EventInterviewCancelled:       {CategoryCandidate, []string{"interview_id", "participation_id", "vacancy_id"}},
	} {
		spec, ok := LookupEvent(eventType)
		if !ok {
			t.Errorf("%s: not registered", eventType)
			continue
		}
		got := append([]string(nil), spec.MetadataKeys...)
		sort.Strings(got)
		want := append([]string(nil), w.keys...)
		sort.Strings(want)
		if spec.Category != w.category {
			t.Errorf("%s: category %q, want %q", eventType, spec.Category, w.category)
		}
		if len(got) != len(want) {
			t.Errorf("%s: keys %v, want %v", eventType, got, want)
			continue
		}
		for i := range want {
			if got[i] != want[i] {
				t.Errorf("%s: key %d: %q, want %q", eventType, i, got[i], want[i])
			}
		}
	}
}
