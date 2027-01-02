package checklist

import (
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/languages"
	"golang.org/x/text/unicode/norm"
)

// The same evaluation that the page shows (frontend/src/features/vacancy-checklist/evaluate.ts). Both run the cases of
// docs/contracts/checklist-evaluation-cases.json: change them together.

// VerdictUnknown is neither met nor not: nobody knows yet.
const VerdictUnknown = "unknown"

// Person is what a criterion may look at, with the corrections of the company. Nil is what is not known.
type Person struct {
	Years     *string
	Seniority *string
	// Studied is the highest level finished, and Studying the one in progress.
	Studied, Studying *string
	Languages         []Language
	Skills            []string
	Country, State    string
	Answers           []Answer
}

type Language struct{ Code, Level string }

type Answer struct{ Question, Option string }

// Evaluate says how a person does in a criterion. The mark of somebody of the agency always wins.
func Evaluate(c Criterion, p Person, mark string) (string, error) {
	if mark != "" {
		return mark, nil
	}
	var in struct {
		Min        string   `json:"min"`
		Accepted   []string `json:"accepted"`
		MinLevel   string   `json:"min_level"`
		InProgress bool     `json:"accepts_in_progress"`
		Name       string   `json:"name"`
		Country    string   `json:"country"`
		States     []string `json:"states"`
		Question   string   `json:"question_id"`
		Options    []string `json:"accepted_option_ids"`
	}
	if err := json.Unmarshal(c.Params, &in); err != nil {
		return "", fmt.Errorf("decode criterion %s: %w", c.ID, err)
	}
	verdict := func(met bool) (string, error) {
		if met {
			return VerdictMet, nil
		}
		return VerdictNotMet, nil
	}
	switch c.Kind {
	case "manual":
		return VerdictUnknown, nil
	case "min_years_experience":
		if p.Years == nil {
			return VerdictUnknown, nil
		}
		has, hasErr := strconv.ParseFloat(*p.Years, 64)
		wants, wantsErr := strconv.ParseFloat(in.Min, 64)
		if hasErr != nil || wantsErr != nil {
			return "", fmt.Errorf("criterion %s: years are not a number", c.ID)
		}
		return verdict(has >= wants)
	case "seniority":
		if p.Seniority == nil {
			return VerdictUnknown, nil
		}
		return verdict(slices.Contains(in.Accepted, *p.Seniority))
	case "education":
		reaches := func(level *string) bool {
			return level != nil && slices.Index(languages.EducationLevels(), *level) >= slices.Index(languages.EducationLevels(), in.MinLevel)
		}
		if reaches(p.Studied) || in.InProgress && reaches(p.Studying) {
			return VerdictMet, nil
		}
		if p.Studied == nil && p.Studying == nil {
			return VerdictUnknown, nil
		}
		return VerdictNotMet, nil
	case "language":
		if len(p.Languages) == 0 {
			return VerdictUnknown, nil
		}
		var wanted languages.Proficiency
		if err := json.Unmarshal(c.Params, &wanted); err != nil {
			return "", fmt.Errorf("decode criterion %s: %w", c.ID, err)
		}
		i := slices.IndexFunc(p.Languages, func(l Language) bool { return l.Code == wanted.Code })
		return verdict(i >= 0 && slices.Index(languages.LanguageLevels(), p.Languages[i].Level) >= slices.Index(languages.LanguageLevels(), in.MinLevel))
	case "skill":
		if slices.ContainsFunc(p.Skills, func(skill string) bool { return skillKey(skill) == skillKey(in.Name) }) {
			return VerdictMet, nil
		}
		return VerdictUnknown, nil
	case "location":
		switch {
		case p.Country == "":
			return VerdictUnknown, nil
		case p.Country != in.Country:
			return VerdictNotMet, nil
		case len(in.States) == 0:
			return VerdictMet, nil
		case p.State == "":
			return VerdictUnknown, nil
		}
		return verdict(slices.Contains(in.States, p.State))
	case "screening_answer":
		i := slices.IndexFunc(p.Answers, func(a Answer) bool { return strings.EqualFold(a.Question, in.Question) })
		if i < 0 {
			return VerdictUnknown, nil
		}
		return verdict(slices.ContainsFunc(in.Options, func(option string) bool { return strings.EqualFold(option, p.Answers[i].Option) }))
	}
	return "", fmt.Errorf("criterion %s: unknown kind %q", c.ID, c.Kind)
}

func skillKey(name string) string {
	return strings.ToLower(strings.Map(func(r rune) rune {
		if unicode.Is(unicode.M, r) {
			return -1
		}
		return r
	}, norm.NFD.String(strings.TrimSpace(name))))
}

// Done is whether somebody meets everything that is required. marks are those of the person, by criterion. Without anything
// required there is nothing to finish.
func (c Checklist) Done(p Person, marks map[string]string) (bool, error) {
	required := 0
	for _, criterion := range c.Criteria {
		if criterion.Importance != "required" {
			continue
		}
		required++
		if verdict, err := Evaluate(criterion, p, marks[strings.ToLower(criterion.ID)]); err != nil || verdict != VerdictMet {
			return false, err
		}
	}
	return required > 0, nil
}

// Answered is whether somebody has a definitive verdict for everything required: met or not met, never unknown. Without
// anything required there is nothing to answer.
func (c Checklist) Answered(p Person, marks map[string]string) (bool, error) {
	required := 0
	for _, criterion := range c.Criteria {
		if criterion.Importance != "required" {
			continue
		}
		required++
		verdict, err := Evaluate(criterion, p, marks[strings.ToLower(criterion.ID)])
		if err != nil || verdict == VerdictUnknown {
			return false, err
		}
	}
	return required > 0, nil
}

// AsksSomething is whether there is anything required.
func (c Checklist) AsksSomething() bool {
	return slices.ContainsFunc(c.Criteria, func(criterion Criterion) bool { return criterion.Importance == "required" })
}
