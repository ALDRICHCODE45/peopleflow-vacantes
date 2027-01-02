package processtemplate

import (
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/google/uuid"
)

var (
	// ErrNotAvailable is a template of somebody else, archived, or that never was.
	ErrNotAvailable = errors.New("process template not available")
	// ErrPublished: the way of working of a vacancy is chosen while it is a draft.
	ErrPublished = errors.New("vacancy already published")
)

// Portal is what the client sees of a vacancy (client-portal-v1 §2). A vacancy from before has none, and shows nothing new.
// People needs Progress.
type Portal struct {
	Progress   bool `json:"progress"`
	People     bool `json:"people"`
	Agreements bool `json:"agreements"`
	Documents  bool `json:"documents"`
	Times      bool `json:"times"`
}

// DefaultPortal is what a template that says nothing about it means.
func DefaultPortal() Portal {
	return Portal{Progress: true, Agreements: true, Documents: true}
}

// Settings is what a vacancy keeps of how it is worked and had no place before (T4). Columns go by the id of the vacancy's
// column; one without anything to say is not there.
type Settings struct {
	SchemaVersion int                       `json:"schema_version"`
	Columns       map[string]ColumnSettings `json:"columns"`
	Client        Client                    `json:"client"`
	Interview     Interview                 `json:"interview"`
	Fields        []processfield.Field      `json:"fields,omitempty"`
}

type ColumnSettings struct {
	Purpose   *string            `json:"purpose"`
	MaxDays   *int               `json:"max_days"`
	Advance   *Advance           `json:"advance,omitempty"`
	Notice    *Notice            `json:"notice,omitempty"`
	Approval  *Approval          `json:"approval,omitempty"`
	OnNo      *OnNo              `json:"on_no,omitempty"`
	Interview *ColumnInterview   `json:"interview,omitempty"`
	Needs     []string           `json:"needs,omitempty"`
	Asks      *processfield.Asks `json:"asks,omitempty"`
	Space     int                `json:"space,omitempty"`
}

// DefaultSettings are those of a vacancy that never had a template.
func DefaultSettings() Settings {
	direct := Ready()[0].Definition
	return Settings{SchemaVersion: 1, Columns: map[string]ColumnSettings{}, Client: direct.Client, Interview: direct.Interview}
}

// Remap moves the settings to other columns: those of a replacement. A column that is not there any more is dropped.
func (s Settings) Remap(ids map[string]string) Settings {
	columns := make(map[string]ColumnSettings, len(s.Columns))
	for from, column := range s.Columns {
		if to, ok := ids[from]; ok {
			// A step keeps its id in the copy of its catalog.
			if column.OnNo != nil && column.OnNo.Step == "" {
				if newTo, ok := ids[column.OnNo.To]; ok {
					column.OnNo = &OnNo{To: newTo, Off: column.OnNo.Off}
				} else {
					column.OnNo = nil
				}
			}
			columns[to] = column
		}
	}
	s.Columns = columns
	// Fields have their own ids that stay across copies.
	return s
}

// Copy is a definition as the configuration of one vacancy.
type Copy struct {
	Pipeline  pipelineconfig.Configuration
	Substates substatecatalog.Catalog
	Checklist checklist.Checklist
	// AutoSend are the columns that send the psychometric test.
	AutoSend []string
	Delivery *Delivery
	Cutoff   string
	Settings Settings
}

// ColumnID is the id that a column of the template has in a vacancy, always the same.
func ColumnID(vacancy uuid.UUID, key string) string {
	return uuid.NewSHA1(vacancy, []byte("template:"+key)).String()
}

