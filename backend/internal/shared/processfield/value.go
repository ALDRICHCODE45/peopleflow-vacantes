package processfield

import (
	"maps"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

const maxText = 2000

var (
	number = regexp.MustCompile(`^-?\d{1,12}(\.\d{1,4})?$`)
	money  = regexp.MustCompile(`^\d{1,12}(\.\d{1,2})?$`)
	// What each format is for whoever keeps the documents.
	contents = map[string][]string{
		"pdf":   {"application/pdf"},
		"word":  {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
		"image": {"image/jpeg", "image/png"},
	}
)

// Accepts is whether a file of that content is one of the formats of the field.
func (f Field) Accepts(content string) bool {
	return slices.ContainsFunc(f.Formats, func(format string) bool { return slices.Contains(contents[format], content) })
}

// ReadValues reads what somebody wrote of a person, by the id of each field. Nil empties it; a file is the id of its document.
func ReadValues(raw any, fields []Field) (map[string]any, []Problem) {
	object, ok := raw.(map[string]any)
	if !ok || len(object) == 0 || len(object) > MaxFields {
		return nil, []Problem{{"values", invalid}}
	}
	r, out := &reader{}, make(map[string]any, len(object))
	for _, key := range slices.Sorted(maps.Keys(object)) {
		at, id := "values."+key, ""
		if parsed, err := uuid.Parse(key); err == nil {
			id = parsed.String()
		}
		index := slices.IndexFunc(fields, func(f Field) bool { return f.ID == id })
		if index < 0 {
			r.add(at, "not_found")
			continue
		}
		if _, twice := out[id]; twice {
			r.add(at, duplicate)
			continue
		}
		if object[key] == nil {
			out[id] = nil
			continue
		}
		value, code := fields[index].read(object[key])
		if code != "" {
			r.add(at, code)
		}
		out[id] = value
	}
	return out, r.problems
}

func (f Field) read(raw any) (value any, code string) {
	switch f.Type {
	case YesNo:
		if answer, ok := raw.(bool); ok {
			return answer, ""
		}
		return nil, invalid
	case File:
		object, ok := raw.(map[string]any)
		text, _ := object["document_id"].(string)
		if id, err := uuid.Parse(text); ok && err == nil && len(object) == 1 {
			return id, ""
		}
		return nil, invalid
	}
	text, ok := raw.(string)
	if text = strings.TrimSpace(norm.NFC.String(text)); !ok || strings.ContainsRune(text, 0) {
		return nil, invalid
	}
	switch {
	case text == "":
		return nil, required
	case utf8.RuneCountInString(text) > maxText:
		return nil, "too_long"
	case !f.fits(text):
		return nil, invalid
	}
	return text, ""
}

func (f Field) fits(text string) bool {
	switch f.Type {
	case Text:
		return true
	case Number:
		return number.MatchString(text)
	case Money:
		return money.MatchString(text)
	case Date:
		day, err := time.Parse(time.DateOnly, text)
		return err == nil && day.Year() >= 1900 && day.Year() <= 2200
	case Choice:
		return f.HasOption(text)
	case Link:
		link, err := url.Parse(text)
		return err == nil && (link.Scheme == "https" || link.Scheme == "http") && link.Host != "" && !strings.ContainsAny(text, " \n\t")
	}
	return false
}

func (f Field) HasOption(id string) bool {
	return slices.ContainsFunc(f.Options, func(o Option) bool { return o.ID == id })
}
