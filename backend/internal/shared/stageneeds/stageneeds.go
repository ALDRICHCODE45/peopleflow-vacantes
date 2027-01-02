// Package stageneeds is what somebody must have before leaving a column (process-locks-v1). The move, the board and the
// rules share it, so that none of them says it is done while another says it is not.
package stageneeds

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/columninterview"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// A rule waits for the same things, and calls them the same (automations-v1 §2).
const (
	InterviewDone = "interview_done"
	ChecklistDone = "checklist_done"
	TestFinished  = "test_finished"
)

// Valid reports whether kind is one of them.
func Valid(kind string) bool {
	return slices.Contains([]string{InterviewDone, ChecklistDone, TestFinished}, kind)
}

// Reason is why somebody moves without what their column needs: 1 to 300 characters.
func Reason(text string) (string, bool) {
	text = strings.TrimSpace(text)
	return text, text != "" && utf8.RuneCountInString(text) <= 300
}

// Need is one of them for somebody, and whether they have it.
type Need struct {
	Kind string `json:"kind"`
	Met  bool   `json:"met"`
}

// Pending is somebody who cannot leave their column yet (K3). CanSkip is whether who asked may move them anyway.
type Pending struct {
	StageID   string `json:"stage_id"`
	StageName string `json:"stage_name"`
	Needs     []Need `json:"needs"`
	CanSkip   bool   `json:"can_skip"`
}

func (p *Pending) Error() string { return "something is still needed to leave the column" }

const (
	finished = `SELECT DISTINCT participation_id FROM psychometric_invitations WHERE participation_id=ANY($1) AND finished_at IS NOT NULL`
	// The answer may have changed: the last interview is the one that says it. One of a column before does not count in this one.
	interviewed = `SELECT last.id FROM (SELECT DISTINCT ON (p.id) p.id,i.outcome='took_place' AND ` + columninterview.OfThisColumn + ` AS held
 FROM interviews i JOIN process_participations p ON p.id=i.participation_id
 WHERE i.participation_id=ANY($1) AND i.status='scheduled' ORDER BY p.id,i.starts_at DESC,i.id DESC) last WHERE last.held`
)

// Met says who of them has finished the test, or had the interview of their column. The checklist is looked at by the
// vacancy, that knows its criteria.
func Met(ctx context.Context, tx pgx.Tx, kind string, people ...uuid.UUID) (map[uuid.UUID]bool, error) {
	var sql string
	switch kind {
	case InterviewDone:
		sql = interviewed
	case TestFinished:
		sql = finished
	default:
		return nil, fmt.Errorf("nobody knows how to look at %q", kind)
	}
	rows, err := tx.Query(ctx, sql, people)
	if err != nil {
		return nil, fmt.Errorf("look at %s: %w", kind, err)
	}
	out := map[uuid.UUID]bool{}
	var id uuid.UUID
	if _, err := pgx.ForEachRow(rows, []any{&id}, func() error { out[id] = true; return nil }); err != nil {
		return nil, fmt.Errorf("look at %s: %w", kind, err)
	}
	return out, nil
}
