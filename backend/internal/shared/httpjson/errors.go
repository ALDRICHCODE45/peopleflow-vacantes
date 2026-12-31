package httpjson

import "net/http"

// Code is the stable V1 error-code type.
type Code string

// V1 catalog constants.
const (
	CodeInvalidRequest          Code = "invalid_request"
	CodeInvalidStatusTransition Code = "invalid_status_transition"
	CodeUnauthenticated         Code = "unauthenticated"
	CodeForbidden               Code = "forbidden"
	CodeCompanyInactive         Code = "company_inactive"
	CodeNotFound                Code = "not_found"
	CodeConflict                Code = "conflict"
	CodeCompanyNotActive        Code = "company_not_active"
	CodeIndustryUnavailable     Code = "industry_unavailable"
	CodeAlreadyExists           Code = "already_exists"
	CodePayloadTooLarge         Code = "payload_too_large"
	CodeMethodNotAllowed        Code = "method_not_allowed"
	CodeServiceUnavailable      Code = "service_unavailable"
	CodeInternalError           Code = "internal_error"
	CodeValidationError         Code = "validation_error"
	CodeEmptyPatch              Code = "empty_patch"
	CodeIdempotencyKeyRequired  Code = "idempotency_key_required"
	CodeInvalidIdempotencyKey   Code = "invalid_idempotency_key"
	CodeIdempotencyConflict     Code = "idempotency_conflict"
	CodeVersionConflict         Code = "version_conflict"
	CodePreconditionRequired    Code = "precondition_required"
	CodePreconditionFailed      Code = "precondition_failed"
	CodeRequesterAlreadyExists  Code = "requester_already_exists"
)

// ErrorCatalogVersion is the stable catalog version identifier.
const ErrorCatalogVersion = 1

// ErrorEnvelope is the stable V1 response shape.
type ErrorEnvelope struct {
	Error string `json:"error"`
	Code  Code   `json:"code"`
	Data  any    `json:"data,omitempty"`
}

// Definition describes one stable catalog entry.
type Definition struct {
	Code    Code
	Status  int
	Message string
}

// Resolve returns the definition for code. Unknown codes are fail-closed to internal_error/500.
func Resolve(code Code) Definition {
	switch code {
	case CodeInvalidRequest:
		return Definition{code, http.StatusBadRequest, "invalid request"}
	case CodeInvalidCursor:
		return Definition{code, http.StatusBadRequest, "invalid cursor"}
	case CodeValidationError:
		return Definition{code, http.StatusBadRequest, "validation failed"}
	case CodeEmptyPatch:
		return Definition{code, http.StatusBadRequest, "patch fields must not be empty"}
	case CodeIdempotencyKeyRequired:
		return Definition{code, http.StatusBadRequest, "idempotency key required"}
	case CodeInvalidIdempotencyKey:
		return Definition{code, http.StatusBadRequest, "invalid idempotency key"}
	case CodeIdempotencyConflict:
		return Definition{code, http.StatusConflict, "idempotency conflict"}
	case CodeVersionConflict:
		return Definition{code, http.StatusPreconditionFailed, "draft version conflict"}
	case CodePreconditionFailed:
		return Definition{code, http.StatusPreconditionFailed, "precondition failed"}
	case CodePreconditionRequired:
		return Definition{code, http.StatusPreconditionRequired, "precondition required"}
	case CodeInvalidStatusTransition:
		return Definition{code, http.StatusBadRequest, "invalid status transition"}
	case CodeUnauthenticated:
		return Definition{code, http.StatusUnauthorized, "unauthenticated"}
	case CodeForbidden:
		return Definition{code, http.StatusForbidden, "forbidden"}
	case CodeCompanyInactive:
		return Definition{code, http.StatusForbidden, "company is inactive"}
	case CodeNotFound:
		return Definition{code, http.StatusNotFound, "not found"}
	case CodeCommitmentChangeRequiresRenegotiation:
		return Definition{code, 409, "commitment change requires renegotiation"}
	case CodeCommitmentUnchanged:
		return Definition{code, 409, "commitment unchanged"}
	case CodeCommitmentNoteRequired:
		return Definition{code, 422, "commitment note required"}
	case CodeDeliveryNotConfigured:
		return Definition{code, 409, "delivery not configured"}
	case CodeTeamAccessEnded:
		return Definition{code, http.StatusNotFound, "team access ended"}
	case CodeConflict:
		return Definition{code, http.StatusConflict, "resource conflict"}
	case CodeCompanyNotActive:
		return Definition{code, http.StatusConflict, "company is not active"}
	case CodeIndustryUnavailable:
		return Definition{code, http.StatusConflict, "industry unavailable"}
	case CodeAlreadyExists:
		return Definition{code, http.StatusConflict, "resource already exists"}
	case CodePayloadTooLarge:
		return Definition{code, http.StatusRequestEntityTooLarge, "payload too large"}
	case CodeMethodNotAllowed:
		return Definition{code, http.StatusMethodNotAllowed, "method not allowed"}
	case CodeServiceUnavailable:
		return Definition{code, http.StatusServiceUnavailable, "service unavailable"}
	case CodeRequesterAlreadyExists:
		return Definition{code, http.StatusConflict, "requester already exists"}
	case CodeInternalError:
		return Definition{code, http.StatusInternalServerError, "an internal error occurred"}
	default:
		if def, ok := resolveTeamError(code); ok {
			return def
		}
		if def, ok := resolveSavedJobError(code); ok {
			return def
		}
		if def, ok := resolveTalentBaseError(code); ok {
			return def
		}
		if def, ok := resolveAuditError(code); ok {
			return def
		}
		if def, ok := resolveMetricsError(code); ok {
			return def
		}
		if def, ok := resolveRateLimitError(code); ok {
			return def
		}
		if def, ok := resolvePsychometricError(code); ok {
			return def
		}
		if def, ok := resolveManualIntakeError(code); ok {
			return def
		}
		if def, ok := resolveLifecycleError(code); ok {
			return def
		}
		if def, ok := resolveReplacementError(code); ok {
			return def
		}
		if def, ok := resolveDocumentError(code); ok {
			return def
		}
		if def, ok := resolveGeoError(code); ok {
			return def
		}
		if def, ok := resolveColumnError(code); ok {
			return def
		}
		if def, ok := resolveFulfillmentError(code); ok {
			return def
		}
		if def, ok := resolveSubstateError(code); ok {
			return def
		}
		if def, ok := resolveDiscardError(code); ok {
			return def
		}
		if def, ok := resolveMovementError(code); ok {
			return def
		}
		if def, ok := resolveApplicationError(code); ok {
			return def
		}
		if def, ok := resolveCompanyMemberError(code); ok {
			return def
		}
		if def, ok := resolveNotificationError(code); ok {
			return def
		}
		if def, ok := resolveStakeholderError(code); ok {
			return def
		}
		if def, ok := resolveIdentityError(code); ok {
			return def
		}
		if def, ok := resolvePipelineError(code); ok {
			return def
		}
		if def, ok := resolveSiteError(code); ok {
			return def
		}
		if def, ok := resolvePublicationError(code); ok {
			return def
		}
		if def, ok := resolveClientError(code); ok {
			return def
		}
		if def, ok := resolveSubmissionError(code); ok {
			return def
		}
		if def, ok := resolvePortalError(code); ok {
			return def
		}
		if def, ok := resolveInterviewError(code); ok {
			return def
		}
		if def, ok := resolveVacancyProcessError(code); ok {
			return def
		}
		if def, ok := resolveProcessTemplateError(code); ok {
			return def
		}
		if def, ok := resolveAutomationError(code); ok {
			return def
		}
		if def, ok := resolveApprovalError(code); ok {
			return def
		}
		return Definition{CodeInternalError, http.StatusInternalServerError, "an internal error occurred"}
	}
}

