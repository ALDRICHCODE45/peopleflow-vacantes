package httpjson

import "net/http"

const (
	CodeSubmissionsDisabled  Code = "submissions_disabled"
	CodeBatchExists          Code = "batch_exists"
	CodeSendValidationFailed Code = "send_validation_failed"
	CodeWithdrawNotAllowed   Code = "withdraw_not_allowed"
	CodeSubmissionWithdrawn  Code = "submission_withdrawn"
	CodeUndoNotPossible      Code = "undo_not_possible"
)

func resolveSubmissionError(code Code) (Definition, bool) {
	switch code {
	case CodeSubmissionsDisabled:
		return Definition{code, http.StatusUnprocessableEntity, "sending candidates to clients is disabled"}, true
	case CodeBatchExists:
		return Definition{code, http.StatusConflict, "batch id already used"}, true
	case CodeSendValidationFailed:
		return Definition{code, http.StatusUnprocessableEntity, "some candidates cannot be sent"}, true
	case CodeWithdrawNotAllowed:
		return Definition{code, http.StatusConflict, "submission cannot be withdrawn"}, true
	case CodeUndoNotPossible:
		return Definition{code, http.StatusConflict, "something happened after the candidate advanced"}, true
	case CodeSubmissionWithdrawn:
		return Definition{code, http.StatusConflict, "submission is withdrawn"}, true
	}
	return Definition{}, false
}

// WriteSendRejected is the only writer that attaches data to send_validation_failed.
func WriteSendRejected(w http.ResponseWriter, data any) {
	def := Resolve(CodeSendValidationFailed)
	recordCatalogCode(w, def.Code)
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code, Data: data})
}
