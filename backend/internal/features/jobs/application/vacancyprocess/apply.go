package vacancyprocess

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
	"github.com/google/uuid"
)

// decodeDefinition validates what was sent as a template is, over what is not of this contract (P11): the questions and the
// criteria of the vacancy, so that a rule can only wait for something it has.
func decodeDefinition(sent json.RawMessage, v processtemplate.Vacancy) (processtemplate.Definition, error) {
	body, err := withVacancyFields(sent, v, true)
	if err != nil {
		return processtemplate.Definition{}, fmt.Errorf("inject vacancy fields: %w", err)
	}
	definition, err := processtemplate.Decode(body, acceptAll{})
	var invalid *processtemplate.Invalid
	if !errors.As(err, &invalid) || !slices.ContainsFunc(invalid.Fields, func(f checklist.Field) bool {
		return strings.HasPrefix(f.Field, "questions") || strings.HasPrefix(f.Field, "checklist")
	}) {
		return definition, err
	}
	// Something of the vacancy would not hold in a template. It cannot be corrected here, so it does not stop the rest.
	if body, err = withVacancyFields(sent, v, false); err != nil {
		return processtemplate.Definition{}, fmt.Errorf("inject vacancy fields: %w", err)
	}
	return processtemplate.Decode(body, acceptAll{})
}

func withVacancyFields(sent json.RawMessage, v processtemplate.Vacancy, asked bool) ([]byte, error) {
	var root map[string]json.RawMessage
	if err := json.Unmarshal(sent, &root); err != nil {
		return nil, err
	}
	empty := json.RawMessage("[]")
	root["questions"], root["checklist"], root["delivery"] = empty, empty, json.RawMessage("null")
	if asked && len(v.Questions) > 0 {
		root["questions"] = v.Questions
	}
	if asked && len(v.Checklist.Criteria) > 0 {
		criteria, err := json.Marshal(v.Checklist.Criteria)
		if err != nil {
			return nil, err
		}
		root["checklist"] = criteria
	}
	var client map[string]json.RawMessage
	if json.Unmarshal(root["client"], &client) == nil && client != nil {
		delete(client, "portal")
		encoded, err := json.Marshal(client)
		if err != nil {
			return nil, err
		}
		root["client"] = encoded
	}
	return json.Marshal(root)
}

// hiddenRules is what each column has and the reading did not say (P12): what is off, or waits for what this vacancy does not
// have yet. Whoever saves never saw it, so they did not take it away.
func hiddenRules(shown processtemplate.Definition, v processtemplate.Vacancy) map[string]processtemplate.ColumnSettings {
	out := map[string]processtemplate.ColumnSettings{}
	ids := processtemplate.ColumnIDs(v.Pipeline)
	for _, column := range shown.Columns {
		had := v.Settings.Columns[ids[column.Key]]
		var hidden processtemplate.ColumnSettings
		if column.Advance == nil {
			hidden.Advance = had.Advance
		}
		if column.Notice == nil {
			hidden.Notice = had.Notice
		}
		if column.Approval == nil {
			hidden.Approval = had.Approval
		}
		if column.OnNo == nil {
			hidden.OnNo = had.OnNo
		}
		out[ids[column.Key]] = hidden
	}
	return out
}

func buildPipeline(def processtemplate.Definition, keyToID map[string]string, prev pipelineconfig.Configuration) (pipelineconfig.Configuration, error) {
	stages := make([]pipelineconfig.Stage, len(def.Columns))
	for i, col := range def.Columns {
		kind := col.Key
		if !baseKeys[col.Key] {
			kind = "custom"
		}
		stages[i] = pipelineconfig.Stage{ID: keyToID[col.Key], Kind: kind, Name: col.Name}
	}
	active := make(map[string]bool, len(stages))
	for _, s := range stages {
		active[s.ID] = true
	}
	retired := slices.Clone(prev.Retired)
	for i, s := range prev.Stages {
		if s.Kind == "custom" && !active[s.ID] {
			retired = append(retired, pipelineconfig.RetiredStage{Stage: s, Position: i})
		}
	}
	out := pipelineconfig.Configuration{SchemaVersion: 2, Stages: stages, Exit: prev.Exit, Retired: retired}
	if err := pipelineconfig.Validate(out); err != nil {
		return pipelineconfig.Configuration{}, err
	}
	return out, nil
}

