package processtemplate

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
)

// What a column does by itself (automations-v1 §2, §3).

const (
	WhenAnswersWanted  = "answers_wanted"
	WhenChecklistDone  = "checklist_done"
	WhenTestFinished   = "test_finished"
	WhenInterviewDone  = "interview_done"
	WhenClientApproved = "client_approved"
	WhenClientRejected = "client_rejected"
	WhenTeamApproved   = "team_approved"
	WhenTeamRejected   = "team_rejected"

	ModeAuto    = "auto"
	ModePropose = "propose"

	KindAdvance  = "advance"
	KindNotice   = "notice"
	KindReturn   = "return"
	KindApproval = "approval"

	maxNotice = 120
)

var (
	// ErrNoAutomation is a rule that the vacancy does not have: here they are only adjusted (A10).
	ErrNoAutomation = errors.New("vacancy automation not found")
	// ErrSettingsChanged is somebody else having changed the settings of the vacancy first.
	ErrSettingsChanged = errors.New("vacancy settings changed")

	// The client's yes is not one of them: it is Client.AutoAdvance (A9).
	whens      = []string{WhenAnswersWanted, WhenChecklistDone, WhenTestFinished, WhenInterviewDone}
	advances   = []string{ModeAuto, ModePropose}
	recipients = []string{"responsible", "team"}
)

// Advance is what makes somebody leave a column by itself. Off is only of a vacancy, that turns off the one it received.
type Advance struct {
	When string `json:"when"`
	Mode string `json:"mode"`
	Off  bool   `json:"off,omitempty"`
}

// Notice is whom a column tells when somebody arrives, and what they have to do.
type Notice struct {
	To   string `json:"to"`
	Text string `json:"text"`
	Off  bool   `json:"off,omitempty"`
}

func (v *validator) automations(object map[string]any, path string, c *Column) {
	if object["advance"] != nil {
		if advance, ok := v.object(prefixed(object, path, "advance"), path+"advance", "when", "mode"); ok {
			c.Advance = &Advance{When: v.oneOf(advance, path+"advance.", "when", whens), Mode: v.oneOf(advance, path+"advance.", "mode", advances)}
		}
	}
	if object["notice"] != nil {
		if notice, ok := v.object(prefixed(object, path, "notice"), path+"notice", "to", "text"); ok {
			c.Notice = &Notice{To: v.oneOf(notice, path+"notice.", "to", recipients), Text: v.text(notice, path+"notice.", "text", maxNotice)}
		}
		if c.Key == first {
			v.add(path+"notice", "not_applicable")
		}
	}
}

// prefixed lets a nested object say its problems with its whole path.
func prefixed(object map[string]any, path, name string) map[string]any {
	return map[string]any{path + name: object[name]}
}

// applicable refuses the rules that would wait for something that never comes, once every column is known.
func (v *validator) applicable(columns []Column, questions json.RawMessage) {
	wanted := hasWanted(questions)
	for i, c := range columns {
		if c.Advance != nil && c.Advance.When != "" && !applies(columns, i, c.Advance.When, wanted) {
			v.add(fmt.Sprintf("columns[%d].advance", i), "not_applicable")
		}
		// What moves whoever waits for an approval is its answer: another rule would go before it.
		if c.Approval != nil && c.Advance != nil {
			v.add(fmt.Sprintf("columns[%d].advance", i), "not_applicable")
		}
		if c.Approval != nil && i+1 < len(columns) && columns[i+1].Key == last && c.Approval.Mode == ModeAuto {
			v.add(fmt.Sprintf("columns[%d].approval", i), "not_applicable")
		}
	}
}

// applies is whether the column has what the rule waits for, and somewhere to go that is not Placement (A6).
func applies(columns []Column, i int, when string, wanted bool) bool {
	c, purpose := columns[i], ""
	if c.Purpose != nil {
		purpose = *c.Purpose
	}
	if i+1 >= len(columns) || columns[i+1].Key == last {
		return false
	}
	switch when {
	case WhenAnswersWanted:
		return c.Key == first && wanted
	case WhenChecklistDone:
		return c.Checklist
	case WhenTestFinished:
		return c.Psychometric
	case WhenInterviewDone:
		return purpose == "client_interview" || c.Interview != nil
	case WhenClientApproved:
		return purpose == "client_approval"
	}
	return false
}

// hasWanted is whether some question has an answer that is the wanted one.
func hasWanted(questions json.RawMessage) bool {
	var out []struct {
		Wanted string `json:"correct_option_id"`
	}
	return json.Unmarshal(questions, &out) == nil && slices.ContainsFunc(out, func(q struct {
		Wanted string `json:"correct_option_id"`
	}) bool {
		return q.Wanted != ""
	})
}

