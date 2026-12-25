package httpjson

import (
	"errors"
	"io"
	"net/http"
)

// ReadBody returns the raw request body, or answers the error itself and returns false.
func ReadBody(w http.ResponseWriter, r *http.Request, limit int64) ([]byte, bool) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		code := CodeInvalidRequest
		var large *http.MaxBytesError
		if errors.As(err, &large) {
			code = CodePayloadTooLarge
		}
		WriteCatalogError(w, Resolve(code))
		return nil, false
	}
	return body, true
}
