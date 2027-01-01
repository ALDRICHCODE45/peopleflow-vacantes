package vacancyprocess

import (
	"fmt"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
	"github.com/google/uuid"
)

// Next is what a vacancy would have after a Change.
type Next struct {
	Pipeline   pipelineconfig.Configuration
	Catalog    substatecatalog.Catalog
	Checklist  checklist.Checklist
	AutoSend   []string
	Cutoff     string
	Settings   processtemplate.Settings
	Moves      []MovePair
	Added      []string
	Removed    []string
	ColumnKeys map[string]string // column id → key
}

// MovePair is a resolved move: both are column ids.
type MovePair struct{ From, To string }

var baseKeys = map[string]bool{
	"new": true, "screening": true, "screening_ok": true,
	"in_process": true, "placement": true,
}

type acceptAll struct{}

func (acceptAll) CountryExists(string) (bool, error)       { return true, nil }
func (acceptAll) StateExists(string, string) (bool, error) { return true, nil }

// Change computes what a vacancy would be left with after applying request.
func Change(vacancy uuid.UUID, version string, current processtemplate.Vacancy, request Request) (Next, error) {
	// Build maps from the current pipeline.
	kindToID := make(map[string]string, len(current.Pipeline.Stages))
	idToKind := make(map[string]string, len(current.Pipeline.Stages))
	for _, s := range current.Pipeline.Stages {
		kindToID[s.Kind] = s.ID
		idToKind[s.ID] = s.Kind
	}

	if err := validateIDs(request.IDs, kindToID, idToKind); err != nil {
		return Next{}, err
	}

	definition, err := decodeDefinition(request.Definition, current)
	if err != nil {
		return Next{}, err
	}
	shown := processtemplate.From(current)

	// Resolve every column key to an id.
	allIDs := collectIDs(current.Pipeline)
	keyToID := make(map[string]string, len(definition.Columns))
	ordinal := 0
	for _, col := range definition.Columns {
		if id, ok := request.IDs[col.Key]; ok {
			keyToID[col.Key] = id
		} else if baseKeys[col.Key] {
			keyToID[col.Key] = kindToID[col.Key]
		} else {
			id := newColumnID(vacancy, version, &ordinal, allIDs)
			keyToID[col.Key] = id
		}
	}

	pipeline, err := buildPipeline(definition, keyToID, current.Pipeline)
	if err != nil {
		return Next{}, err
	}

	catalog, err := buildCatalog(vacancy, version, definition, keyToID, request.StepIDs, current.Substates)
	if err != nil {
		return Next{}, err
	}

	activeIDs := make(map[string]bool, len(pipeline.Stages))
	for _, s := range pipeline.Stages {
		activeIDs[s.ID] = true
	}

	settings := buildSettings(definition, keyToID, activeIDs, current.Settings, hiddenRules(shown, current), catalog)
	cl := buildChecklist(definition, keyToID, current.Checklist)
	autoSend := buildAutoSend(definition, keyToID)

	var cutoff string
	if current.Cutoff != nil {
		cutoff = keyToID[definition.DeliveredIn]
		// What was read may stand for one that a definition cannot say: nobody changed it.
		if definition.DeliveredIn == shown.DeliveredIn && activeIDs[*current.Cutoff] && request.IDs[definition.DeliveredIn] == processtemplate.ColumnIDs(current.Pipeline)[shown.DeliveredIn] {
			cutoff = *current.Cutoff
		}
	}

	moves, err := validateMoves(request.Moves, keyToID, activeIDs, current.Pipeline)
	if err != nil {
		return Next{}, err
	}

	currentIDs := make(map[string]bool, len(current.Pipeline.Stages))
	for _, s := range current.Pipeline.Stages {
		currentIDs[s.ID] = true
	}
	var added, removed []string
	for _, s := range pipeline.Stages {
		if !currentIDs[s.ID] {
			added = append(added, s.ID)
		}
	}
	for _, s := range current.Pipeline.Stages {
		if !activeIDs[s.ID] {
			removed = append(removed, s.ID)
		}
	}

	columnKeys := make(map[string]string, len(keyToID))
	for key, id := range keyToID {
		columnKeys[id] = key
	}

	return Next{
		Pipeline: pipeline, Catalog: catalog, Checklist: cl,
		AutoSend: autoSend, Cutoff: cutoff, Settings: settings,
		Moves: moves, Added: added, Removed: removed, ColumnKeys: columnKeys,
	}, nil
}

func validateIDs(ids map[string]string, kindToID, idToKind map[string]string) error {
	seen := make(map[string]bool, len(ids))
	for key, id := range ids {
		if _, ok := idToKind[id]; !ok {
			return drafts.ErrInvalidRequest
		}
		if seen[id] {
			return drafts.ErrInvalidRequest
		}
		seen[id] = true
		if baseKeys[key] {
			if kindToID[key] != id {
				return drafts.ErrInvalidRequest
			}
		} else {
			if idToKind[id] != "custom" {
				return drafts.ErrInvalidRequest
			}
		}
	}
	return nil
}

func collectIDs(pipeline pipelineconfig.Configuration) map[string]bool {
	out := map[string]bool{pipeline.Exit.ID: true}
	for _, s := range pipeline.Stages {
		out[s.ID] = true
	}
	for _, r := range pipeline.Retired {
		out[r.ID] = true
	}
	return out
}

func newColumnID(vacancy uuid.UUID, version string, ordinal *int, used map[string]bool) string {
	for {
		id := uuid.NewSHA1(vacancy, []byte(fmt.Sprintf("process-custom:%s:%d", version, *ordinal))).String()
		*ordinal++
		if !used[id] {
			used[id] = true
			return id
		}
	}
}

func validateMoves(moves []Move, keyToID map[string]string, activeIDs map[string]bool, prev pipelineconfig.Configuration) ([]MovePair, error) {
	if len(moves) == 0 {
		return nil, nil
	}
	removed := make(map[string]bool)
	for _, s := range prev.Stages {
		if !activeIDs[s.ID] {
			removed[s.ID] = true
		}
	}
	seen := make(map[string]bool, len(moves))
	out := make([]MovePair, len(moves))
	for i, m := range moves {
		if !removed[m.From] {
			return nil, ErrInvalidMove
		}
		if seen[m.From] {
			return nil, ErrInvalidMove
		}
		seen[m.From] = true
		toID, ok := keyToID[m.To]
		if !ok || !activeIDs[toID] {
			return nil, ErrInvalidMove
		}
		if m.To == "placement" {
			return nil, ErrInvalidMove
		}
		out[i] = MovePair{From: m.From, To: toID}
	}
	return out, nil
}
