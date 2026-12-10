package valueobjects

import "errors"

// ErrInvalidInvitationRole: the role of an invitation is neither
// "stakeholder" nor "recruiter". The HTTP layer answers 400 validation_error
// with field "role", code "invalid".
var ErrInvalidInvitationRole = errors.New("invalid invitation role")

// ParseInvitationRole reads the optional role a stakeholder invitation grants
// on accept (stakeholder-metrics-v1 §1.3). Absent is StakeholderRole; only the
// exact wire values "stakeholder" and "recruiter" are accepted (no trimming,
// no case folding). Owner is never grantable by link.
func ParseInvitationRole(raw *string) (MemberRole, error) {
	if raw == nil {
		return StakeholderRole, nil
	}
	switch *raw {
	case "stakeholder":
		return StakeholderRole, nil
	case "recruiter":
		return RecruiterRole, nil
	default:
		return UnknownMemberRole, ErrInvalidInvitationRole
	}
}
