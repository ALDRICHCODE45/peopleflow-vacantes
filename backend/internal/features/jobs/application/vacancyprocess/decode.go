package vacancyprocess

import (
	"bytes"
	"encoding/json"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
)

// Request is the validated body of PUT …/process (contract §4).
type Request struct {
	Version       string // the one that was read
	Definition    json.RawMessage
	IDs           map[string]string            // column key → column id
	StepIDs       map[string]map[string]string // column key → step name → step id
	Moves         []Move                       // nil when absent
	ConfirmImpact bool
}

// Move sends the people of a removed column to another one.
type Move struct {
	From string // column id of the column taken away
	To   string // key in the request definition
}

// Decode strictly reads the request body. Unknown keys, bad shapes and NUL are
// refused with drafts.ErrInvalidRequest; oversized bodies with ErrPayloadTooLarge.
func Decode(body []byte) (Request, error) {
	if len(body) > processtemplate.MaxBodyBytes {
		return Request{}, drafts.ErrPayloadTooLarge
	}
	raw, err := draftjson.Decode(body)
	root, ok := raw.(map[string]any)
	if err != nil || !ok || bytes.Contains(body, []byte(`\u0000`)) {
		return Request{}, drafts.ErrInvalidRequest
	}
	for key := range root {
		switch key {
		case "version", "definition", "ids", "step_ids", "moves", "confirm_impact":
		default:
			return Request{}, drafts.ErrInvalidRequest
		}
	}
	var req Request
	if req.Version, ok = root["version"].(string); !ok || req.Version == "" {
		return Request{}, drafts.ErrInvalidRequest
	}
	req.Definition, err = extractDefinition(root)
	if err != nil {
		return Request{}, err
	}
	req.IDs, err = extractUUIDMap(root, "ids")
	if err != nil {
		return Request{}, err
	}
	req.StepIDs, err = extractSteps(root)
	if err != nil {
		return Request{}, err
	}
	req.Moves, err = extractMoves(root)
	if err != nil {
		return Request{}, err
	}
	if val, present := root["confirm_impact"]; present {
		flag, ok := val.(bool)
		if !ok {
			return Request{}, drafts.ErrInvalidRequest
		}
		req.ConfirmImpact = flag
	}
	return req, nil
}

func extractDefinition(root map[string]any) (json.RawMessage, error) {
	raw, ok := root["definition"]
	if !ok {
		return nil, drafts.ErrInvalidRequest
	}
	if _, ok := raw.(map[string]any); !ok {
		return nil, drafts.ErrInvalidRequest
	}
	out, err := json.Marshal(raw)
	if err != nil {
		return nil, drafts.ErrInvalidRequest
	}
	return out, nil
}

// extractSteps reads the ids of the steps by column. One that is a text is of in_process, as before steps had a column.
func extractSteps(root map[string]any) (map[string]map[string]string, error) {
	sent, ok := root["step_ids"].(map[string]any)
	if !ok {
		return nil, drafts.ErrInvalidRequest
	}
	columns, before := map[string]any{}, map[string]any{}
	for key, value := range sent {
		if _, ok := value.(map[string]any); ok {
			columns[key] = value
		} else {
			before[key] = value
		}
	}
	if len(before) > 0 {
		if len(columns) > 0 {
			return nil, drafts.ErrInvalidRequest
		}
		columns["in_process"] = before
	}
	out := make(map[string]map[string]string, len(columns))
	for key := range columns {
		steps, err := extractUUIDMap(columns, key)
		if err != nil {
			return nil, err
		}
		out[key] = steps
	}
	return out, nil
}

func extractUUIDMap(root map[string]any, key string) (map[string]string, error) {
	raw, ok := root[key]
	if !ok {
		return nil, drafts.ErrInvalidRequest
	}
	obj, ok := raw.(map[string]any)
	if !ok {
		return nil, drafts.ErrInvalidRequest
	}
	out := make(map[string]string, len(obj))
	for k, v := range obj {
		s, ok := v.(string)
		if !ok {
			return nil, drafts.ErrInvalidRequest
		}
		parsed, err := uuid.Parse(s)
		if err != nil || parsed == uuid.Nil || len(s) != 36 {
			return nil, drafts.ErrInvalidRequest
		}
		out[k] = parsed.String()
	}
	return out, nil
}

func extractMoves(root map[string]any) ([]Move, error) {
	raw, present := root["moves"]
	if !present {
		return nil, nil
	}
	if raw == nil {
		return nil, nil
	}
	list, ok := raw.([]any)
	if !ok {
		return nil, drafts.ErrInvalidRequest
	}
	out := make([]Move, len(list))
	for i, item := range list {
		obj, ok := item.(map[string]any)
		if !ok {
			return nil, drafts.ErrInvalidRequest
		}
		for k := range obj {
			if k != "from" && k != "to" {
				return nil, drafts.ErrInvalidRequest
			}
		}
		from, ok := obj["from"].(string)
		if !ok {
			return nil, drafts.ErrInvalidRequest
		}
		parsed, err := uuid.Parse(from)
		if err != nil || parsed == uuid.Nil {
			return nil, drafts.ErrInvalidRequest
		}
		to, ok := obj["to"].(string)
		if !ok || to == "" {
			return nil, drafts.ErrInvalidRequest
		}
		out[i] = Move{From: parsed.String(), To: to}
	}
	return out, nil
}
