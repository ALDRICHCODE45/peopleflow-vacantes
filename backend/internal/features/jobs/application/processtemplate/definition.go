// Package processtemplate owns what a process template keeps: its strict decoder, its limits and the two ready ones. No IO.
// Contract: docs/contracts/process-templates-v1.md §2.
package processtemplate

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"reflect"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/checklist"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftfields"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftinput"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/drafts"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/substatecatalog"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/domain/valueobjects"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

const (
	MaxTemplates = 50
	MaxBodyBytes = 1 << 18

	nameMax             = 60
	minColumns          = 5
	maxColumns          = minColumns + pipelineconfig.MaxCustomStages
	maxDays             = 60
	maxSteps            = substatecatalog.MaxSubstates
	minSpace            = 10
	maxSpace            = 400
	maxCandidates       = 999
	maxClientMessage    = 2000
	minMinutes          = 5
	maxMinutes          = 720
	maxInterviewMessage = 1000
)

type Field = httpjson.ValidationField

// Invalid is everything wrong with what somebody wrote, each problem with its path.
type Invalid struct{ Fields []Field }

func (*Invalid) Error() string { return "process template: validation failed" }

// OnNo says where a rejected candidate goes back to (column-questions-v1 §1), or the step where they stay (§4): one of the two.
// Absent when nothing happens to them. In a definition they are a key and a name; in a vacancy, ids.
type OnNo struct {
	To   string `json:"to,omitempty"`
	Step string `json:"step,omitempty"`
	Off  bool   `json:"off,omitempty"`
}

// Approval asks somebody of the team to say yes or no (column-questions-v1 §2). Only in internal_validation.
type Approval struct {
	Mode string `json:"mode"`
	Days int    `json:"days"`
	Off  bool   `json:"off,omitempty"`
}

// ColumnInterview is the interview that a column asks for (column-questions-v1 §3). Not in placement.
type ColumnInterview struct {
	With    string  `json:"with"`
	Minutes int     `json:"minutes"`
	Mode    string  `json:"mode"`
	Message *string `json:"message"`
}

// Column is named by a key and never by the id of a vacancy's column: each vacancy has its own ids (T1).
type Column struct {
	Key          string  `json:"key"`
	Name         string  `json:"name"`
	Purpose      *string `json:"purpose"`
	Checklist    bool    `json:"checklist"`
	Psychometric bool    `json:"psychometric"`
	MaxDays      *int    `json:"max_days"`
	// Absent when it does nothing by itself, so that a template without rules is written as before them.
	Advance   *Advance         `json:"advance,omitempty"`
	Notice    *Notice          `json:"notice,omitempty"`
	Approval  *Approval        `json:"approval,omitempty"`
	OnNo      *OnNo            `json:"on_no,omitempty"`
	Interview *ColumnInterview `json:"interview,omitempty"`
	// Needs are what somebody must have before leaving the column (process-locks-v1 K1). Absent when nothing is needed.
	Needs []string `json:"needs,omitempty"`
	// Asks is which process fields are required to enter or leave the column (process-fields-v1 F2).
	Asks *processfield.Asks `json:"asks,omitempty"`
	// Steps say where somebody is inside the column, in the order they are shown.
	Steps []string `json:"steps,omitempty"`
	// Space is how much more room there is on the map before the column.
	Space int `json:"space,omitempty"`
}

type Delivery struct {
	Candidates   int `json:"candidates"`
	BusinessDays int `json:"business_days"`
}

type Client struct {
	CV           bool    `json:"cv"`
	Requirements bool    `json:"requirements"`
	Days         int     `json:"days"`
	AutoAdvance  bool    `json:"auto_advance"`
	Message      *string `json:"message"`
	// Absent when it is the usual one, so that a template from before it is written the same.
	Portal *Portal `json:"portal,omitempty"`
}

type Interview struct {
	Minutes int     `json:"minutes"`
	Mode    string  `json:"mode"`
	Message *string `json:"message"`
}

