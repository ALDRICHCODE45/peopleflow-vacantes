package httpjson

import "net/http"

const (
	CodeLinkUnavailable Code = "link_unavailable"
	CodeAlreadyDecided  Code = "already_decided"
	CodeAnswerFinal     Code = "answer_final"
	CodeNothingApproved Code = "nothing_approved"
)

func resolvePortalError(code Code) (Definition, bool) {
	switch code {
	case CodeLinkUnavailable:
		return Definition{code, http.StatusConflict, "this link has already been used, expired or was revoked"}, true
	case CodeAlreadyDecided:
		return Definition{code, http.StatusConflict, "another person has already answered"}, true
	case CodeAnswerFinal:
		return Definition{code, http.StatusConflict, "the answer can no longer be changed"}, true
	case CodeNothingApproved:
		return Definition{code, http.StatusConflict, "no candidate of this group is approved"}, true
	}
	return Definition{}, false
}