// For makes the copy for a vacancy. questions are the ids in its form: a criterion about any other is left out (T8).
func (d Definition) For(vacancy uuid.UUID, questions []string) Copy {
	defaults := pipelineconfig.Defaults(vacancy)
	system := make(map[string]string, len(defaults.Stages))
	for _, stage := range defaults.Stages {
		system[stage.Kind] = stage.ID
	}
	client := d.Client
	if client.Portal == nil {
		portal := DefaultPortal()
		client.Portal = &portal
	}
	out := Copy{
		Pipeline:  pipelineconfig.Configuration{SchemaVersion: 2, Exit: defaults.Exit, Retired: []pipelineconfig.RetiredStage{}},
		Substates: substatecatalog.Empty(), Checklist: checklist.Empty(), AutoSend: []string{}, Delivery: d.Delivery,
		Settings: Settings{SchemaVersion: 1, Columns: map[string]ColumnSettings{}, Client: client, Interview: d.Interview, Fields: d.Fields},
	}
	keyToID := make(map[string]string, len(d.Columns))
	for _, c := range d.Columns {
		id, kind := system[c.Key], c.Key
		if id == "" {
			id, kind = ColumnID(vacancy, c.Key), "custom"
		}
		keyToID[c.Key] = id
		out.Pipeline.Stages = append(out.Pipeline.Stages, pipelineconfig.Stage{ID: id, Kind: kind, Name: c.Name})
		if c.Key == d.DeliveredIn {
			out.Cutoff = id
		}
		if c.Checklist {
			out.Checklist.ReminderStageIDs = append(out.Checklist.ReminderStageIDs, id)
		}
		if c.Psychometric {
			out.AutoSend = append(out.AutoSend, id)
		}
		steps := make(map[string]string, len(c.Steps))
		for _, name := range c.Steps {
			steps[name] = stepID(vacancy, c.Key, name)
			out.Substates.Substates = append(out.Substates.Substates, substatecatalog.Substate{ID: steps[name], Name: name, StageID: id})
		}
		var onno *OnNo
		if c.OnNo != nil && c.OnNo.Step != "" {
			onno = &OnNo{Step: steps[c.OnNo.Step]}
		} else if c.OnNo != nil {
			if target, ok := keyToID[c.OnNo.To]; ok {
				onno = &OnNo{To: target}
			}
		}
		var approval *Approval
		if c.Approval != nil {
			a := *c.Approval
			approval = &a
		}
		if c.Purpose != nil || c.MaxDays != nil || c.Advance != nil || c.Notice != nil || approval != nil || onno != nil || c.Interview != nil || len(c.Needs) > 0 || !c.Asks.Empty() || c.Space != 0 {
			out.Settings.Columns[id] = ColumnSettings{Purpose: c.Purpose, MaxDays: c.MaxDays, Advance: c.Advance, Notice: c.Notice, Approval: approval, OnNo: onno, Interview: c.Interview, Needs: c.Needs, Asks: c.Asks, Space: c.Space}
		}
	}
	for _, c := range d.Checklist {
		if about := asked(c); about == "" || slices.ContainsFunc(questions, func(id string) bool { return strings.EqualFold(id, about) }) {
			out.Checklist.Criteria = append(out.Checklist.Criteria, c)
		}
	}
	return out
}

// stepID names a step by its column. Those of in_process are called as before steps had one.
func stepID(vacancy uuid.UUID, column, name string) string {
	seed := "template-substate:" + name
	if column != "in_process" {
		seed = "template-step:" + column + ":" + name
	}
	return uuid.NewSHA1(vacancy, []byte(seed)).String()
}

// asked is the question a criterion is about, if it is about one.
func asked(c checklist.Criterion) string {
	if c.Kind != "screening_answer" {
		return ""
	}
	var params struct {
		Question string `json:"question_id"`
	}
	_ = json.Unmarshal(c.Params, &params)
	return params.Question
}

// Vacancy is the configuration of one, to make a template of it.
type Vacancy struct {
	Pipeline     pipelineconfig.Configuration
	Substates    substatecatalog.Catalog
	Checklist    checklist.Checklist
	Questions    json.RawMessage
	AutoSend     []string
	Cutoff       *string
	Candidates   *int
	BusinessDays int
	Settings     Settings
}

