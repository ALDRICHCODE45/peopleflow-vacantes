package httpjson

import "net/http"

// Codes of vacancy-process-v1 §4.
const (
	CodeProcessEditForbidden  Code = "process_edit_forbidden"
	CodeVacancyProcessChanged Code = "vacancy_process_changed"
	CodeInvalidMove           Code = "invalid_move"
	CodeFieldInUse            Code = "field_in_use"
)

func resolveVacancyProcessError(code Code) (Definition, bool) {
	switch code {
	case CodeProcessEditForbidden:
		return Definition{code, http.StatusForbidden, "only the owner and who is responsible change the process"}, true
	case CodeVacancyProcessChanged:
		return Definition{code, http.StatusConflict, "vacancy process changed"}, true
	case CodeInvalidMove:
		return Definition{code, http.StatusUnprocessableEntity, "invalid move"}, true
	case CodeFieldInUse:
		return Definition{code, http.StatusConflict, "field type or option cannot change while values exist"}, true
	}
	return Definition{}, false
}

// WriteFieldInUse says the type of a field or an option cannot change because it has values (F7).
func WriteFieldInUse(w http.ResponseWriter, data any) {
	def := Resolve(CodeFieldInUse)
	recordCatalogCode(w, def.Code)
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code, Data: data})
}
