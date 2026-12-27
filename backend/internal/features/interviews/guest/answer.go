// Package guest lets anybody invited to an interview see it and answer from the link of their email, without a password
// (interviews-v1 §3). The link opens one interview for one person and nothing else.
package guest

import (
	"bytes"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
)

const (
	maxNote = 500
	maxDays = 14
	// farthestDay keeps a mistyped year out.
	farthestDay = 180
)

// Answer is what a guest says. Sequence is the interview they were looking at: nobody answers for an hour that moved.
type Answer struct {
	Sequence int
	Response string
	Days     []time.Time
	Part     *string
	Note     *string
	Leaves   bool
}

var zone = func() *time.Location {
	at, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		panic("load America/Mexico_City: " + err.Error())
	}
	return at
}()

// DecodeConfirm reads «Confirmo».
func DecodeConfirm(body []byte, strict app.Strict) (Answer, error) {
	var raw struct {
		Sequence *int `json:"sequence"`
	}
	if err := decode(body, strict, &raw); err != nil {
		return Answer{}, err
	}
	if raw.Sequence == nil || *raw.Sequence < 1 {
		return Answer{}, &app.Invalid{Fields: []app.Field{{Field: "sequence", Code: "required"}}}
	}
	return Answer{Sequence: *raw.Sequence, Response: app.ResponseConfirmed}, nil
}

// DecodeDecline reads «No puedo». Everything but the sequence is optional: saying no never asks for a reason.
func DecodeDecline(body []byte, strict app.Strict, now time.Time) (Answer, error) {
	var raw struct {
		Sequence *int     `json:"sequence"`
		Days     []string `json:"days"`
		Part     *string  `json:"part"`
		Note     *string  `json:"note"`
		Leaves   bool     `json:"leaves_process"`
	}
	if err := decode(body, strict, &raw); err != nil {
		return Answer{}, err
	}
	out := Answer{Response: app.ResponseDeclined, Part: raw.Part, Leaves: raw.Leaves, Days: []time.Time{}}
	var bad []app.Field
	refuse := func(field, code string) { bad = append(bad, app.Field{Field: field, Code: code}) }
	if raw.Sequence == nil || *raw.Sequence < 1 {
		refuse("sequence", "required")
	} else {
		out.Sequence = *raw.Sequence
	}
	local := now.In(zone)
	today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	for _, text := range raw.Days {
		day, err := time.Parse(time.DateOnly, text)
		if err != nil || day.Before(today) || day.After(today.AddDate(0, 0, farthestDay)) {
			refuse("days", "invalid")
			break
		}
		if !slices.Contains(out.Days, day) {
			out.Days = append(out.Days, day)
		}
	}
	slices.SortFunc(out.Days, time.Time.Compare)
	if len(out.Days) > maxDays {
		refuse("days", "too_many")
	}
	if raw.Part != nil && !slices.Contains([]string{"morning", "afternoon", "any"}, *raw.Part) {
		refuse("part", "invalid")
	}
	if raw.Note != nil {
		note := strings.TrimSpace(strings.ReplaceAll(*raw.Note, "\r\n", "\n"))
		switch {
		case utf8.RuneCountInString(note) > maxNote:
			refuse("note", "too_long")
		case strings.ContainsFunc(note, func(r rune) bool { return r != '\n' && r != '\t' && unicode.IsControl(r) }):
			refuse("note", "invalid")
		case note != "":
			out.Note = &note
		}
	}
	if len(bad) > 0 {
		return Answer{}, &app.Invalid{Fields: bad}
	}
	return out, nil
}

func decode(body []byte, strict app.Strict, into any) error {
	if _, err := strict(body); err != nil {
		return app.ErrInvalidRequest
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		return app.ErrInvalidRequest
	}
	return nil
}

// ErrUnknown covers everything a caller must not tell apart: a wrong link, one that ended, somebody who left.
var ErrUnknown = errors.New("unknown interview link")