// Automation is one of those that a vacancy has. Applies is false when what it waits for is no longer there.
type Automation struct {
	StageID   string  `json:"stage_id"`
	StageName string  `json:"stage_name"`
	NextName  *string `json:"next_name"`
	Kind      string  `json:"kind"`
	When      *string `json:"when"`
	Mode      *string `json:"mode"`
	To        *string `json:"to"`
	Text      *string `json:"text"`
	Enabled   bool    `json:"enabled"`
	Applies   bool    `json:"applies"`
}

// Automations are those of a vacancy, in the order of its board.
func Automations(v Vacancy) []Automation {
	columns, wanted, out := columnsOf(v), hasWanted(v.Questions), []Automation{}
	for i, stage := range v.Pipeline.Stages {
		settings := v.Settings.Columns[stage.ID]
		purpose := ""
		if columns[i].Purpose != nil {
			purpose = *columns[i].Purpose
		}

		// Approval (column-questions-v1 §2.1): kind "approval", when "team_approved", with mode.
		if ap := settings.Approval; ap != nil {
			when := WhenTeamApproved
			one := Automation{StageID: stage.ID, StageName: stage.Name, Kind: KindApproval, When: &when, Mode: &ap.Mode, Enabled: !ap.Off, Applies: i+1 < len(columns)}
			if one.Applies {
				one.NextName = &columns[i+1].Name
				// Before Placement a yes only proposes it: hiring is always somebody's decision.
				if columns[i+1].Key == last {
					mode := ModePropose
					one.Mode = &mode
				}
			}
			out = append(out, one)
		}

		advance := settings.Advance
		if purpose == "client_approval" {
			advance = &Advance{When: WhenClientApproved, Mode: ModePropose}
			if v.Settings.Client.AutoAdvance {
				advance.Mode = ModeAuto
			}
		}
		if advance != nil {
			one := Automation{StageID: stage.ID, StageName: stage.Name, Kind: KindAdvance, When: &advance.When, Mode: &advance.Mode, Enabled: !advance.Off, Applies: applies(columns, i, advance.When, wanted) && (advance.When != WhenChecklistDone || v.Checklist.AsksSomething())}
			if i+1 < len(columns) {
				one.NextName = &columns[i+1].Name
			}
			out = append(out, one)
		}

		if back := settings.OnNo; back != nil {
			when := WhenClientRejected
			if purpose == "internal_validation" && settings.Approval != nil {
				when = WhenTeamRejected
			}
			one := Automation{StageID: stage.ID, StageName: stage.Name, Kind: KindReturn, When: &when, Enabled: !back.Off}
			// The column may have been taken away, or put after this one.
			if at := slices.IndexFunc(v.Pipeline.Stages[:i], func(s pipelineconfig.Stage) bool { return s.ID == back.To }); at >= 0 {
				one.Applies, one.NextName = true, &columns[at].Name
			}
			// Whoever stays goes to no column.
			one.Applies = one.Applies || slices.ContainsFunc(v.Substates.Of(stage.ID), func(step substatecatalog.Substate) bool { return step.ID == back.Step })
			out = append(out, one)
		}
		if notice := settings.Notice; notice != nil {
			out = append(out, Automation{StageID: stage.ID, StageName: stage.Name, Kind: KindNotice, To: &notice.To, Text: &notice.Text, Enabled: !notice.Off, Applies: true})
		}
	}
	return out
}

// Adjust turns one of a vacancy on or off, or changes its mode. It never adds one (A10).
func (s Settings) Adjust(stage, kind string, enabled bool, mode string) (Settings, error) {
	column := s.Columns[stage]
	switch {
	case kind == KindAdvance && column.Purpose != nil && *column.Purpose == "client_approval":
		// Off and «Te lo propone» are the same here: the inbox asks.
		s.Client.AutoAdvance = enabled && mode != ModePropose
		return s, nil
	case kind == KindApproval && column.Approval != nil:
		next := *column.Approval
		next.Off = !enabled
		if mode != "" {
			next.Mode = mode
		}
		column.Approval = &next
	case kind == KindReturn && column.OnNo != nil:
		if mode != "" {
			return s, ErrNoAutomation
		}
		next := *column.OnNo
		next.Off = !enabled
		column.OnNo = &next
	case kind == KindAdvance && column.Advance != nil:
		next := *column.Advance
		next.Off = !enabled
		if mode != "" {
			next.Mode = mode
		}
		column.Advance = &next
	case kind == KindNotice && column.Notice != nil:
		next := *column.Notice
		next.Off = !enabled
		column.Notice = &next
	default:
		return s, ErrNoAutomation
	}
	columns := make(map[string]ColumnSettings, len(s.Columns))
	for id, other := range s.Columns {
		columns[id] = other
	}
	columns[stage], s.Columns = column, columns
	return s, nil
}

// Modes says whether a mode may be asked for. Empty keeps the one it has.
func Modes(mode string) bool { return mode == "" || slices.Contains(advances, mode) }
