package config

import (
	"strings"
	"testing"
)

// LoadAppBaseURL is optional at startup: every failure is an error the caller
// turns into "logo routes answer 503", never a startup failure, and the error
// never echoes the raw value.
func TestLoadAppBaseURL(t *testing.T) {
	for _, tc := range []struct {
		name, env, value, want string
		ok                     bool
	}{
		{"https origin", "", "https://app.peopleflow.test", "https://app.peopleflow.test", true},
		{"trailing slash trimmed", "", "https://app.peopleflow.test/", "https://app.peopleflow.test", true},
		{"http outside production", "staging", "http://localhost:3000", "http://localhost:3000", true},
		{"unset", "", "", "", false},
		{"relative", "", "/media", "", false},
		{"no scheme", "", "app.peopleflow.test", "", false},
		{"ftp", "", "ftp://secret.test", "", false},
		{"path", "", "https://app.peopleflow.test/es", "", false},
		{"query", "", "https://app.peopleflow.test?x=1", "", false},
		{"credentials", "", "https://user:secret@app.peopleflow.test", "", false},
		{"http in production", "production", "http://app.peopleflow.test", "", false},
		{"https in production", "production", "https://app.peopleflow.test", "https://app.peopleflow.test", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{"APP_BASE_URL": tc.value, "APP_ENV": tc.env}
			got, err := LoadAppBaseURL(func(k string) string { return env[k] })
			if tc.ok != (err == nil) || got != tc.want {
				t.Fatalf("got %q, %v; want %q ok=%v", got, err, tc.want, tc.ok)
			}
			if err != nil && tc.value != "" && strings.Contains(err.Error(), tc.value) {
				t.Fatalf("error echoes the value: %v", err)
			}
		})
	}
}
