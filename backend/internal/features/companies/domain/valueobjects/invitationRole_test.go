package valueobjects

import (
	"errors"
	"testing"
)

// The role an invitation grants (stakeholder-metrics-v1 §1.3): absent is
// stakeholder; only the exact wire values "stakeholder" and "recruiter" are
// accepted. Owner is never grantable by link.
func TestParseInvitationRole(t *testing.T) {
	str := func(s string) *string { return &s }
	for _, tc := range []struct {
		raw  *string
		want MemberRole
	}{
		{nil, StakeholderRole},
		{str("stakeholder"), StakeholderRole},
		{str("recruiter"), RecruiterRole},
	} {
		got, err := ParseInvitationRole(tc.raw)
		if err != nil || got != tc.want {
			t.Fatalf("ParseInvitationRole(%v) = %v, %v; want %v", tc.raw, got, err, tc.want)
		}
	}
	for _, raw := range []string{"owner", "Owner", "", " recruiter", "Recruiter", "STAKEHOLDER", "admin", "unknown_role"} {
		got, err := ParseInvitationRole(&raw)
		if !errors.Is(err, ErrInvalidInvitationRole) || got != UnknownMemberRole {
			t.Fatalf("ParseInvitationRole(%q) = %v, %v; want ErrInvalidInvitationRole", raw, got, err)
		}
	}
}
