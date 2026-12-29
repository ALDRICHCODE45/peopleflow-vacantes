package clientportal

import (
	"bytes"
	"crypto/sha256"
	"slices"
	"strconv"
	"strings"

	"github.com/google/uuid"
)

// Somebody the client does not know yet is shown so that nobody can say who they are (P5).
const (
	fewestUnnamed = 3
	mostUnnamed   = 12
	mostSkills    = 4
)

// Unnamed is all that is said of them.
type Unnamed struct {
	Title  *string  `json:"title"`
	Years  *string  `json:"years"`
	Skills []string `json:"skills"`
}

// Profile is what the agency knows of somebody. Skills are only those that the vacancy asks for.
type Profile struct {
	Title, Years *string
	Skills       []string
}

// someOf chooses who is shown today: another order every day, that says nothing of who came first. Few people are none,
// because a small group gives them away.
func someOf(people []uuid.UUID, day string) []uuid.UUID {
	if len(people) < fewestUnnamed {
		return nil
	}
	place := func(id uuid.UUID) []byte {
		sum := sha256.Sum256(append([]byte(day), id[:]...))
		return sum[:]
	}
	out := slices.Clone(people)
	slices.SortFunc(out, func(a, b uuid.UUID) int { return bytes.Compare(place(a), place(b)) })
	return out[:min(len(out), mostUnnamed)]
}

func unnamedOf(people []uuid.UUID, profiles map[uuid.UUID]Profile) []Unnamed {
	if people == nil {
		return nil
	}
	out := make([]Unnamed, 0, len(people))
	for _, id := range people {
		profile := profiles[id]
		out = append(out, Unnamed{Title: roleOnly(profile.Title), Years: yearsRange(profile.Years), Skills: append([]string{}, profile.Skills[:min(len(profile.Skills), mostSkills)]...)})
	}
	return out
}

// After any of these a title says where they work: «Gerente de Compras en Bimbo», «Contador | Cemex».
var afterRole = []string{" en ", " at ", " @", "@", "|", "·", "•", "/", ",", ";", ":", "(", "[", " - ", "–", "—"}

func roleOnly(title *string) *string {
	if title == nil {
		return nil
	}
	// Spaces of any kind count as one, so that none hides a separator.
	text := strings.Join(strings.Fields(*title), " ")
	lower, end := strings.ToLower(text), len(text)
	if len(lower) != len(text) {
		// A letter that changes its length would move the cut: look at it as it is written.
		lower = text
	}
	for _, separator := range afterRole {
		if at := strings.Index(lower, separator); at >= 0 {
			end = min(end, at)
		}
	}
	return blank(text[:end])
}

func yearsRange(years *string) *string {
	if years == nil {
		return nil
	}
	value, err := strconv.ParseFloat(*years, 64)
	if err != nil || value < 0 {
		return nil
	}
	name := "10+"
	for _, step := range []struct {
		below float64
		name  string
	}{{1, "0-1"}, {3, "1-3"}, {5, "3-5"}, {8, "5-8"}, {10, "8-10"}} {
		if value < step.below {
			name = step.name
			break
		}
	}
	return &name
}