type Definition struct {
	SchemaVersion int      `json:"schema_version"`
	Columns       []Column `json:"columns"`
	DeliveredIn   string   `json:"delivered_in"`
	// Substates are the steps of in_process in a definition from before they belonged to a column: read, and always written empty.
	Substates []string              `json:"substates"`
	Checklist []checklist.Criterion `json:"checklist"`
	Questions json.RawMessage       `json:"questions"`
	Delivery  *Delivery             `json:"delivery"`
	Client    Client                `json:"client"`
	Interview Interview             `json:"interview"`
	// Fields are what may be written of each person (process-fields-v1 F1). Absent when the template has none.
	Fields []processfield.Field `json:"fields,omitempty"`
}

const (
	first = "new"
	last  = "placement"
)

var (
	system        = []string{first, "screening", "screening_ok", "in_process", last}
	owned         = ownKeys()
	purposes      = []string{"internal_validation", "client_approval", "client_interview", "other"}
	modes         = []string{"video", "in_person", "phone"}
	interviewWith = []string{"recruiter", "client", "both"}
)

func ownKeys() []string {
	out := make([]string, pipelineconfig.MaxCustomStages)
	for i := range out {
		out[i] = fmt.Sprintf("own_%d", i+1)
	}
	return out
}

// Modern gives each column its steps in a definition stored from before (ST2).
func Modern(stored json.RawMessage) (json.RawMessage, error) {
	var d Definition
	if err := json.Unmarshal(stored, &d); err != nil {
		return nil, fmt.Errorf("decode stored definition: %w", err)
	}
	if len(d.Substates) == 0 {
		return stored, nil
	}
	d.adoptSteps()
	return json.Marshal(d)
}

// adoptSteps moves the list from before to the column that it was of. It says whether that column had steps already.
func (d *Definition) adoptSteps() bool {
	at := slices.IndexFunc(d.Columns, func(c Column) bool { return c.Key == "in_process" })
	if len(d.Substates) == 0 || at < 0 {
		return false
	}
	twice := len(d.Columns[at].Steps) > 0
	if !twice {
		d.Columns[at].Steps = d.Substates
	}
	d.Substates = []string{}
	return twice
}

type validator struct {
	fields []Field
	geo    checklist.Geo
	// err is a failure of the catalog of places, never of what was written.
	err error
}

func (v *validator) add(field, code string) {
	v.fields = append(v.fields, Field{Field: field, Code: code})
}

