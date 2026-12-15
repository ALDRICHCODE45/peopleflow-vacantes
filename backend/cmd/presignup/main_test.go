// Tests for the PreSignUp Lambda composition root: strict environment
// configuration, static safe errors, and the validate-then-start wiring. The
// real Lambda runtime and AWS are never contacted; starter and loader are fakes.
package main

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"reflect"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/application/accountlink"
	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-sdk-go-v2/aws"
)

func getenvOverlay(overlay map[string]string) func(string) string {
	return func(key string) string { return overlay[key] }
}

func validOverlay() map[string]string {
	return map[string]string{
		"APP_ENV":                  "production",
		"PRESIGNUP_LINK_PROVIDERS": "Google,LinkedIn",
	}
}

func with(key, value string) map[string]string {
	m := validOverlay()
	m[key] = value
	return m
}

func without(key string) map[string]string {
	m := validOverlay()
	delete(m, key)
	return m
}

func TestLoadConfig(t *testing.T) {
	t.Run("valid", func(t *testing.T) {
		cfg, err := loadConfig(getenvOverlay(validOverlay()))
		if err != nil {
			t.Fatalf("loadConfig error = %v", err)
		}
		if !reflect.DeepEqual(cfg.providers, []string{"Google", "LinkedIn"}) {
			t.Errorf("providers = %q", cfg.providers)
		}
	})

	t.Run("spaces around names are trimmed", func(t *testing.T) {
		cfg, err := loadConfig(getenvOverlay(with("PRESIGNUP_LINK_PROVIDERS", " Google , LinkedIn ")))
		if err != nil || !reflect.DeepEqual(cfg.providers, []string{"Google", "LinkedIn"}) {
			t.Fatalf("got %q, %v", cfg.providers, err)
		}
	})

	t.Run("every APP_ENV", func(t *testing.T) {
		for _, appEnv := range []string{"production", "local", "test", " Production "} {
			if _, err := loadConfig(getenvOverlay(with("APP_ENV", appEnv))); err != nil {
				t.Errorf("APP_ENV=%q: %v", appEnv, err)
			}
		}
	})

	invalid := []struct {
		name    string
		env     map[string]string
		wantMsg string
		secret  string
	}{
		{"missing APP_ENV", without("APP_ENV"), "APP_ENV is required", ""},
		{"unknown APP_ENV", with("APP_ENV", "staging-secret-marker"), "APP_ENV is required", "staging-secret-marker"},
		{"missing providers", without("PRESIGNUP_LINK_PROVIDERS"), "PRESIGNUP_LINK_PROVIDERS is required", ""},
		{"blank providers", with("PRESIGNUP_LINK_PROVIDERS", "   "), "PRESIGNUP_LINK_PROVIDERS is required", ""},
		{"empty entry", with("PRESIGNUP_LINK_PROVIDERS", "Google,,LinkedIn"), "PRESIGNUP_LINK_PROVIDERS must list", ""},
		{"trailing comma", with("PRESIGNUP_LINK_PROVIDERS", "Google,"), "PRESIGNUP_LINK_PROVIDERS must list", ""},
		{"duplicate", with("PRESIGNUP_LINK_PROVIDERS", "Google,google-marker,GOOGLE"), "PRESIGNUP_LINK_PROVIDERS must list", "google-marker"},
		{"Cognito", with("PRESIGNUP_LINK_PROVIDERS", "Cognito"), "PRESIGNUP_LINK_PROVIDERS must list", ""},
		{"underscore", with("PRESIGNUP_LINK_PROVIDERS", "Goo_gle-marker"), "PRESIGNUP_LINK_PROVIDERS must list", "Goo_gle-marker"},
	}
	for _, tc := range invalid {
		t.Run(tc.name, func(t *testing.T) {
			_, err := loadConfig(getenvOverlay(tc.env))
			if err == nil {
				t.Fatal("loadConfig succeeded, want error")
			}
			if !strings.Contains(err.Error(), tc.wantMsg) {
				t.Errorf("error = %q, want it to contain %q", err, tc.wantMsg)
			}
			if tc.secret != "" && strings.Contains(err.Error(), tc.secret) {
				t.Error("error echoes the environment value")
			}
		})
	}
}

type recordingStarter struct {
	calls   int
	handler any
}

func (s *recordingStarter) start(handler any) {
	s.calls++
	s.handler = handler
}

type handlerFunc = func(context.Context, events.CognitoEventUserPoolsPreSignup) (events.CognitoEventUserPoolsPreSignup, error)

func okLoader(context.Context) (aws.Config, error) { return aws.Config{Region: "us-east-1"}, nil }

func failingLoader(context.Context) (aws.Config, error) {
	return aws.Config{}, errors.New("profile secret-marker missing")
}

