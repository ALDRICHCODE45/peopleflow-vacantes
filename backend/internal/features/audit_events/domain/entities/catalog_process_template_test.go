package entities

import (
	"sort"
	"testing"
)

func TestCatalogRegistersProcessTemplateTypes(t *testing.T) {
	for eventType, w := range map[string]struct {
		category Category
		keys     []string
	}{
		EventProcessTemplateCreated:    {CategoryCompany, []string{"template_id", "version"}},
		EventProcessTemplateChanged:    {CategoryCompany, []string{"template_id", "version"}},
		EventProcessTemplateArchived:   {CategoryCompany, []string{"template_id"}},
		EventProcessTemplateAssigned:   {CategoryCompany, []string{"client_id", "template_id"}},
		EventVacancyAutomationAdjusted: {CategoryVacancy, []string{"stage_id", "kind", "enabled"}},
		EventVacancyProcessChanged:     {CategoryVacancy, []string{"columns_added", "columns_removed", "people_moved"}},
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
