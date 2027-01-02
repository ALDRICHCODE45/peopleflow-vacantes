package httpjson

import "net/http"

const (
	CodeStageSkipNotAllowed              Code = "stage_skip_not_allowed"
	CodePlacementExitReasonRequired      Code = "placement_exit_reason_required"
	CodeVacancyNotPublished              Code = "vacancy_not_published"
	CodeBoardTooLarge                    Code = "board_too_large"
	CodeStageChangeRequiresEmptyPipeline Code = "stage_change_requires_empty_pipeline"
	CodeStageNeedsPending                Code = "stage_needs_pending"
	CodeStageNeedsForbidden              Code = "stage_needs_forbidden"
)

func MovementErrorCodes() []Code {
	return []Code{CodeStageSkipNotAllowed, CodePlacementExitReasonRequired, CodeVacancyNotPublished, CodeBoardTooLarge, CodeStageChangeRequiresEmptyPipeline, CodeStageNeedsPending, CodeStageNeedsForbidden}
}
func resolveMovementError(code Code) (Definition, bool) {
	switch code {
	case CodeStageSkipNotAllowed:
		return Definition{code, 409, "stage skip not allowed"}, true
	case CodePlacementExitReasonRequired:
		return Definition{code, 409, "placement exit reason required"}, true
	case CodeVacancyNotPublished:
		return Definition{code, 409, "vacancy not published"}, true
	case CodeBoardTooLarge:
		return Definition{code, 422, "board too large"}, true
	case CodeStageChangeRequiresEmptyPipeline:
		return Definition{code, 409, "stage change requires empty pipeline"}, true
	case CodeStageNeedsPending:
		return Definition{code, 409, "stage needs pending"}, true
	case CodeStageNeedsForbidden:
		return Definition{code, 403, "cannot skip stage needs"}, true
	default:
		return Definition{}, false
	}
}

// WriteStageNeedsPending says what somebody lacks to leave their column (process-locks-v1 K3).
func WriteStageNeedsPending(w http.ResponseWriter, data any) {
	def := Resolve(CodeStageNeedsPending)
	recordCatalogCode(w, def.Code)
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code, Data: data})
}
