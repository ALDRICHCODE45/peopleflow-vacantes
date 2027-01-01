// Package pipelineconfig owns the cut-1 pipeline replacement rules. It performs
// no IO: defaults and normalization are independent of HTTP and persistence.
package pipelineconfig

import (
	"fmt"
	"unicode/utf8"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftinput"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/domain/valueobjects"
	"github.com/google/uuid"
)

const (
	// MaxCustomStages is of every company until there are plans (column-questions-v1, LN1).
	MaxCustomStages = 12
	builtInStages   = 5
	NameMaxLength   = 40
	MaxBodyBytes    = draftinput.MaxBodyBytes
)

// Stage identity and kind survive rename and reorder.
type Stage struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Name string `json:"name"`
}

// Configuration separates progression order from the one exit stage.
type Configuration struct {
	SchemaVersion int            `json:"schema_version,omitempty"`
	Stages        []Stage        `json:"stages"`
	Exit          Stage          `json:"exit"`
	Retired       []RetiredStage `json:"retired"`
}

// Position is the zero-based progression index at retirement; wire views omit it.
type RetiredStage struct {
	Stage
	Position int `json:"position"`
}

func (c Configuration) RetiredStages() []Stage {
	out := make([]Stage, len(c.Retired))
	for i, s := range c.Retired {
		out[i] = s.Stage
	}
	return out
}

// RecoveryStage returns the previous stage if active, otherwise the nearest
// current progression index strictly before its last recorded position.
func (c Configuration) RecoveryStage(previous string) (string, bool) {
	for _, s := range c.Stages {
		if s.ID == previous {
			return previous, true
		}
	}
	for _, r := range c.Retired {
		if r.ID == previous {
			index := r.Position - 1
			if index >= len(c.Stages) {
				index = len(c.Stages) - 1
			}
			if index >= 0 {
				return c.Stages[index].ID, true
			}
		}
	}
	return "", false
}

// Defaults uses the draft UUID as the UUIDv5 namespace and the semantic kind
// as its name. Reads need neither random identities nor a backfill.
func Defaults(draftID uuid.UUID) Configuration {
	kinds := []string{"new", "screening", "screening_ok", "in_process", "placement", "discarded"}
	names := []string{"Nuevos", "Screening", "Screening OK", "En proceso", "Placement", "Descartados"}
	stages := make([]Stage, len(kinds))
	for i, kind := range kinds {
		stages[i] = Stage{ID: uuid.NewSHA1(draftID, []byte(kind)).String(), Kind: kind, Name: names[i]}
	}
	return Configuration{Stages: stages[:5:5], Exit: stages[5], Retired: []RetiredStage{}}
}

// Equal compares normalized identities, names, kinds and progression order.
func (c Configuration) Equal(other Configuration) bool {
	if c.Exit != other.Exit || len(c.Stages) != len(other.Stages) || len(c.Retired) != len(other.Retired) {
		return false
	}
	for i, stage := range c.Stages {
		if stage != other.Stages[i] {
			return false
		}
	}
	for i, stage := range c.Retired {
		if stage != other.Retired[i] {
			return false
		}
	}
	return true
}

// Replace strictly decodes the full write document, derives kinds only from
// current IDs, then validates the entire normalized result before returning it.
// A failure never returns a partial configuration or mutates current.
func Replace(current Configuration, body []byte, vacancyID uuid.UUID, version int64) (Configuration, error) {
	if len(body) > MaxBodyBytes {
		return Configuration{}, drafts.ErrPayloadTooLarge
	}
	value, err := draftjson.Decode(body)
	if err != nil {
		return Configuration{}, drafts.ErrInvalidRequest
	}
	root, ok := value.(map[string]any)
	if !ok {
		return Configuration{}, drafts.ErrInvalidRequest
	}
	for key, value := range root {
		switch key {
		case "stages", "exit":
		case "confirm_impact":
			if _, ok := value.(bool); !ok {
				return Configuration{}, drafts.ErrInvalidRequest
			}
		default:
			return Configuration{}, drafts.ErrInvalidRequest
		}
	}
	stages, ok := root["stages"].([]any)
	if !ok {
		return Configuration{}, drafts.ErrInvalidRequest
	}
	exit, exists := root["exit"]
	if !exists {
		return Configuration{}, drafts.ErrInvalidRequest
	}
	known := make(map[string]Stage, len(current.Stages)+1)
	for _, s := range append(append([]Stage{}, current.Stages...), current.Exit) {
		known[s.ID] = s
	}
	out := Configuration{SchemaVersion: 2, Stages: make([]Stage, len(stages)), Retired: append([]RetiredStage{}, current.Retired...)}
	ordinal := 0
	for i, raw := range stages {
		generated := uuid.NewSHA1(vacancyID, []byte(fmt.Sprintf("pipeline-custom:%d:%d", version, ordinal))).String()
		if obj, ok := raw.(map[string]any); ok {
			if _, present := obj["id"]; !present {
				ordinal++
			}
		}
		out.Stages[i], err = decodeStage(raw, known, generated)
		if err != nil {
			return Configuration{}, err
		}
	}
	out.Exit, err = decodeStage(exit, known, uuid.Nil.String())
	if err != nil {
		return Configuration{}, err
	}
	active := map[string]bool{}
	for _, stage := range out.Stages {
		active[stage.ID] = true
	}
	for i, stage := range current.Stages {
		if stage.Kind == "custom" && !active[stage.ID] {
			out.Retired = append(out.Retired, RetiredStage{Stage: stage, Position: i})
		}
	}
	if err := Validate(out); err != nil {
		return Configuration{}, err
	}
	return out, nil
}

