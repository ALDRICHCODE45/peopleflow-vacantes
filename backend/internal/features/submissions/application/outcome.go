package application

import "github.com/google/uuid"

// Why an answer that took effect did not move the candidate.
const (
	OutcomeRejected       = "rejected"
	OutcomeAlreadyMoved   = "already_moved"
	OutcomeDiscarded      = "candidate_discarded"
	OutcomeNextIsPlacing  = "next_is_placement"
	OutcomeVacancyClosed  = "vacancy_closed"
	OutcomeManual         = "manual"
	OutcomeUndone         = "undone"
	outcomeStageNotListed = -1
)

// Outcome is what happened when the client's answer took effect. It is written once, by the system; only an undo
// changes it.
type Outcome struct {
	Moved       bool    `json:"moved"`
	Reason      string  `json:"reason,omitempty"`
	FromStageID *string `json:"from_stage_id,omitempty"`
	ToStageID   *string `json:"to_stage_id,omitempty"`
	// HistoryID is the system's own row: an undo is possible only while it is the last thing that happened.
	HistoryID *uuid.UUID `json:"history_id,omitempty"`
}

// Advance says where an approval takes a candidate, or why it takes them nowhere. The approval counts either way.
func Advance(stages []Stage, awaiting string, candidate *Candidate) (target, reason string) {
	switch {
	case candidate == nil:
		return "", OutcomeAlreadyMoved
	case candidate.Discarded:
		return "", OutcomeDiscarded
	case candidate.StageID != awaiting:
		return "", OutcomeAlreadyMoved
	}
	here := outcomeStageNotListed
	for i, stage := range stages {
		if stage.ID == awaiting {
			here = i
		}
	}
	if here == outcomeStageNotListed {
		return "", OutcomeAlreadyMoved
	}
	// Nobody is hired by an approval: that is always the recruiter's move.
	if here+1 >= len(stages) || stages[here+1].Placement {
		return "", OutcomeNextIsPlacing
	}
	return stages[here+1].ID, ""
}