func TestRun(t *testing.T) {
	assertDegraded := func(t *testing.T, starter recordingStarter) {
		t.Helper()
		if starter.calls != 1 {
			t.Fatalf("lambda started %d times, want 1", starter.calls)
		}
		handle, ok := starter.handler.(handlerFunc)
		if !ok {
			t.Fatalf("handler type = %T, want a Cognito pre sign-up handler", starter.handler)
		}
		var native events.CognitoEventUserPoolsPreSignup
		native.TriggerSource = "PreSignUp_SignUp"
		native.Request.UserAttributes = map[string]string{"email": "a@example.com"}
		out, err := handle(context.Background(), native)
		if err != nil || !reflect.DeepEqual(out, native) {
			t.Errorf("native sign-up: err %v, changed %v; want unchanged pass-through", err, !reflect.DeepEqual(out, native))
		}
		external := native
		external.TriggerSource = accountlink.TriggerExternalProvider
		if _, err := handle(context.Background(), external); !errors.Is(err, accountlink.ErrUnavailable) {
			t.Errorf("external sign-up err = %v, want ErrUnavailable (no unlinkable duplicate)", err)
		}
	}

	t.Run("invalid config starts degraded", func(t *testing.T) {
		var starter recordingStarter
		if err := run(context.Background(), getenvOverlay(without("PRESIGNUP_LINK_PROVIDERS")), okLoader, starter.start); err == nil {
			t.Fatal("run succeeded, want the configuration error")
		}
		assertDegraded(t, starter)
	})

	t.Run("aws config failure starts degraded with a static error", func(t *testing.T) {
		var starter recordingStarter
		err := run(context.Background(), getenvOverlay(validOverlay()), failingLoader, starter.start)
		if err == nil || strings.Contains(err.Error(), "secret-marker") {
			t.Fatalf("err = %v, want a static error", err)
		}
		assertDegraded(t, starter)
	})

	t.Run("degraded handler logs one safe line per invocation", func(t *testing.T) {
		var buf bytes.Buffer
		prev := slog.Default()
		slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
		t.Cleanup(func() { slog.SetDefault(prev) })

		for _, tc := range []struct {
			name     string
			env      map[string]string
			loader   awsLoader
			provider string
		}{
			{"invalid config", without("PRESIGNUP_LINK_PROVIDERS"), okLoader, `"provider":"other"`},
			{"aws config failure", validOverlay(), failingLoader, `"provider":"Google"`},
		} {
			t.Run(tc.name, func(t *testing.T) {
				var starter recordingStarter
				_ = run(context.Background(), getenvOverlay(tc.env), tc.loader, starter.start)
				handle := starter.handler.(handlerFunc)

				for _, source := range []string{accountlink.TriggerExternalProvider, "PreSignUp_SignUp"} {
					buf.Reset()
					var ev events.CognitoEventUserPoolsPreSignup
					ev.TriggerSource = source
					ev.UserPoolID = "us-east-1_poolmarker"
					ev.UserName = "Google_subjectmarker"
					ev.Request.UserAttributes = map[string]string{"email": "emailmarker@example.com", "email_verified": "true"}
					_, _ = handle(context.Background(), ev)

					got := buf.String()
					if strings.Count(got, "\n") != 1 {
						t.Fatalf("%s: want exactly one log line, got %q", source, got)
					}
					want := []string{`"outcome":"degraded"`, `"trigger_source":"` + source + `"`, `"provider":"none"`}
					if source == accountlink.TriggerExternalProvider {
						want[2] = tc.provider
					}
					for _, w := range want {
						if !strings.Contains(got, w) {
							t.Errorf("%s: log lacks %s: %s", source, w, got)
						}
					}
					for _, leak := range []string{"marker"} {
						if strings.Contains(got, leak) {
							t.Errorf("%s: log leaks event data: %s", source, got)
						}
					}
				}
			})
		}
	})

	t.Run("valid config starts the adapter handler once", func(t *testing.T) {
		var starter recordingStarter
		if err := run(context.Background(), getenvOverlay(validOverlay()), okLoader, starter.start); err != nil {
			t.Fatalf("run error = %v", err)
		}
		if starter.calls != 1 {
			t.Fatalf("lambda started %d times, want 1", starter.calls)
		}
		handle, ok := starter.handler.(handlerFunc)
		if !ok {
			t.Fatalf("handler type = %T, want the adapter's Handle method value", starter.handler)
		}
		// A native sign-up never reaches the directory: the wired handler
		// returns it unchanged without contacting AWS.
		var in events.CognitoEventUserPoolsPreSignup
		in.TriggerSource = "PreSignUp_SignUp"
		out, err := handle(context.Background(), in)
		if err != nil || !reflect.DeepEqual(out, in) {
			t.Fatalf("native sign-up: err %v", err)
		}
	})
}