// Decode reads a definition that somebody wrote. Its problems come back as *Invalid; any other error is a failure of geo.
func Decode(body []byte, geo checklist.Geo) (Definition, error) {
	raw, err := draftjson.Decode(body)
	root, ok := raw.(map[string]any)
	// The database keeps documents without this character, that a form accepts.
	if err != nil || !ok || bytes.Contains(body, []byte(`\u0000`)) {
		return Definition{}, &Invalid{Fields: []Field{{Field: "definition", Code: "invalid"}}}
	}
	v := &validator{geo: geo}
	v.only(root, "", "schema_version", "columns", "delivered_in", "substates", "checklist", "questions", "delivery", "client", "interview", "fields")
	out := Definition{SchemaVersion: v.number(root, "", "schema_version", 1, 1)}
	// Before the columns, that ask for them.
	out.Fields = v.processFields(root)
	out.Columns = v.columns(root, out.Fields)
	out.DeliveredIn = v.oneOf(root, "", "delivered_in", nil)
	if out.DeliveredIn != "" && (out.DeliveredIn == first || !slices.ContainsFunc(out.Columns, func(c Column) bool { return c.Key == out.DeliveredIn })) {
		v.add("delivered_in", "invalid")
	}
	out.Substates = v.steps(root, "", "substates")
	if out.adoptSteps() {
		v.add("substates", "invalid")
	}
	steps := 0
	for i, c := range out.Columns {
		if steps += len(c.Steps); steps > maxSteps {
			v.add(fmt.Sprintf("columns[%d].steps", i), "too_long")
			break
		}
	}
	var questions []checklist.Question
	questions, out.Questions = v.questions(root)
	out.Checklist = v.checklist(root, questions)
	v.applicable(out.Columns, out.Questions)
	v.returnTargets(out.Columns)
	if raw, present := root["delivery"]; !present || raw != nil {
		if object, ok := v.object(root, "delivery", "candidates", "business_days"); ok {
			out.Delivery = &Delivery{Candidates: v.number(object, "delivery.", "candidates", 1, maxCandidates), BusinessDays: v.number(object, "delivery.", "business_days", 1, maxDays)}
		}
	}
	if object, ok := v.object(root, "client", "cv", "requirements", "days", "auto_advance", "message", "portal"); ok {
		out.Client = Client{CV: v.flag(object, "client.", "cv"), Requirements: v.flag(object, "client.", "requirements"), Days: v.number(object, "client.", "days", 1, maxDays),
			AutoAdvance: v.flag(object, "client.", "auto_advance"), Message: v.message(object, "client.", maxClientMessage)}
		if object["portal"] != nil {
			if shown, ok := v.object(prefixed(object, "client.", "portal"), "client.portal", "progress", "people", "agreements", "documents", "times"); ok {
				p := Portal{Progress: v.flag(shown, "client.portal.", "progress"), People: v.flag(shown, "client.portal.", "people"),
					Agreements: v.flag(shown, "client.portal.", "agreements"), Documents: v.flag(shown, "client.portal.", "documents"), Times: v.flag(shown, "client.portal.", "times")}
				if p.People && !p.Progress {
					v.add("client.portal.people", "invalid")
				}
				out.Client.Portal = &p
			}
		}
	}
	if object, ok := v.object(root, "interview", "minutes", "mode", "message"); ok {
		out.Interview = Interview{Minutes: v.number(object, "interview.", "minutes", minMinutes, maxMinutes), Mode: v.oneOf(object, "interview.", "mode", modes), Message: v.message(object, "interview.", maxInterviewMessage)}
	}
	if v.err != nil {
		return Definition{}, v.err
	}
	if len(v.fields) > 0 {
		return Definition{}, &Invalid{Fields: v.fields}
	}
	return out, nil
}

