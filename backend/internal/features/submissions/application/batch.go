package application

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

const (
	maxMessage  = 2000
	maxNote     = 2000
	maxCanStart = 60
)

// Share says what the recruiter shows beyond the basics. The server reads the values itself.
type Share struct {
	CV      bool `json:"cv"`
	Salary  bool `json:"salary"`
	Contact bool `json:"contact"`
}

// Salary is what the candidate told the recruiter, in cents.
type Salary struct {
	Amount   int64  `json:"amount"`
	Currency string `json:"currency"`
	Period   string `json:"period"`
}

// ChecklistItem is a criterion the client will see. Label, importance and note are the vacancy's own, never the request's.
type ChecklistItem struct {
	ID        uuid.UUID `json:"id"`
	Result    string    `json:"result"`
	ShareNote bool      `json:"share_note"`
}

type BatchCandidate struct {
	ParticipationID uuid.UUID       `json:"participation_id"`
	Note            *string         `json:"recruiter_note"`
	CanStart        *string         `json:"can_start"`
	Salary          *Salary         `json:"expected_salary"`
	Checklist       []ChecklistItem `json:"checklist"`
	// Position is the place the recruiter gave this candidate; the client sees that order.
	Position int `json:"-"`
}

// Batch is a validated request in canonical order.
type Batch struct {
	ID           uuid.UUID        `json:"batch_id"`
	ClientID     uuid.UUID        `json:"client_id"`
	ContactIDs   []uuid.UUID      `json:"contact_ids"`
	Message      string           `json:"message"`
	DueAt        *time.Time       `json:"due_at"`
	TargetStage  *string          `json:"target_stage_id"`
	ConsentBasis string           `json:"consent_basis"`
	Share        Share            `json:"share"`
	Candidates   []BatchCandidate `json:"candidates"`
	// AutoAdvance off leaves an approved candidate where they are: the recruiter moves them.
	AutoAdvance bool `json:"-"`
}

// Hash identifies the content of a batch, so a retry is told apart from a reused id.
func (b Batch) Hash() ([]byte, error) {
	raw, err := json.Marshal(b)
	if err != nil {
		return nil, err
	}
	// Written only when it says something new: a retry of a send made before this existed still matches.
	if !b.AutoAdvance {
		raw = append(raw, "auto_advance=false"...)
	}
	sum := sha256.Sum256(raw)
	return sum[:], nil
}

type batchBody struct {
	BatchID      *uuid.UUID  `json:"batch_id"`
	ClientID     *uuid.UUID  `json:"client_id"`
	ContactIDs   []uuid.UUID `json:"contact_ids"`
	Message      *string     `json:"message"`
	DueAt        *time.Time  `json:"due_at"`
	TargetStage  *uuid.UUID  `json:"target_stage_id"`
	ConsentBasis *string     `json:"consent_basis"`
	Share        *struct {
		CV      *bool `json:"cv"`
		Salary  *bool `json:"salary"`
		Contact *bool `json:"contact"`
	} `json:"share"`
	Candidates  []BatchCandidate `json:"candidates"`
	AutoAdvance *bool            `json:"auto_advance"`
}

type fieldErrors []Field

func (f *fieldErrors) add(field, code string) { *f = append(*f, Field{field, code}) }