// From is the way back: how a vacancy is worked, without anything of its position (T9).
func From(v Vacancy) Definition {
	client := v.Settings.Client
	if client.Portal != nil && *client.Portal == DefaultPortal() {
		client.Portal = nil
	}
	out := Definition{SchemaVersion: 1, DeliveredIn: "in_process", Substates: []string{}, Checklist: v.Checklist.Criteria, Questions: v.Questions, Client: client, Interview: v.Settings.Interview, Fields: v.Settings.Fields}
	out.Columns = columnsOf(v)
	wanted := hasWanted(v.Questions)
	for i, stage := range v.Pipeline.Stages {
		if v.Cutoff != nil && *v.Cutoff == stage.ID && stage.Kind != first {
			out.DeliveredIn = out.Columns[i].Key
		}
		// What is off here, or waits for what this vacancy no longer has, is not how it is worked.
		settings := v.Settings.Columns[stage.ID]
		if a := settings.Advance; a != nil && !a.Off && applies(out.Columns, i, a.When, wanted) {
			out.Columns[i].Advance = a
		}
		if n := settings.Notice; n != nil && !n.Off && stage.Kind != first {
			out.Columns[i].Notice = n
		}
		if ap := settings.Approval; ap != nil && !ap.Off {
			out.Columns[i].Approval = &Approval{Mode: ap.Mode, Days: ap.Days}
		}
		// The way back of an approval that is off means nothing without it.
		for _, step := range v.Substates.Of(stage.ID) {
			out.Columns[i].Steps = append(out.Columns[i].Steps, step.Name)
			if onno := settings.OnNo; onno != nil && !onno.Off && onno.Step == step.ID {
				out.Columns[i].OnNo = &OnNo{Step: step.Name}
			}
		}
		if onno := settings.OnNo; onno != nil && !onno.Off && (settings.Approval == nil || !settings.Approval.Off) {
			for j, s := range v.Pipeline.Stages {
				if s.ID == onno.To && j < i {
					out.Columns[i].OnNo = &OnNo{To: out.Columns[j].Key}
					break
				}
			}
		}
		out.Columns[i].Needs = slices.DeleteFunc(slices.Clone(settings.Needs), func(kind string) bool { return !needApplies(&out.Columns[i], kind) })
		out.Columns[i].Asks = settings.Asks
	}
	if v.Candidates != nil {
		out.Delivery = &Delivery{Candidates: *v.Candidates, BusinessDays: min(max(v.BusinessDays, 1), maxDays)}
	}
	return out
}

// ColumnIDs says which column of a vacancy each key of its definition is. The own ones are numbered by their order.
func ColumnIDs(pipeline pipelineconfig.Configuration) map[string]string {
	ids, mine := make(map[string]string, len(pipeline.Stages)), 0
	for _, stage := range pipeline.Stages {
		key := stage.Kind
		if key == "custom" {
			key = owned[mine]
			mine++
		}
		ids[key] = stage.ID
	}
	return ids
}

// columnsOf are the columns of a vacancy as those of a template, without what they do by themselves.
func columnsOf(v Vacancy) []Column {
	out, mine := make([]Column, 0, len(v.Pipeline.Stages)), 0
	for _, stage := range v.Pipeline.Stages {
		settings := v.Settings.Columns[stage.ID]
		c := Column{Key: stage.Kind, Name: stage.Name, MaxDays: settings.MaxDays, Space: settings.Space, Interview: settings.Interview, Psychometric: stage.Kind != last && slices.Contains(v.AutoSend, stage.ID),
			Checklist: stage.Kind != first && stage.Kind != last && slices.Contains(v.Checklist.ReminderStageIDs, stage.ID)}
		if stage.Kind == "custom" {
			c.Key, c.Purpose = owned[mine], settings.Purpose
			mine++
			if c.Purpose == nil {
				other := "other"
				c.Purpose = &other
			}
		}
		out = append(out, c)
	}
	return out
}
