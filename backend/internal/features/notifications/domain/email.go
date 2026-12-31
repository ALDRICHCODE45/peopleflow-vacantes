package domain

import "github.com/google/uuid"

// Email delivery rules at creation (notifications-v2 D9, D10).

// Coalesced reports whether a type's emails coalesce per (recipient,
// group_key) in a fixed 10-minute window (D10): exactly the grouped types
// (application_received, psychometric_completed, psychometric_pending,
// candidate_moved, approval_asked), and team_answered / approval_question /
// approval_late, which the bell tells one by one but are grouped per vacancy.
// Every other type — every mandatory one included — has a single group
// (`n:<id>`) and is sent immediately.
func Coalesced(t Type) bool {
	spec, ok := Lookup(t)
	return ok && (spec.Group != GroupSingle || t == TypeTeamAnswered || t == TypeApprovalQuestion || t == TypeApprovalLate)
}

// EmailGroup is what the emails of a type coalesce by: the group of the bell, or the vacancy when the bell has none.
func EmailGroup(t Type, groupKey string, job uuid.UUID) string {
	switch t {
	case TypeTeamAnswered, TypeApprovalAsked, TypeApprovalQuestion, TypeApprovalLate:
		return string(t) + ":" + job.String()
	}
	return groupKey
}