// ListCodes returns a fresh ordered slice of the pinned baseline V1 codes.
// Additive extension codes are listed by PipelineErrorCodes, PublicationErrorCodes and IdentityErrorCodes.
func ListCodes() []Code {
	return []Code{
		CodeInvalidRequest, CodeInvalidStatusTransition, CodeUnauthenticated,
		CodeForbidden, CodeCompanyInactive, CodeNotFound, CodeConflict,
		CodeCompanyNotActive, CodeIndustryUnavailable, CodeAlreadyExists,
		CodePayloadTooLarge, CodeMethodNotAllowed, CodeServiceUnavailable,
		CodeValidationError, CodeEmptyPatch, CodeIdempotencyKeyRequired,
		CodeInvalidIdempotencyKey, CodeIdempotencyConflict, CodeVersionConflict,
		CodePreconditionRequired, CodeRequesterAlreadyExists, CodeInternalError,
	}
}

// CatalogCodeRecorder is an optional http.ResponseWriter capability used by
// request-observability middleware to capture the canonical catalog code of
// the last normalized catalog error written. It carries only the closed,
// bounded V1 code string — never definitions, messages, data, raw errors, or
// any other response detail. Ordinary writers without this capability are
// unaffected.
type CatalogCodeRecorder interface {
	RecordCatalogCode(code string)
}

// recordCatalogCode propagates the already-normalized code to the optional
// capability, if present.
func recordCatalogCode(w http.ResponseWriter, code Code) {
	if rec, ok := w.(CatalogCodeRecorder); ok {
		rec.RecordCatalogCode(string(code))
	}
}

// WriteCatalogError writes a normalized catalog error without data.
func WriteCatalogError(w http.ResponseWriter, def Definition) {
	def = normalizeDefinition(def)
	recordCatalogCode(w, def.Code)
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code})
}

// WriteCatalogErrorData writes a normalized catalog error with safe conflict data.
func WriteCatalogErrorData(w http.ResponseWriter, def Definition, data any) {
	def = normalizeDefinition(def)
	recordCatalogCode(w, def.Code)
	if def.Code != CodeConflict {
		data = nil
	}
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code, Data: data})
}

func normalizeDefinition(def Definition) Definition {
	canonical := Resolve(def.Code)
	if canonical.Code != def.Code || canonical.Status != def.Status || def.Code == CodeInternalError {
		return Resolve(CodeInternalError)
	}
	if def.Message == "" {
		def.Message = canonical.Message
	}
	return def
}

// SafeMessage substitutes msgOverride for Message. Empty falls back to original.
// For internal_error the message is always generic.
func SafeMessage(def Definition, msgOverride string) Definition {
	if def.Code == CodeInternalError {
		return Definition{def.Code, def.Status, "an internal error occurred"}
	}
	if msgOverride == "" {
		msgOverride = def.Message
	}
	return Definition{def.Code, def.Status, msgOverride}
}
