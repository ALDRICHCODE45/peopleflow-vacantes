package httpjson

import "net/http"

const (
	CodeStepOfAnotherColumn Code = "step_of_another_column"
	CodeSubstateInUse       Code = "substate_in_use"
)

func SubstateErrorCodes() []Code { return []Code{CodeStepOfAnotherColumn, CodeSubstateInUse} }
func resolveSubstateError(code Code) (Definition, bool) {
	switch code {
	case CodeStepOfAnotherColumn:
		return Definition{code, 409, "step of another column"}, true
	case CodeSubstateInUse:
		return Definition{code, 409, "substate in use"}, true
	default:
		return Definition{}, false
	}
}

type SubstateDetail struct {
	SubstateID string `json:"substate_id"`
}

// Only this additive code may carry substate conflict details. Normalize first,
// preserving the catalog's fail-closed behavior and observability recorder.
func WriteSubstateError(w http.ResponseWriter, def Definition, details []SubstateDetail) {
	def = normalizeDefinition(def)
	if def.Code != CodeSubstateInUse {
		WriteCatalogError(w, def)
		return
	}
	if details == nil {
		details = []SubstateDetail{}
	}
	recordCatalogCode(w, def.Code)
	WriteJSON(w, def.Status, struct {
		Error   string           `json:"error"`
		Code    Code             `json:"code"`
		Details []SubstateDetail `json:"details"`
	}{def.Message, def.Code, details})
}