func (v *validator) columns(root map[string]any, fields []processfield.Field) []Column {
	items, ok := v.list(root, "columns")
	if !ok {
		return nil
	}
	if len(items) < minColumns || len(items) > maxColumns {
		v.add("columns", "invalid")
		return nil
	}
	// The way out of every board already has a name.
	out, keys, names := make([]Column, 0, len(items)), map[string]bool{}, map[string]bool{nameKey(pipelineconfig.Defaults(uuid.Nil).Exit.Name): true}
	for i, item := range items {
		path := fmt.Sprintf("columns[%d].", i)
		object, ok := item.(map[string]any)
		if !ok {
			v.add(strings.TrimSuffix(path, "."), "invalid")
			continue
		}
		v.only(object, path, "key", "name", "purpose", "checklist", "psychometric", "max_days", "advance", "notice", "approval", "on_no", "interview", "needs", "asks", "steps", "space")
		c := Column{Key: v.oneOf(object, path, "key", append(slices.Clone(system), owned...)), Name: v.boardName(object, path, "name"),
			Checklist: v.flag(object, path, "checklist"), Psychometric: v.flag(object, path, "psychometric")}
		if c.Key != "" && keys[c.Key] {
			v.add(path+"key", "duplicate")
		}
		if c.Name != "" && names[nameKey(c.Name)] {
			v.add(path+"name", "duplicate")
		}
		keys[c.Key], names[nameKey(c.Name)] = true, true
		if slices.Contains(owned, c.Key) {
			if purpose := v.oneOf(object, path, "purpose", purposes); purpose != "" {
				c.Purpose = &purpose
			}
		} else if object["purpose"] != nil {
			v.add(path+"purpose", "not_allowed")
		}
		if days, present := object["max_days"]; !present || days != nil {
			limit := v.number(object, path, "max_days", 1, maxDays)
			c.MaxDays = &limit
		}
		if c.Checklist && (c.Key == first || c.Key == last) {
			v.add(path+"checklist", "not_allowed")
		}
		if c.Psychometric && c.Key == last {
			v.add(path+"psychometric", "not_allowed")
		}
		if c.MaxDays != nil && c.Key == last {
			v.add(path+"max_days", "not_allowed")
		}
		if object["steps"] != nil {
			if c.Key == last {
				v.add(path+"steps", "not_allowed")
			} else if steps := v.steps(object, path, "steps"); len(steps) > 0 {
				c.Steps = steps
			}
		}
		if object["space"] != nil {
			if c.Key == first {
				v.add(path+"space", "not_allowed")
			} else {
				c.Space = v.number(object, path, "space", minSpace, maxSpace)
			}
		}
		v.automations(object, path, &c)
		if object["asks"] != nil {
			asks, problems := processfield.ReadAsks(object["asks"], path+"asks", c.Key, fields)
			v.say(problems)
			c.Asks = asks
		}
		if object["approval"] != nil {
			if c.Purpose == nil || *c.Purpose != "internal_validation" {
				v.add(path+"approval", "not_applicable")
			} else if approval, ok := v.object(prefixed(object, path, "approval"), path+"approval", "mode", "days"); ok {
				mode := v.oneOf(approval, path+"approval.", "mode", advances)
				days := v.number(approval, path+"approval.", "days", 1, maxDays)
				if mode != "" {
					c.Approval = &Approval{Mode: mode, Days: days}
				}
			}
		}
		if object["on_no"] != nil {
			if c.Purpose == nil || (*c.Purpose != "client_approval" && (*c.Purpose != "internal_validation" || c.Approval == nil)) {
				v.add(path+"on_no", "invalid")
			} else if onno, ok := v.object(prefixed(object, path, "on_no"), path+"on_no", "to", "step"); ok {
				_, stays := onno["step"]
				if _, returns := onno["to"]; stays && (returns || *c.Purpose != "client_approval") {
					v.add(path+"on_no", "invalid")
				} else if stays {
					if step := v.oneOf(onno, path+"on_no.", "step", append([]string{}, c.Steps...)); step != "" {
						c.OnNo = &OnNo{Step: step}
					}
				} else if to := v.oneOf(onno, path+"on_no.", "to", nil); to != "" {
					c.OnNo = &OnNo{To: to}
				}
			}
		}
		if object["interview"] != nil {
			if c.Key == last {
				v.add(path+"interview", "not_applicable")
			} else if iw, ok := v.object(prefixed(object, path, "interview"), path+"interview", "with", "minutes", "mode", "message"); ok {
				with := v.oneOf(iw, path+"interview.", "with", interviewWith)
				minutes := v.number(iw, path+"interview.", "minutes", minMinutes, maxMinutes)
				mode := v.oneOf(iw, path+"interview.", "mode", modes)
				msg := v.message(iw, path+"interview.", maxInterviewMessage)
				if with != "" && mode != "" {
					c.Interview = &ColumnInterview{With: with, Minutes: minutes, Mode: mode, Message: msg}
				}
			}
		}
		if object["needs"] != nil {
			c.Needs = v.needs(object, path, &c)
		}
		out = append(out, c)
	}
	if len(out) == len(items) && (out[0].Key != first || out[len(out)-1].Key != last || slices.ContainsFunc(system, func(key string) bool { return !keys[key] })) {
		v.add("columns", "invalid")
	}
	return out
}

