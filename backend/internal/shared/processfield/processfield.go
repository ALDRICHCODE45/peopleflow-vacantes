// Package processfield is what each company wants to know of a person in its process, with its own names
// (docs/contracts/process-fields-v1.md): the fields, and the columns that ask for them.
package processfield

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

const (
	MaxFields            = 40
	maxName              = 60
	minOptions           = 2
	maxOptions           = 20
	firstKey, lastKey    = "new", "placement"
	Money, Choice, File  = "money", "choice", "file"
	Text, Number, Date   = "text", "number", "date"
	YesNo, Link          = "yes_no", "link"
	required, invalid    = "required", "invalid"
	duplicate, forbidden = "duplicate", "not_applicable"
)

var (
	types      = []string{Text, Number, Money, Date, YesNo, Choice, File, Link}
	currencies = []string{"MXN", "USD"}
	formats    = []string{"pdf", "word", "image"}
	// What only one type has.
	own = map[string]string{"currency": Money, "options": Choice, "formats": File}
)

// Field is one thing that may be written of each person. Its id is the same in the template and in each vacancy.
type Field struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Type     string   `json:"type"`
	Currency string   `json:"currency,omitempty"`
	Options  []Option `json:"options,omitempty"`
	Formats  []string `json:"formats,omitempty"`
}

type Option struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// Asks are the fields a column asks for: to come in, and to go on.
type Asks struct {
	Enter []string `json:"enter"`
	Leave []string `json:"leave"`
}

// Empty is the same as not asking: it is never kept.
func (a *Asks) Empty() bool { return a == nil || len(a.Enter) == 0 && len(a.Leave) == 0 }

// Problem is where something is wrong, and what.
type Problem struct{ Field, Code string }

type reader struct{ problems []Problem }

func (r *reader) add(at, code string) { r.problems = append(r.problems, Problem{at, code}) }

// Read reads the fields that somebody wrote. None at all is nil.
func Read(raw any, at string) ([]Field, []Problem) {
	r := &reader{}
	items, ok := raw.([]any)
	switch {
	case !ok:
		r.add(at, invalid)
	case len(items) > MaxFields:
		r.add(at, "too_long")
	case len(items) > 0:
		out, ids, names := make([]Field, 0, len(items)), map[string]bool{}, map[string]bool{}
		for i, item := range items {
			at := fmt.Sprintf("%s[%d]", at, i)
			if field, ok := r.field(item, at); ok {
				r.once(ids, field.ID, at+".id")
				r.once(names, strings.ToLower(field.Name), at+".name")
				out = append(out, field)
			}
		}
		return out, r.problems
	}
	return nil, r.problems
}

func (r *reader) field(raw any, at string) (Field, bool) {
	object, ok := raw.(map[string]any)
	if !ok {
		r.add(at, invalid)
		return Field{}, false
	}
	out := Field{ID: r.id(object, at), Name: r.name(object, at, "name"), Type: r.oneOf(object, at, "type", types)}
	for _, name := range slices.Sorted(maps.Keys(object)) {
		if of, known := own[name]; known && of != out.Type && out.Type != "" {
			r.add(at+"."+name, invalid)
		} else if !known && name != "id" && name != "name" && name != "type" {
			r.add(at+"."+name, "not_allowed")
		}
	}
	switch out.Type {
	case Money:
		out.Currency = r.oneOf(object, at, "currency", currencies)
	case Choice:
		out.Options = r.options(object, at+".options")
	case File:
		out.Formats = r.formats(object, at+".formats")
	}
	return out, true
}

func (r *reader) options(object map[string]any, at string) []Option {
	items, ok := r.list(object, "options", at)
	if !ok {
		return nil
	}
	if len(items) < minOptions || len(items) > maxOptions {
		r.add(at, invalid)
		return nil
	}
	out, ids, labels := make([]Option, 0, len(items)), map[string]bool{}, map[string]bool{}
	for i, item := range items {
		at := fmt.Sprintf("%s[%d]", at, i)
		object, ok := item.(map[string]any)
		if !ok {
			r.add(at, invalid)
			continue
		}
		for _, name := range slices.Sorted(maps.Keys(object)) {
			if name != "id" && name != "label" {
				r.add(at+"."+name, "not_allowed")
			}
		}
		option := Option{ID: r.id(object, at), Label: r.name(object, at, "label")}
		r.once(ids, option.ID, at+".id")
		r.once(labels, strings.ToLower(option.Label), at+".label")
		out = append(out, option)
	}
	return out
}