func buildCatalog(vacancy uuid.UUID, version string, def processtemplate.Definition, stepIDs map[string]string, prev substatecatalog.Catalog) (substatecatalog.Catalog, error) {
	currentByID := make(map[string]string, len(prev.Substates))
	currentByName := make(map[string]string, len(prev.Substates))
	for _, s := range prev.Substates {
		currentByID[s.ID] = s.Name
		currentByName[s.Name] = s.ID
	}
	for _, id := range stepIDs {
		if _, ok := currentByID[id]; !ok {
			return substatecatalog.Catalog{}, drafts.ErrInvalidRequest
		}
	}
	seen := make(map[string]bool, len(stepIDs))
	for _, id := range stepIDs {
		if seen[id] {
			return substatecatalog.Catalog{}, drafts.ErrInvalidRequest
		}
		seen[id] = true
	}
	usedIDs := make(map[string]bool, len(seen))
	for id := range seen {
		usedIDs[id] = true
	}
	substates := make([]substatecatalog.Substate, 0, len(def.Substates))
	ordinal := 0
	for _, name := range def.Substates {
		if id, ok := stepIDs[name]; ok {
			substates = append(substates, substatecatalog.Substate{ID: id, Name: name})
			continue
		}
		if id, ok := currentByName[name]; ok && !usedIDs[id] {
			usedIDs[id] = true
			substates = append(substates, substatecatalog.Substate{ID: id, Name: name})
			continue
		}
		id := newSubstateID(vacancy, version, &ordinal, usedIDs)
		substates = append(substates, substatecatalog.Substate{ID: id, Name: name})
	}
	cat := substatecatalog.Catalog{Substates: substates}
	if err := substatecatalog.Validate(cat); err != nil {
		return substatecatalog.Catalog{}, err
	}
	return cat, nil
}

func newSubstateID(vacancy uuid.UUID, version string, ordinal *int, used map[string]bool) string {
	for {
		id := uuid.NewSHA1(vacancy, []byte(fmt.Sprintf("process-substate:%s:%d", version, *ordinal))).String()
		*ordinal++
		if !used[id] {
			used[id] = true
			return id
		}
	}
}

func buildSettings(def processtemplate.Definition, keyToID map[string]string, activeIDs map[string]bool, prev processtemplate.Settings, hidden map[string]processtemplate.ColumnSettings) processtemplate.Settings {
	out := processtemplate.Settings{
		SchemaVersion: 1,
		Columns:       make(map[string]processtemplate.ColumnSettings, len(def.Columns)),
		Client:        def.Client,
		Interview:     def.Interview,
	}
	out.Client.Portal = prev.Client.Portal

	for _, col := range def.Columns {
		id := keyToID[col.Key]
		cs := processtemplate.ColumnSettings{
			Purpose: col.Purpose, MaxDays: col.MaxDays,
			Advance: col.Advance, Notice: col.Notice, Interview: col.Interview,
		}
		if col.Approval != nil {
			cs.Approval = &processtemplate.Approval{Mode: col.Approval.Mode, Days: col.Approval.Days}
		}
		if col.OnNo != nil {
			cs.OnNo = &processtemplate.OnNo{To: keyToID[col.OnNo.To]}
		}

		carryHidden(&cs, hidden[id], activeIDs)
		if !baseKeys[col.Key] && cs.Purpose != nil && *cs.Purpose == "other" {
			if p, ok := prev.Columns[id]; ok && p.Purpose == nil {
				cs.Purpose = nil
			}
		}
		if cs != (processtemplate.ColumnSettings{}) {
			out.Columns[id] = cs
		}
	}
	return out
}

func carryHidden(cs *processtemplate.ColumnSettings, hidden processtemplate.ColumnSettings, activeIDs map[string]bool) {
	if cs.Advance == nil {
		cs.Advance = hidden.Advance
	}
	if cs.Notice == nil {
		cs.Notice = hidden.Notice
	}
	if cs.Approval == nil {
		cs.Approval = hidden.Approval
	}
	if cs.OnNo == nil && hidden.OnNo != nil && activeIDs[hidden.OnNo.To] {
		cs.OnNo = hidden.OnNo
	}
}

func buildChecklist(def processtemplate.Definition, keyToID map[string]string, prev checklist.Checklist) checklist.Checklist {
	reminderIDs := []string{}
	for _, col := range def.Columns {
		if col.Checklist {
			reminderIDs = append(reminderIDs, keyToID[col.Key])
		}
	}
	return checklist.Checklist{Criteria: prev.Criteria, ReminderStageIDs: reminderIDs}
}

func buildAutoSend(def processtemplate.Definition, keyToID map[string]string) []string {
	out := []string{}
	for _, col := range def.Columns {
		if col.Psychometric {
			out = append(out, keyToID[col.Key])
		}
	}
	return out
}
