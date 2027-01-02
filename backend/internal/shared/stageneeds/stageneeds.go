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
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// A rule waits for the same things, and calls them the same (automations-v1 §2).
const (
	InterviewDone     = "interview_done"
	ChecklistDone     = "checklist_done"
	TestFinished      = "test_finished"
	TeamApproved      = "team_approved"
	ClientApproved    = "client_approved"
	ChecklistAnswered = "checklist_answered"
)

// Field is one that the company asks for with its own name. It is not in the needs of a column, but in what it asks.
const Field = "field"

// Valid reports whether kind is one of them.
func Valid(kind string) bool {
	return slices.Contains([]string{InterviewDone, ChecklistDone, TestFinished, TeamApproved, ClientApproved, ChecklistAnswered}, kind)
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
	// Only of a field of the company (process-fields-v1 §4): which one, and the column that asks for it.
	FieldID string `json:"field_id,omitempty"`
	StageID string `json:"stage_id,omitempty"`
	When    string `json:"when,omitempty"`
}

// Pending is somebody who cannot leave their column yet (K3). CanSkip is whether who asked may move them anyway.
type Pending struct {
	StageID   string `json:"stage_id"`
	StageName string `json:"stage_name"`
	Needs     []Need `json:"needs"`
	CanSkip   bool   `json:"can_skip"`
	// What the fields among them are: whoever is refused may have no board at hand.
	Fields []processfield.Field `json:"fields,omitempty"`
}

func (p *Pending) Error() string { return "something is still needed to leave the column" }

// thisStay is the moment somebody (`p`) arrived at the column where they are, as the board looks at what is asked to the team.
const thisStay = `COALESCE((SELECT max(h.created_at) FROM participation_stage_history h WHERE h.participation_id=p.id AND h.stage_id=p.stage_id AND h.event_kind IN ('intake','move','recovery')),p.created_at)`

const (
	finished = `SELECT DISTINCT participation_id FROM psychometric_invitations WHERE participation_id=ANY($1) AND finished_at IS NOT NULL`
	// The answer may have changed: the last interview is the one that says it. One of a column before does not count in this one.
	interviewed = `SELECT last.id FROM (SELECT DISTINCT ON (p.id) p.id,i.outcome='took_place' AND ` + columninterview.OfThisColumn + ` AS held
 FROM interviews i JOIN process_participations p ON p.id=i.participation_id
 WHERE i.participation_id=ANY($1) AND i.status='scheduled' ORDER BY p.id,i.starts_at DESC,i.id DESC) last WHERE last.held`
	// The last approval of the person in this stay that was not closed or undone: met when it says yes.
	teamApproved = `SELECT last.participation_id FROM (SELECT DISTINCT ON (t.participation_id) t.participation_id,t.status
 FROM team_approvals t JOIN process_participations p ON p.id=t.participation_id AND p.stage_id=t.stage_id
 WHERE t.participation_id=ANY($1) AND t.status<>'closed' AND t.outcome IS DISTINCT FROM 'undone'
 AND t.asked_at>=` + thisStay + ` ORDER BY t.participation_id,t.asked_at DESC,t.id DESC) last WHERE last.status='approved'`
	// The last thing sent to the client from this column, when they have not left it since: met when it was approved. Not by its
	// time: what is sent is written an instant before they arrive.
	clientApproved = `SELECT last.participation_id FROM (SELECT DISTINCT ON (s.participation_id) s.participation_id,s.status
 FROM client_submissions s JOIN process_participations p ON p.id=s.participation_id
 WHERE s.participation_id=ANY($1) AND s.awaiting_stage_id=p.stage_id AND s.status<>'withdrawn'
 AND NOT EXISTS (SELECT 1 FROM participation_stage_history h WHERE h.participation_id=s.participation_id AND h.from_stage_id=s.awaiting_stage_id AND h.event_kind IN ('move','discard') AND h.created_at>s.created_at)
 ORDER BY s.participation_id,s.created_at DESC,s.id DESC) last WHERE last.status='approved'`
)

// Met says who of them has finished the test, had the interview of their column, or got the yes of whoever is in charge.
// The checklist is looked at by the vacancy, that knows its criteria.
func Met(ctx context.Context, tx pgx.Tx, kind string, people ...uuid.UUID) (map[uuid.UUID]bool, error) {
	var sql string
	switch kind {
	case InterviewDone:
		sql = interviewed
	case TestFinished:
		sql = finished
	case TeamApproved:
		sql = teamApproved
	case ClientApproved:
		sql = clientApproved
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
