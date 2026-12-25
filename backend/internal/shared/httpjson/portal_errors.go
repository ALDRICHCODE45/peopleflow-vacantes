package httpjson

import "net/http"

const CodeLinkUnavailable Code = "link_unavailable"

func resolvePortalError(code Code) (Definition, bool) {
	if code == CodeLinkUnavailable {
		return Definition{code, http.StatusConflict, "this link has already been used, expired or was revoked"}, true
	}
	return Definition{}, false
}