// steps are names in order, each one once.
func (v *validator) steps(object map[string]any, path, name string) []string {
	items, ok := v.list(prefixed(object, path, name), path+name)
	if !ok {
		return nil
	}
	if len(items) > maxSteps {
		v.add(path+name, "too_long")
		return nil
	}
	out, seen := make([]string, 0, len(items)), map[string]bool{}
	for i, item := range items {
		path := fmt.Sprintf("%s%s[%d]", path, name, i)
		name := v.boardName(map[string]any{path: item}, "", path)
		if name != "" && seen[nameKey(name)] {
			v.add(path, "duplicate")
		}
		seen[nameKey(name)] = true
		out = append(out, name)
	}
	return out
}

// questions are those of the form of a vacancy, with its rules and its shape.
func (v *validator) questions(root map[string]any) ([]checklist.Question, json.RawMessage) {
	if _, ok := v.list(root, "questions"); !ok {
		return nil, nil
	}
	valid, err := draftfields.ValidateScreeningQuestionsV2(root["questions"])
	if err != nil {
		v.add("questions", "invalid")
		return nil, nil
	}
	written, err := json.Marshal(draftinput.ScreeningQuestionsWire(valid))
	if err != nil {
		v.err = fmt.Errorf("encode template questions: %w", err)
		return nil, nil
	}
	var out []checklist.Question
	for _, q := range valid {
		if len(q.Options) == 0 {
			continue
		}
		options := make([]string, len(q.Options))
		for i, option := range q.Options {
			options[i] = option.ID
		}
		out = append(out, checklist.Question{ID: q.ID, Options: options})
	}
	return out, written
}

func (v *validator) checklist(root map[string]any, questions []checklist.Question) []checklist.Criterion {
	items, ok := v.list(root, "checklist")
	if !ok {
		return nil
	}
	body, err := json.Marshal(map[string]any{"criteria": items, "reminder_stage_ids": []any{}})
	if err != nil {
		v.add("checklist", "invalid")
		return nil
	}
	out, err := checklist.Replace(body, checklist.Rules{Questions: questions, Geo: v.geo})
	var invalid *checklist.Invalid
	switch {
	case errors.As(err, &invalid):
		for _, f := range invalid.Fields {
			v.add(strings.Replace(f.Field, "criteria", "checklist", 1), f.Code)
		}
	case errors.Is(err, drafts.ErrInvalidRequest), errors.Is(err, drafts.ErrPayloadTooLarge):
		v.add("checklist", "invalid")
	case err != nil:
		v.err = err
	}
	return out.Criteria
}

func (v *validator) only(object map[string]any, path string, allowed ...string) {
	for _, name := range slices.Sorted(maps.Keys(object)) {
		if !slices.Contains(allowed, name) {
			v.add(path+name, "not_allowed")
		}
	}
}

func (v *validator) object(root map[string]any, name string, allowed ...string) (map[string]any, bool) {
	raw, present := root[name]
	object, ok := raw.(map[string]any)
	if !present {
		v.add(name, "required")
	} else if !ok {
		v.add(name, "invalid")
	} else {
		v.only(object, name+".", allowed...)
	}
	return object, ok
}

func (v *validator) list(root map[string]any, name string) ([]any, bool) {
	raw, present := root[name]
	items, ok := raw.([]any)
	if !present {
		v.add(name, "required")
	} else if !ok {
		v.add(name, "invalid")
	}
	return items, ok
}

// number answers something within its limits even when what came is not, so that nothing after it has to ask.
func (v *validator) number(object map[string]any, path, name string, low, high int) int {
	raw, present := object[name]
	if !present {
		v.add(path+name, "required")
		return low
	}
	n, ok := integer(raw)
	if !ok || n < int64(low) || n > int64(high) {
		v.add(path+name, "invalid")
		return low
	}
	return int(n)
}

func integer(raw any) (int64, bool) {
	switch n := raw.(type) {
	case int64:
		return n, true
	case json.Number:
		value, err := n.Int64()
		return value, err == nil
	default:
		return 0, false
	}
}

