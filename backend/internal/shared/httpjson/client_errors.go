package httpjson

import "net/http"

const (
	CodeContactEmailDuplicate Code = "contact_email_duplicate"
)

func resolveClientError(code Code) (Definition, bool) {
	switch code {
	case CodeContactEmailDuplicate:
		return Definition{code, http.StatusConflict, "a contact with this email is already active on this client"}, true
	default:
		return Definition{}, false
	}
}
