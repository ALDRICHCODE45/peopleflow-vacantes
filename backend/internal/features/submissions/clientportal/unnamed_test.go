package clientportal

import (
	"reflect"
	"slices"
	"strconv"
	"testing"

	"github.com/google/uuid"
)

func TestRoleOnly_SaysNothingOfWhereTheyWork(t *testing.T) {
	for title, want := range map[string]string{
		"Gerente de Compras en Bimbo":         "Gerente de Compras",
		"Contador | Cemex":                    "Contador",
		"Ventas @ Oxxo":                       "Ventas",
		"Ventas@Oxxo":                         "Ventas",
		"Project Manager AT Google":           "Project Manager",
		"Analista, Walmart - Santa Fe":        "Analista",
		"Analista - Walmart, Santa Fe":        "Analista",
		"Analista – Walmart":                  "Analista",
		"Chofer (DHL)":                        "Chofer",
		"Compras en\tBimbo":                   "Compras",
		"  Coordinadora de Logística  ":       "Coordinadora de Logística",
		"Full-stack":                          "Full-stack",
		"İngeniero de Datos | Coppel":         "İngeniero de Datos",
		"@Bimbo":                              "",
		"":                                    "",
		"Especialista en Nómina en Liverpool": "Especialista",
	} {
		got := roleOnly(&title)
		if (got == nil) != (want == "") || got != nil && *got != want {
			t.Errorf("%q: %v, want %q", title, got, want)
		}
	}
	if roleOnly(nil) != nil {
		t.Error("no title")
	}
}

func TestYearsRange(t *testing.T) {
	for years, want := range map[string]string{"0": "0-1", "0.9": "0-1", "1": "1-3", "2.5": "1-3", "3": "3-5", "5": "5-8", "7.9": "5-8", "8": "8-10", "10": "10+", "42": "10+"} {
		if got := yearsRange(&years); got == nil || *got != want {
			t.Errorf("%s: %v, want %s", years, got, want)
		}
	}
	odd := "muchos"
	if yearsRange(&odd) != nil || yearsRange(nil) != nil {
		t.Error("what is not a number has no range")
	}
}

func TestSomeOf_FewAreNoneAndTheOrderChangesEveryDay(t *testing.T) {
	people := make([]uuid.UUID, 20)
	for i := range people {
		people[i] = uuid.NewSHA1(uuid.Nil, []byte(strconv.Itoa(i)))
	}
	before := slices.Clone(people)
	if someOf(people[:2], "2026-12-28") != nil {
		t.Error("two people give themselves away")
	}
	today, again, tomorrow := someOf(people, "2026-12-28"), someOf(people, "2026-12-28"), someOf(people, "2026-12-29")
	if len(someOf(people[:3], "2026-12-28")) != 3 || len(today) != 12 || !reflect.DeepEqual(today, again) {
		t.Errorf("today %v, again %v", today, again)
	}
	if reflect.DeepEqual(today, tomorrow) || reflect.DeepEqual(today, people[:12]) || !reflect.DeepEqual(people, before) {
		t.Error("the order says who came first, or the list of the caller changed")
	}
}

func TestStopOf(t *testing.T) {
	first, talk, placed, unknown := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	fact := VacancyFact{Stops: map[uuid.UUID]Stop{first: Searching, talk: Advancing, placed: Hired}}
	for _, c := range []struct {
		stage   uuid.UUID
		status  string
		want    Stop
		counted bool
	}{
		{first, "", Searching, true}, {unknown, "", Reviewing, true}, {talk, "", Advancing, true}, {placed, "", Hired, true},
		{first, "sent", WithYou, true}, {talk, "sent", WithYou, true}, {placed, "sent", Hired, true},
		{first, "approved", Advancing, true}, {unknown, "approved", Advancing, true},
		{talk, "rejected", "", false}, {placed, "rejected", Hired, true},
	} {
		if got, counted := fact.stopOf(c.stage, c.status); got != c.want || counted != c.counted {
			t.Errorf("%v %q: %q %v", fact.Stops[c.stage], c.status, got, counted)
		}
	}
}