func (v *validator) flag(object map[string]any, path, name string) bool {
	raw, present := object[name]
	value, ok := raw.(bool)
	if !present {
		v.add(path+name, "required")
	} else if !ok {
		v.add(path+name, "invalid")
	}
	return value
}

// oneOf without a list takes any text.
func (v *validator) oneOf(object map[string]any, path, name string, allowed []string) string {
	raw, present := object[name]
	value, ok := raw.(string)
	if !present {
		v.add(path+name, "required")
		return ""
	}
	if !ok || value == "" || allowed != nil && !slices.Contains(allowed, value) {
		v.add(path+name, "invalid")
		return ""
	}
	return value
}

func (v *validator) text(object map[string]any, path, name string, limit int) string {
	raw, present := object[name]
	value, ok := raw.(string)
	value = strings.TrimSpace(norm.NFC.String(value))
	switch {
	case !present, ok && value == "":
		v.add(path+name, "required")
	case !ok, !utf8.ValidString(value), strings.ContainsFunc(value, unicode.IsControl):
		v.add(path+name, "invalid")
	case utf8.RuneCountInString(value) > limit:
		v.add(path+name, "too_long")
	default:
		return value
	}
	return ""
}

// boardName is the name of a column or a substate, with the rule of the board: one that it would refuse, or write another
// way, would keep a vacancy from being created.
func (v *validator) boardName(object map[string]any, path, name string) string {
	raw, present := object[name]
	text, ok := raw.(string)
	value, err := valueobjects.NewRequesterName(text)
	switch {
	case !present, errors.Is(err, valueobjects.ErrRequesterNameEmpty) && ok:
		v.add(path+name, "required")
	case errors.Is(err, valueobjects.ErrRequesterNameTooLong), utf8.RuneCountInString(value.Value()) > pipelineconfig.NameMaxLength:
		v.add(path+name, "too_long")
	case !ok, err != nil:
		v.add(path+name, "invalid")
	default:
		return value.Value()
	}
	return ""
}

func nameKey(name string) string {
	value, _ := valueobjects.NewRequesterName(name)
	return value.Key()
}

// message may be null, and may have several lines. An empty one is none.
func (v *validator) message(object map[string]any, path string, limit int) *string {
	raw, present := object["message"]
	if !present {
		v.add(path+"message", "required")
		return nil
	}
	if raw == nil {
		return nil
	}
	value, ok := raw.(string)
	value = strings.TrimSpace(norm.NFC.String(strings.ReplaceAll(value, "\r\n", "\n")))
	switch {
	case !ok, !utf8.ValidString(value), strings.ContainsFunc(value, func(r rune) bool { return unicode.IsControl(r) && r != '\n' && r != '\t' }):
		v.add(path+"message", "invalid")
		return nil
	case utf8.RuneCountInString(value) > limit:
		v.add(path+"message", "too_long")
		return nil
	case value == "":
		return nil
	}
	return &value
}

// Name is the name of a template, clean, or what is wrong with it.
func Name(raw string) (string, error) {
	v := &validator{}
	name := v.text(map[string]any{"name": raw}, "", "name", nameMax)
	if len(v.fields) > 0 {
		return "", &Invalid{Fields: v.fields}
	}
	return name, nil
}

// Same compares two stored definitions: the database reorders the keys of a document.
func Same(a, b []byte) bool {
	var left, right any
	return json.Unmarshal(a, &left) == nil && json.Unmarshal(b, &right) == nil && reflect.DeepEqual(left, right)
}

// ReadyTemplate is one that every company has without configuring anything (T6).
type ReadyTemplate struct {
	Origin, Name string
	Definition   Definition
}