func decodeStage(raw any, known map[string]Stage, generated string) (Stage, error) {
	object, ok := raw.(map[string]any)
	if !ok {
		return Stage{}, drafts.ErrInvalidRequest
	}
	for key := range object {
		if key != "id" && key != "name" {
			return Stage{}, drafts.ErrInvalidRequest
		}
	}
	name, ok := object["name"].(string)
	if !ok {
		return Stage{}, drafts.ErrInvalidRequest
	}
	// Reuse the requester value object without changing its code or tests.
	normalized, err := valueobjects.NewRequesterName(name)
	if err != nil || utf8.RuneCountInString(normalized.Value()) > NameMaxLength {
		return Stage{}, drafts.ErrValidation
	}
	if rawID, present := object["id"]; present {
		id, ok := rawID.(string)
		if !ok {
			return Stage{}, drafts.ErrInvalidRequest
		}
		parsed, err := uuid.Parse(id)
		if err != nil {
			return Stage{}, drafts.ErrValidation
		}
		stage, exists := known[parsed.String()]
		if !exists {
			return Stage{}, drafts.ErrValidation
		}
		stage.Name = normalized.Value()
		return stage, nil
	}
	return Stage{ID: generated, Kind: "custom", Name: normalized.Value()}, nil
}

// Validate also protects the persistence read boundary: stored configurations
// must have canonical names, unique IDs and the same complete built-in set.
func Validate(c Configuration) error {
	if len(c.Stages) < builtInStages || len(c.Stages) > builtInStages+MaxCustomStages || c.Stages[0].Kind != "new" || c.Stages[len(c.Stages)-1].Kind != "placement" || c.Exit.Kind != "discarded" {
		return drafts.ErrValidation
	}
	ids, names, counts := map[string]bool{}, map[string]bool{}, map[string]int{}
	for i, stage := range append(append([]Stage{}, c.Stages...), c.Exit) {
		id, err := uuid.Parse(stage.ID)
		if err != nil || id == uuid.Nil || id.String() != stage.ID || ids[stage.ID] {
			return drafts.ErrValidation
		}
		ids[stage.ID] = true
		name, err := valueobjects.NewRequesterName(stage.Name)
		if err != nil || name.Value() != stage.Name || utf8.RuneCountInString(stage.Name) > NameMaxLength || names[name.Key()] {
			return drafts.ErrValidation
		}
		names[name.Key()] = true
		if stage.Kind == "discarded" && i < len(c.Stages) {
			return drafts.ErrValidation
		}
		switch stage.Kind {
		case "new", "screening", "screening_ok", "in_process", "placement", "discarded", "custom":
			counts[stage.Kind]++
		default:
			return drafts.ErrValidation
		}
	}
	for _, kind := range []string{"new", "screening", "screening_ok", "in_process", "placement", "discarded"} {
		if counts[kind] != 1 {
			return drafts.ErrValidation
		}
	}
	if counts["custom"] > MaxCustomStages {
		return drafts.ErrValidation
	}
	for _, retired := range c.Retired {
		id, err := uuid.Parse(retired.ID)
		name, nameErr := valueobjects.NewRequesterName(retired.Name)
		if err != nil || id == uuid.Nil || id.String() != retired.ID || ids[retired.ID] || retired.Kind != "custom" || retired.Position < 1 || retired.Position >= builtInStages+MaxCustomStages || nameErr != nil || name.Value() != retired.Name || utf8.RuneCountInString(retired.Name) > NameMaxLength {
			return drafts.ErrValidation
		}
		ids[retired.ID] = true
	}
	if c.SchemaVersion != 0 && c.SchemaVersion != 2 {
		return drafts.ErrValidation
	}
	return nil
}
