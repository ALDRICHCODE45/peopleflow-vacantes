package httpjson

import "net/http"

// Codes of automations-v1 §4. Both are conflicts.
const (
	CodeAutomationAlreadySolved Code = "automation_already_solved"
	CodeAutomationCannotUndo    Code = "automation_cannot_undo"
)

func resolveAutomationError(code Code) (Definition, bool) {
	message, ok := map[Code]string{
		CodeAutomationAlreadySolved: "automation already solved",
		CodeAutomationCannotUndo:    "automation cannot be undone",
	}[code]
	return Definition{code, http.StatusConflict, message}, ok
}
