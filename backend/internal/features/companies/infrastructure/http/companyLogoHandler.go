package http

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/application/usecases"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/companies/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
	"github.com/google/uuid"
)

// maxLogoBodyBytes caps the {"media_id":"<uuid>"} body; anything larger is 413.
const maxLogoBodyBytes = 4096

// errLogoBodyMalformed marks any body that is not exactly {"media_id":"<string>"}.
var errLogoBodyMalformed = errors.New("malformed logo body")

// putLogo implements PUT /v2/me/company/logo (odd/tasks/company-logo-upload.md
// S5). The router mounts it behind NoStore + requireAuth + requireOwner.
//
//   - body not exactly one object with the single key media_id holding a string
//     (unknown/duplicate keys, other types, trailing data) → 400 invalid_request
//   - media_id not a canonical 36-char UUID, or not a logo media of the
//     caller's company → 400 validation_error [{media_id, invalid}]
//   - APP_BASE_URL unset or invalid → 503 service_unavailable
//   - success → 200 {"logo_url","logo_media_id","updated_at"}
func (h *CompanyHandler) putLogo(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	raw, err := decodeLogoBody(w, r)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodePayloadTooLarge))
			return
		}
		httpjson.WriteCatalogError(w, httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeInvalidRequest), "invalid JSON body"))
		return
	}
	mediaID, err := uuid.Parse(raw)
	if err != nil || len(raw) != 36 {
		writeLogoMediaInvalid(w)
		return
	}
	logo, err := h.service.SetCompanyLogo(r.Context(), cc.CompanyID, cc.UserID, mediaID)
	if err != nil {
		writeLogoError(w, r, err, "set company logo failed")
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, logo)
}

// deleteLogo implements DELETE /v2/me/company/logo (S6): 204, idempotent. The
// request body is ignored.
func (h *CompanyHandler) deleteLogo(w http.ResponseWriter, r *http.Request) {
	cc, ok := requireCompanyContext(w, r)
	if !ok {
		return
	}
	if err := h.service.ClearCompanyLogo(r.Context(), cc.CompanyID, cc.UserID); err != nil {
		writeLogoError(w, r, err, "clear company logo failed")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// decodeLogoBody walks the JSON tokens so the body is strict: one object, the
// single exact key media_id (encoding/json would match keys case-insensitively
// and keep the last duplicate), a string value, nothing after it.
func decodeLogoBody(w http.ResponseWriter, r *http.Request) (string, error) {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxLogoBodyBytes))
	expect := func(want json.Delim) error {
		tok, err := dec.Token()
		if err != nil {
			return err
		}
		if d, ok := tok.(json.Delim); !ok || d != want {
			return errLogoBodyMalformed
		}
		return nil
	}
	if err := expect('{'); err != nil {
		return "", err
	}
	tok, err := dec.Token()
	if err != nil {
		return "", err
	}
	if key, ok := tok.(string); !ok || key != "media_id" {
		return "", errLogoBodyMalformed
	}
	tok, err = dec.Token()
	if err != nil {
		return "", err
	}
	value, ok := tok.(string)
	if !ok {
		return "", errLogoBodyMalformed
	}
	if err := expect('}'); err != nil {
		return "", err
	}
	if _, err := dec.Token(); err != io.EOF {
		if err == nil {
			err = errLogoBodyMalformed
		}
		return "", err
	}
	return value, nil
}

func writeLogoMediaInvalid(w http.ResponseWriter) {
	httpjson.WriteValidationError(w, []httpjson.ValidationField{{Field: "media_id", Code: "invalid"}})
}

func writeLogoError(w http.ResponseWriter, r *http.Request, err error, msg string) {
	switch {
	case errors.Is(err, entities.ErrCompanyLogoMediaInvalid):
		writeLogoMediaInvalid(w)
	case errors.Is(err, usecases.ErrCompanyLogoUnavailable):
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeServiceUnavailable))
	case errors.Is(err, entities.ErrCompanyNotFound):
		httpjson.WriteCatalogError(w, httpjson.SafeMessage(httpjson.Resolve(httpjson.CodeNotFound), err.Error()))
	default:
		logCompanyInternalError(r, msg)
		httpjson.WriteCatalogError(w, httpjson.Resolve(httpjson.CodeInternalError))
	}
}
