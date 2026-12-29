package httpjson

import "net/http"

// Codes of column-questions-v1 §2.3. All are conflicts.
const (
	CodeApprovalNotAsked        Code = "approval_not_asked"
	CodeApprovalAlreadyAnswered Code = "approval_already_answered"
	CodeApprovalClosed          Code = "approval_closed"
	CodeApprovalCannotUndo      Code = "approval_cannot_undo"
)

func resolveApprovalError(code Code) (Definition, bool) {
	message, ok := map[Code]string{
		CodeApprovalNotAsked:        "nobody approves in that column",
		CodeApprovalAlreadyAnswered: "approval already answered",
		CodeApprovalClosed:          "approval closed",
		CodeApprovalCannotUndo:      "approval cannot be undone",
	}[code]
	return Definition{code, http.StatusConflict, message}, ok
}

// WriteApprovalAnswered tells the second one who answered first, and what.
func WriteApprovalAnswered(w http.ResponseWriter, by, decision string) {
	def := Resolve(CodeApprovalAlreadyAnswered)
	recordCatalogCode(w, def.Code)
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code, Data: map[string]string{"answered_by_name": by, "decision": decision}})
}
