package clientportal

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/httpjson"
)

// Our own failures never spend the limit of a good token; everything else about it does.
func TestUse_WhatCountsAgainstAToken(t *testing.T) {
	token := strings.Repeat("A", 42) + "E"
	for name, c := range map[string]struct {
		failure error
		status  int
		after   int
	}{
		"the database fails": {errors.New("connection reset"), http.StatusInternalServerError, http.StatusOK},
		"a used link":        {ErrLinkUnavailable, http.StatusConflict, http.StatusTooManyRequests},
		"it works":           {nil, http.StatusOK, http.StatusTooManyRequests},
	} {
		t.Run(name, func(t *testing.T) {
			h := &Handler{limit: NewLimiter()}
			ask := func(failure error) int {
				w := httptest.NewRecorder()
				if _, ok := use(h, w, httptest.NewRequest(http.MethodGet, "/", nil), token, httpjson.CodeNotFound, func(context.Context, string) (struct{}, error) { return struct{}{}, failure }); ok {
					w.WriteHeader(http.StatusOK)
				}
				return w.Code
			}
			for i := range 300 {
				if status := ask(c.failure); status != c.status {
					t.Fatalf("request %d: %d", i+1, status)
				}
			}
			if status := ask(nil); status != c.after {
				t.Errorf("after 300: %d, want %d", status, c.after)
			}
		})
	}
}