// returnTargets refuses an on_no.to that points to itself, to a later column, or to one that is not there.
func (v *validator) returnTargets(columns []Column) {
	keys := map[string]int{}
	for i, c := range columns {
		keys[c.Key] = i
	}
	for i, c := range columns {
		if c.OnNo == nil || c.OnNo.Step != "" {
			continue
		}
		pos, exists := keys[c.OnNo.To]
		if !exists || pos >= i {
			v.add(fmt.Sprintf("columns[%d].on_no.to", i), "invalid")
		}
	}
}

// needs are what somebody must have to leave the column (process-locks-v1 K1). Hiring may ask for them too, so the next
// column may be Placement.
func (v *validator) needs(object map[string]any, path string, c *Column) []string {
	items, ok := v.list(prefixed(object, path, "needs"), path+"needs")
	if !ok || len(items) == 0 {
		return nil
	}
	if c.Key == last {
		v.add(path+"needs", "not_applicable")
		return nil
	}
	out := make([]string, 0, len(items))
	for i, item := range items {
		kind, _ := item.(string)
		at := fmt.Sprintf("%sneeds[%d]", path, i)
		switch {
		case !stageneeds.Valid(kind), slices.Contains(out, kind):
			v.add(at, "invalid")
		case !needApplies(c, kind):
			v.add(at, "not_applicable")
		default:
			out = append(out, kind)
		}
	}
	return out
}

// needApplies is whether a column has what the need checks.
func needApplies(c *Column, kind string) bool {
	purpose := ""
	if c.Purpose != nil {
		purpose = *c.Purpose
	}
	switch kind {
	case stageneeds.ChecklistDone, stageneeds.ChecklistAnswered:
		return c.Checklist
	case stageneeds.TestFinished:
		return c.Psychometric
	case stageneeds.InterviewDone:
		return purpose == "client_interview" || c.Interview != nil
	case stageneeds.TeamApproved:
		return purpose == "internal_validation" && c.Approval != nil
	case stageneeds.ClientApproved:
		return purpose == "client_approval"
	}
	return false
}

func (v *validator) processFields(root map[string]any) []processfield.Field {
	if root["fields"] == nil {
		return nil
	}
	out, problems := processfield.Read(root["fields"], "fields")
	v.say(problems)
	return out
}

func (v *validator) say(problems []processfield.Problem) {
	for _, one := range problems {
		v.add(one.Field, one.Code)
	}
}

// Ready are «Directo», which is what a vacancy has today, and the one of an agency whose client decides.
func Ready() []ReadyTemplate {
	columns := func(own ...Column) []Column {
		out := []Column{{Key: first, Name: "Nuevos"}, {Key: "screening", Name: "Screening"}, {Key: "screening_ok", Name: "Screening OK"}}
		return append(append(out, own...), Column{Key: "in_process", Name: "En proceso"}, Column{Key: last, Name: "Placement"})
	}
	ownColumn := func(key, name, purpose string) Column { return Column{Key: key, Name: name, Purpose: &purpose} }
	direct := Definition{SchemaVersion: 1, Columns: columns(), DeliveredIn: "in_process", Substates: []string{}, Checklist: []checklist.Criterion{}, Questions: json.RawMessage("[]"),
		Client: Client{CV: true, Requirements: true, Days: 7, AutoAdvance: true}, Interview: Interview{Minutes: 45, Mode: "video"}}
	approval := direct
	approval.Columns = columns(ownColumn("own_1", "Validación interna", "internal_validation"), ownColumn("own_2", "Visto bueno del cliente", "client_approval"), ownColumn("own_3", "Entrevista con el cliente", "client_interview"))
	approval.DeliveredIn = "own_2"
	approval.Columns[len(approval.Columns)-2].Steps = []string{"Oferta", "Fecha de ingreso", "Primer día"}
	approval.Delivery, approval.Client.Days = &Delivery{Candidates: 3, BusinessDays: 5}, 3
	return []ReadyTemplate{{"direct", "Directo", direct}, {"client_approval", "Con visto bueno del cliente", approval}}
}
