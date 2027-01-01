package board

import (
	"errors"

	"github.com/google/uuid"
)

// ErrStepOfAnotherColumn: a step is chosen among those of the column where the person is (column-questions-v1, ST6).
var ErrStepOfAnotherColumn = errors.New("step of another column")

// DecodeSubstate requires the nullable member explicitly. The injected strict
// decoder rejects duplicate keys, trailing JSON and invalid Unicode as for moves.
func DecodeSubstate(body []byte, decode JSONDecoder) (*string, error) {
	value, err := decode(body)
	if err != nil {
		return nil, ErrInvalidRequest
	}
	root, ok := value.(map[string]any)
	if !ok || len(root) != 1 {
		return nil, ErrInvalidRequest
	}
	raw, ok := root["substate_id"]
	if !ok {
		return nil, ErrInvalidRequest
	}
	if raw == nil {
		return nil, nil
	}
	text, ok := raw.(string)
	if !ok {
		return nil, ErrInvalidRequest
	}
	id, err := uuid.Parse(text)
	if err != nil || id == uuid.Nil {
		return nil, ErrInvalidRequest
	}
	canonical := id.String()
	return &canonical, nil
}

// StepsIn gives the steps stored before they had a column the one that they were of (ST2).
func StepsIn(p Pipeline, steps []Substate) []Substate {
	for i := range steps {
		if steps[i].StageID != "" {
			continue
		}
		for _, stage := range p.Stages {
			if stage.Kind == "in_process" {
				steps[i].StageID = stage.ID
			}
		}
	}
	return steps
}

// CheckStep says whether a person may be in that step where they are now. Without one, only whoever left may not change it.
func CheckStep(steps []Substate, item Item, step *string) error {
	if item.Discard != nil {
		return ErrStepOfAnotherColumn
	}
	if step == nil {
		return nil
	}
	for _, one := range steps {
		if one.ID == *step {
			if one.StageID != item.StageID {
				return ErrStepOfAnotherColumn
			}
			return nil
		}
	}
	return ErrValidation
}
