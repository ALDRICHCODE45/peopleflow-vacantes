package board

import (
	"encoding/json"
	intake "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/v2"
	geo "github.com/aldrichcode45/peopleflow-vacantes/internal/features/geo/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/google/uuid"
	"strings"
	"time"
)

// Profile is the recruiter-only effective projection: a frozen organic snapshot
// with company corrections applied, or the live manual company record.
type Profile struct {
	Location          *geo.ReadLocation         `json:"location"`
	Skills            []string                  `json:"skills"`
	YearsOfExperience *string                   `json:"years_of_experience"`
	Seniority         *string                   `json:"seniority"`
	Education         intake.SnapshotEducation  `json:"education"`
	Languages         []intake.SnapshotLanguage `json:"languages"`
}

type ScreeningAnswer struct {
	QuestionID string `json:"question_id"`
	OptionID   string `json:"option_id"`
}
type ScreeningFilter struct {
	QuestionID string          `json:"question_id"`
	Prompt     string          `json:"prompt"`
	Options    []intake.Option `json:"options"`
}

// ChoiceAnswers projects only identifiers, retaining the stored answers' order.
// Question types come from the frozen safe questions, never the live questionnaire.
func ChoiceAnswers(questions []intake.Question, answers []intake.Answer) []ScreeningAnswer {
	choices := map[string]bool{}
	for _, q := range questions {
		choices[strings.ToLower(q.ID)] = q.Type == "single_choice"
	}
	out := []ScreeningAnswer{}
	for _, a := range answers {
		if choices[strings.ToLower(a.QuestionID)] {
			out = append(out, ScreeningAnswer{QuestionID: a.QuestionID, OptionID: a.OptionID})
		}
	}
	return out
}

// MarshalJSON keeps mutation responses on their pre-§19 allowlist. Private
// filter data belongs only on board/detail reads, not every item-shaped response.
func (m Moved) MarshalJSON() ([]byte, error) {
	fields := m.CorrectedFields
	if fields == nil {
		fields = []string{}
	}
	return json.Marshal(struct {
		CorrectedFields []string  `json:"corrected_fields"`
		SubstateID      *string   `json:"substate_id"`
		ID              uuid.UUID `json:"id"`
		StageID         string    `json:"stage_id"`
		Version         string    `json:"version"`
		ETag            string    `json:"etag"`
		Candidate       Candidate `json:"candidate"`
		AddedBy         *AddedBy  `json:"added_by"`
		AppliedAt       time.Time `json:"applied_at"`
		Source          string    `json:"source"`
		CV              CV        `json:"cv"`
		MovedAt         time.Time `json:"moved_at"`
		Discard         *Discard  `json:"discard"`
		// S1: the source participation of a carried row, null otherwise; always present.
		CarriedFromParticipationID *uuid.UUID `json:"carried_from_participation_id"`
		// column-questions-v1 N7: whoever is moved back is marked at once. Absent when it is not so.
		SeenByClient bool `json:"seen_by_client,omitempty"`
		// process-locks-v1 K7: what the column where they are now needs. Absent when it needs nothing.
		Needs    []stageneeds.Need `json:"needs,omitempty"`
		Coverage Coverage          `json:"coverage"`
		Delivery Delivery          `json:"delivery"`
		// Only on a Placement departure (replacement-processes-v1 D7).
		Lifecycle json.RawMessage `json:"lifecycle,omitempty"`
	}{CorrectedFields: fields, SeenByClient: m.SeenByClient, Needs: m.Needs, SubstateID: m.SubstateID, ID: m.ID, StageID: m.StageID, Version: m.Version, ETag: m.ETag, Candidate: m.Candidate, AddedBy: m.AddedBy, AppliedAt: m.AppliedAt, Source: m.Source, CV: m.CV, MovedAt: m.MovedAt, Discard: m.Item.Discard, CarriedFromParticipationID: m.CarriedFromParticipationID, Coverage: m.Coverage, Delivery: m.Delivery, Lifecycle: m.Lifecycle})
}

func ChoiceFilters(form intake.Screening) []ScreeningFilter {
	out := []ScreeningFilter{}
	for _, q := range form.Questions {
		if q.Type == "single_choice" {
			out = append(out, ScreeningFilter{QuestionID: q.ID, Prompt: q.Prompt, Options: append([]intake.Option{}, q.Options...)})
		}
	}
	return out
}
