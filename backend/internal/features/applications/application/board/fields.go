package board

import (
	"encoding/json"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/google/uuid"
)

// FilledField is a field of the vacancy with what was written of somebody (process-fields-v1 §4).
type FilledField struct {
	processfield.Field
	Value     json.RawMessage `json:"value"`
	WrittenBy *FieldAuthor    `json:"written_by"`
	WrittenAt *time.Time      `json:"written_at"`
	Asked     []FieldAsk      `json:"asked"`
}

type FieldAuthor struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

// FieldAsk is a column that asks for it: to come in, or to go on.
type FieldAsk struct {
	StageID string `json:"stage_id"`
	When    string `json:"when"`
}

// WrongValues is what cannot be written, and why.
type WrongValues struct{ Problems []processfield.Problem }

func (e *WrongValues) Error() string { return "field values are not valid" }
