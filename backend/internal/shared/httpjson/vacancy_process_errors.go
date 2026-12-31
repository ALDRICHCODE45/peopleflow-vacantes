package httpjson

import "net/http"

// Codes of vacancy-process-v1 §4.
const (
	CodeProcessEditForbidden  Code = "process_edit_forbidden"
	CodeVacancyProcessChanged Code = "vacancy_process_changed"
	CodeInvalidMove           Code = "invalid_move"
)

func resolveVacancyProcessError(code Code) (Definition, bool) {
	switch code {
	case CodeProcessEditForbidden:
		return Definition{code, http.StatusForbidden, "only the owner and who is responsible change the process"}, true
	case CodeVacancyProcessChanged:
		return Definition{code, http.StatusConflict, "vacancy process changed"}, true
	case CodeInvalidMove:
		return Definition{code, http.StatusUnprocessableEntity, "invalid move"}, true
	}
	return Definition{}, false
}