func (r *reader) formats(object map[string]any, at string) []string {
	items, ok := r.list(object, "formats", at)
	if ok && len(items) == 0 {
		r.add(at, required)
	}
	var out []string
	seen := map[string]bool{}
	for i, item := range items {
		at, format := fmt.Sprintf("%s[%d]", at, i), fmt.Sprint(item)
		if !slices.Contains(formats, format) {
			r.add(at, invalid)
			continue
		}
		r.once(seen, format, at)
		out = append(out, format)
	}
	return out
}

// ReadAsks reads what a column asks for, of the fields there are. Whoever applies arrives at the first column, and nobody
// goes on from the last one.
func ReadAsks(raw any, at, column string, fields []Field) (*Asks, []Problem) {
	r := &reader{}
	object, ok := raw.(map[string]any)
	if !ok {
		r.add(at, invalid)
		return nil, r.problems
	}
	for _, name := range slices.Sorted(maps.Keys(object)) {
		if name != "enter" && name != "leave" {
			r.add(at+"."+name, "not_allowed")
		}
	}
	out := &Asks{Enter: r.asked(object, "enter", at, column == firstKey, fields), Leave: r.asked(object, "leave", at, column == lastKey, fields)}
	if out.Empty() {
		return nil, r.problems
	}
	return out, r.problems
}

func (r *reader) asked(object map[string]any, name, at string, never bool, fields []Field) []string {
	out := []string{}
	raw, present := object[name]
	if !present {
		return out
	}
	at += "." + name
	items, ok := raw.([]any)
	if !ok {
		r.add(at, invalid)
		return out
	}
	if never && len(items) > 0 {
		r.add(at, forbidden)
		return out
	}
	seen := map[string]bool{}
	for i, item := range items {
		at, text := fmt.Sprintf("%s[%d]", at, i), fmt.Sprint(item)
		id, err := uuid.Parse(text)
		if err != nil || !slices.ContainsFunc(fields, func(f Field) bool { return f.ID == id.String() }) {
			r.add(at, invalid)
			continue
		}
		r.once(seen, id.String(), at)
		out = append(out, id.String())
	}
	return out
}

// once says that something is repeated. What is empty already has its own problem.
func (r *reader) once(seen map[string]bool, what, at string) {
	if what != "" && seen[what] {
		r.add(at, duplicate)
	}
	seen[what] = true
}

func (r *reader) list(object map[string]any, name, at string) ([]any, bool) {
	raw, present := object[name]
	items, ok := raw.([]any)
	if !present {
		r.add(at, required)
	} else if !ok {
		r.add(at, invalid)
	}
	return items, ok
}

func (r *reader) text(object map[string]any, at, name string) (string, bool) {
	raw, present := object[name]
	text, ok := raw.(string)
	if !present {
		r.add(at+"."+name, required)
	} else if !ok {
		r.add(at+"."+name, invalid)
	}
	return text, ok
}

func (r *reader) id(object map[string]any, at string) string {
	text, ok := r.text(object, at, "id")
	if !ok {
		return ""
	}
	id, err := uuid.Parse(text)
	if err != nil || id == uuid.Nil {
		r.add(at+".id", invalid)
		return ""
	}
	return id.String()
}

func (r *reader) oneOf(object map[string]any, at, name string, allowed []string) string {
	text, ok := r.text(object, at, name)
	if ok && !slices.Contains(allowed, text) {
		r.add(at+"."+name, invalid)
		return ""
	}
	return text
}

// name is in one line, with single spaces.
func (r *reader) name(object map[string]any, at, name string) string {
	text, ok := r.text(object, at, name)
	if !ok {
		return ""
	}
	text = strings.Join(strings.Fields(norm.NFC.String(text)), " ")
	switch {
	case text == "":
		r.add(at+"."+name, required)
	case utf8.RuneCountInString(text) > maxName:
		r.add(at+"."+name, "too_long")
	case strings.ContainsFunc(text, unicode.IsControl):
		r.add(at+"."+name, invalid)
	default:
		return text
	}
	return ""
}
