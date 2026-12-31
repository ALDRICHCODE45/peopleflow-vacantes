package inbox

import (
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/domain"
	"github.com/google/uuid"
)

// Link is the navigation descriptor of an item (§Endpoints link.kind per
// type); the frontend maps kinds to paths.
type Link struct {
	Kind            string `json:"kind"`
	JobID           string `json:"job_id,omitempty"`
	ParticipationID string `json:"participation_id,omitempty"`
	InvitationID    string `json:"invitation_id,omitempty"`
	ItemID          string `json:"item_id,omitempty"`
}

// LinkFor derives the link of a group from its type. Grouped types point to
// the vacancy candidates, or to the participation for a single-member group
// (psychometric_pending is grouped since Q3 and follows the same rule);
// vacancy_unassigned has no link once the caller can no longer open the
// vacancy (D19). The inbox and the email sender (notifications-v2 §Content)
// share this one rule.
func LinkFor(t domain.Type, job uuid.UUID, count int, participation *uuid.UUID, payload map[string]any, canOpen bool) *Link {
	j := job.String()
	switch t {
	case domain.TypeApplicationReceived, domain.TypePsychometricCompleted, domain.TypePsychometricPending, domain.TypeCandidateMoved, domain.TypeTeamAnswered:
		if count == 1 && participation != nil {
			return &Link{Kind: "participation", JobID: j, ParticipationID: participation.String()}
		}
		return &Link{Kind: "vacancy_candidates", JobID: j}
	case domain.TypeVacancyUnassigned:
		if !canOpen {
			return nil
		}
		return &Link{Kind: "vacancy", JobID: j}
	case domain.TypeVacancyAssigned, domain.TypeVacancyReassigned, domain.TypeVacancyTeamAdded:
		return &Link{Kind: "vacancy", JobID: j}
	case domain.TypeDeliveryDueSoon, domain.TypeDeliveryOverdue, domain.TypeAssignmentDeadlineDueSoon, domain.TypeAssignmentDeadlineOverdue:
		return &Link{Kind: "vacancy_delivery", JobID: j}
	case domain.TypeCandidateStatusChanged, domain.TypeCandidateMessageReceived:
		if participation == nil {
			return nil
		}
		return &Link{Kind: "application", JobID: j, ParticipationID: participation.String()}
	case domain.TypeCandidateTestPending:
		invitation, _ := payload["invitation_id"].(string)
		if _, err := uuid.Parse(invitation); err != nil {
			return nil
		}
		return &Link{Kind: "assessment", InvitationID: invitation}
	case domain.TypeClientAnswered, domain.TypeClientQuestion:
		if participation == nil {
			return &Link{Kind: "vacancy_candidates", JobID: j}
		}
		return &Link{Kind: "client", JobID: j, ParticipationID: participation.String()}
	case domain.TypeApprovalAsked, domain.TypeApprovalLate:
		approvalID, _ := payload["approval_id"].(string)
		if count == 1 && approvalID != "" {
			return &Link{Kind: "inbox", ItemID: "approval:" + approvalID}
		}
		return &Link{Kind: "inbox"}
	case domain.TypeApprovalQuestion:
		approvalID, _ := payload["approval_id"].(string)
		if count == 1 && approvalID != "" {
			return &Link{Kind: "inbox", ItemID: "approval_question:" + approvalID}
		}
		return &Link{Kind: "inbox"}
	}
	return nil
}

// ContactOf is the person of the client a notice is about, for the types that have one.
func ContactOf(t domain.Type, payload map[string]any) (uuid.UUID, bool) {
	if t != domain.TypeClientAnswered && t != domain.TypeClientQuestion {
		return uuid.Nil, false
	}
	text, _ := payload["contact_id"].(string)
	id, err := uuid.Parse(text)
	return id, err == nil
}

// FirstName is how a notice calls somebody.
func FirstName(full string) string {
	first, _, _ := strings.Cut(strings.TrimSpace(full), " ")
	return first
}