// text trims an optional or required text and records why it is not acceptable. Line breaks are allowed: people write
// messages in paragraphs.
func (f *fieldErrors) text(field string, value *string, limit int, required bool) *string {
	if value == nil {
		if required {
			f.add(field, "required")
		}
		return nil
	}
	clean := strings.TrimSpace(*value)
	switch {
	case clean == "" && required:
		f.add(field, "required")
	case clean == "":
		return nil
	case utf8.RuneCountInString(clean) > limit:
		f.add(field, "too_long")
	case strings.ContainsFunc(clean, func(r rune) bool { return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t' }):
		f.add(field, "invalid")
	}
	return &clean
}

// DecodeMessage validates what a person writes about a submission.
func DecodeMessage(body []byte, strict func([]byte) (any, error)) (string, error) {
	var raw struct {
		Body *string `json:"body"`
	}
	if err := decodeStrict(body, strict, &raw); err != nil {
		return "", err
	}
	var errs fieldErrors
	text := errs.text("body", raw.Body, maxMessage, true)
	if len(errs) > 0 {
		return "", &Invalid{Fields: errs}
	}
	return *text, nil
}

func decodeStrict(body []byte, strict func([]byte) (any, error), into any) error {
	if _, err := strict(body); err != nil {
		return ErrInvalidRequest
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		return ErrInvalidRequest
	}
	return nil
}

// DecodeBatch validates the request on its own; what depends on stored data is checked when sending. strict refuses
// duplicate keys and malformed JSON, as the other write routes do.
func DecodeBatch(body []byte, strict func([]byte) (any, error), now time.Time) (Batch, error) {
	var raw batchBody
	if err := decodeStrict(body, strict, &raw); err != nil {
		return Batch{}, err
	}
	var errs fieldErrors
	var out Batch
	id := func(field string, value *uuid.UUID) uuid.UUID {
		if value == nil || *value == uuid.Nil {
			errs.add(field, "required")
			return uuid.Nil
		}
		return *value
	}
	out.ID = id("batch_id", raw.BatchID)
	out.ClientID = id("client_id", raw.ClientID)
	if message := errs.text("message", raw.Message, maxMessage, true); message != nil {
		out.Message = *message
	}
	if raw.TargetStage != nil {
		stage := raw.TargetStage.String()
		out.TargetStage = &stage
	}
	if raw.DueAt != nil {
		if due := raw.DueAt.UTC(); due.After(now) {
			out.DueAt = &due
		} else {
			errs.add("due_at", "invalid")
		}
	}
	if raw.Share == nil || raw.Share.CV == nil || raw.Share.Salary == nil || raw.Share.Contact == nil {
		errs.add("share", "required")
	} else {
		out.Share = Share{CV: *raw.Share.CV, Salary: *raw.Share.Salary, Contact: *raw.Share.Contact}
	}
	out.ContactIDs = slices.Clone(raw.ContactIDs)
	slices.SortFunc(out.ContactIDs, compareIDs)
	switch {
	case len(out.ContactIDs) == 0:
		errs.add("contact_ids", "required")
	case len(out.ContactIDs) > maxContacts:
		errs.add("contact_ids", "too_long")
	case len(slices.Compact(slices.Clone(out.ContactIDs))) != len(out.ContactIDs):
		errs.add("contact_ids", "invalid")
	}
	switch {
	case raw.ConsentBasis == nil:
		errs.add("consent_basis", "required")
	case *raw.ConsentBasis != ConsentInformed && *raw.ConsentBasis != ConsentExplicit,
		out.Share.Salary && *raw.ConsentBasis != ConsentExplicit:
		errs.add("consent_basis", "invalid")
	default:
		out.ConsentBasis = *raw.ConsentBasis
	}
	// Absent means true: a page newer than the API still works.
	out.AutoAdvance = raw.AutoAdvance == nil || *raw.AutoAdvance
	out.Candidates = errs.candidates(raw.Candidates, out.Share)
	if len(errs) > 0 {
		return Batch{}, &Invalid{Fields: errs}
	}
	return out, nil
}

func (f *fieldErrors) candidates(raw []BatchCandidate, share Share) []BatchCandidate {
	if len(raw) == 0 {
		f.add("candidates", "required")
		return nil
	}
	if len(raw) > MaxCandidates {
		f.add("candidates", "too_long")
		return nil
	}
	seen := map[uuid.UUID]bool{}
	salaries := 0
	out := make([]BatchCandidate, 0, len(raw))
	for i, candidate := range raw {
		path := fmt.Sprintf("candidates[%d]", i)
		if candidate.ParticipationID == uuid.Nil {
			f.add(path+".participation_id", "required")
		} else if seen[candidate.ParticipationID] {
			f.add(path+".participation_id", "invalid")
		}
		seen[candidate.ParticipationID] = true
		candidate.Note = f.text(path+".recruiter_note", candidate.Note, maxNote, false)
		candidate.CanStart = f.text(path+".can_start", candidate.CanStart, maxCanStart, false)
		if candidate.Salary != nil {
			salaries++
			if s := candidate.Salary; s.Amount <= 0 || (s.Currency != "MXN" && s.Currency != "USD") || (s.Period != "monthly" && s.Period != "annual") {
				f.add(path+".expected_salary", "invalid")
			}
			// Not shared means not stored: it does not even take part in the batch.
			if !share.Salary {
				candidate.Salary = nil
			}
		}
		f.checklist(path+".checklist", candidate.Checklist)
		candidate.Position = i
		out = append(out, candidate)
	}
	if share.Salary && salaries == 0 {
		f.add("share.salary", "invalid")
	}
	slices.SortFunc(out, func(a, b BatchCandidate) int { return compareIDs(a.ParticipationID, b.ParticipationID) })
	return out
}

func (f *fieldErrors) checklist(path string, items []ChecklistItem) {
	if len(items) > maxChecklistCriteria {
		f.add(path, "too_long")
		return
	}
	seen := map[uuid.UUID]bool{}
	for i, item := range items {
		if item.ID == uuid.Nil || seen[item.ID] || (item.Result != "met" && item.Result != "not_met" && item.Result != "unknown") {
			f.add(fmt.Sprintf("%s[%d]", path, i), "invalid")
		}
		seen[item.ID] = true
	}
}

func compareIDs(a, b uuid.UUID) int { return bytes.Compare(a[:], b[:]) }
