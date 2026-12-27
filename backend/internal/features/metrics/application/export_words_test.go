package application

import (
	"testing"
	"time"
)

// Every code that the filters accept has its word: a new one without it fails here, not in somebody's spreadsheet.
func TestExportWords_EveryCodeHasAWord(t *testing.T) {
	for name, set := range map[string]struct {
		codes []string
		words map[string]string
	}{
		"delivery results": {deliveryResults, deliveryResultWords},
		"closing targets":  {closingTargets, closingTargetWords},
		"close reasons":    {closeReasons, closeReasonWords},
		"stage kinds":      {stageKinds, stageKindWords},
		"process kinds":    {[]string{"original", "replacement"}, processKindWords},
		"reassignments":    {reasons, reassignmentWords},
		"vacancy statuses": {dashboardStatuses, vacancyStatusWords},
	} {
		for _, code := range set.codes {
			if set.words[code] == "" {
				t.Errorf("%s: %q has no word", name, code)
			}
		}
	}
}

func TestExportRecords_SayWhatTheScreensSay(t *testing.T) {
	reason, target, name := "filled", "late", "Ana"
	at := time.Date(2026, 12, 1, 18, 0, 0, 0, time.UTC)
	vacancy := VacancyRef{Kind: "replacement"}
	person := Person{Name: &name}
	for what, c := range map[string]struct {
		got  []string
		cell map[int]string
	}{
		"delivery":     {deliveryRecord(DeliveryListRow{Vacancy: vacancy, Result: "not_configured"}), map[int]string{8: "Sin entrega configurada", 13: "Reemplazo"}},
		"vacancy":      {vacancyRecord(VacancyRow{LastClose: &CloseRow{Date: "2026-12-01", Reason: &reason}, ClosingTarget: &target, Delivery: VacancyDelivery{Result: "overdue"}}), map[int]string{6: "Cubierta", 8: "Tarde", 9: "Vencida"}},
		"open vacancy": {vacancyRecord(VacancyRow{Delivery: VacancyDelivery{Result: "pending"}}), map[int]string{6: "", 8: "", 9: "Pendiente"}},
		"placement":    {placementRecord(PlacementListRow{Vacancy: vacancy, Status: "did_not_hold", HiredAt: at, Recipients: []PlacementPerson{{Person: person, Kind: "participant"}}}), map[int]string{6: "Ana (participación)", 7: "No se sostuvo", 9: "Reemplazo"}},
		"reassignment": {reassignmentRecord(ReassignmentRow{Vacancy: vacancy, Reason: "recruiter_departure", PerformedAt: at}), map[int]string{6: "Salida del reclutador"}},
		"candidate":    {candidateRecord(CandidateRow{Vacancy: vacancy, Stage: StageRef{Kind: "custom", Name: "Prueba"}, Stalled: true}), map[int]string{5: "Columna propia", 6: "Prueba", 8: "Sí"}},
		"dashboard":    {dashboardVacancyRecord(DashboardVacancyRow{Vacancy: vacancy, Status: "paused", PublishedAt: at}), map[int]string{4: "Pausada", 9: "Reemplazo"}},
		"unknown code": {deliveryRecord(DeliveryListRow{Vacancy: vacancy, Result: "new_code"}), map[int]string{8: "new_code"}},
	} {
		for i, want := range c.cell {
			if c.got[i] != want {
				t.Errorf("%s, column %d: %q, want %q", what, i, c.got[i], want)
			}
		}
	}
}
