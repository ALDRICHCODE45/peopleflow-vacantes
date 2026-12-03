// Tests for the Custom Message Lambda composition root: strict environment
// configuration, static safe errors, and the validate-then-start wiring. The
// real Lambda runtime is never contacted; the starter is a fake.
package main

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/infrastructure/lambdacustommessage"
	"github.com/aws/aws-lambda-go/events"
)

func getenvOverlay(overlay map[string]string) func(string) string {
	return func(key string) string { return overlay[key] }
}

func validOverlay() map[string]string {
	return map[string]string{
		"APP_ENV":                            "production",
		"APP_BASE_URL":                       "https://app.example.test",
		"NOTIFICATIONS_EMAIL_POSTAL_ADDRESS": "Av. Siempre Viva 742, CDMX",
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
	t.Run("valid production", func(t *testing.T) {
		cfg, err := loadConfig(getenvOverlay(validOverlay()))
		if err != nil {
			t.Fatalf("loadConfig error = %v", err)
		}
		if cfg.settings.AppBaseURL != "https://app.example.test" || cfg.settings.PostalAddress != "Av. Siempre Viva 742, CDMX" {
			t.Errorf("settings = %+v", cfg.settings)
		}
	})

	t.Run("trailing slash is trimmed", func(t *testing.T) {
		cfg, err := loadConfig(getenvOverlay(with("APP_BASE_URL", "https://app.example.test/")))
		if err != nil || cfg.settings.AppBaseURL != "https://app.example.test" {
			t.Fatalf("got %q, %v", cfg.settings.AppBaseURL, err)
		}
	})

	t.Run("postal address is optional", func(t *testing.T) {
		for _, env := range []map[string]string{without("NOTIFICATIONS_EMAIL_POSTAL_ADDRESS"), with("NOTIFICATIONS_EMAIL_POSTAL_ADDRESS", "   ")} {
			cfg, err := loadConfig(getenvOverlay(env))
			if err != nil {
				t.Fatalf("loadConfig error = %v", err)
			}
			if cfg.settings.PostalAddress != "" {
				t.Errorf("postal address = %q, want empty (renderer placeholder)", cfg.settings.PostalAddress)
			}
		}
	})

	t.Run("http allowed outside production", func(t *testing.T) {
		for _, appEnv := range []string{"local", "test"} {
			env := with("APP_BASE_URL", "http://localhost:5173")
			env["APP_ENV"] = appEnv
			if _, err := loadConfig(getenvOverlay(env)); err != nil {
				t.Errorf("APP_ENV=%s: loadConfig error = %v", appEnv, err)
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
		{"missing APP_BASE_URL", without("APP_BASE_URL"), "APP_BASE_URL must be an absolute https origin", ""},
		{"relative APP_BASE_URL", with("APP_BASE_URL", "app.example.test"), "APP_BASE_URL must be an absolute https origin", "app.example.test"},
		{"http in production", with("APP_BASE_URL", "http://app.example.test"), "APP_BASE_URL must be an absolute https origin", "app.example.test"},
		{"path", with("APP_BASE_URL", "https://app.example.test/x"), "APP_BASE_URL must be an absolute https origin", "app.example.test"},
		{"query", with("APP_BASE_URL", "https://app.example.test?q=1"), "APP_BASE_URL must be an absolute https origin", "app.example.test"},
		{"credentials", with("APP_BASE_URL", "https://user:pw-marker@app.example.test"), "APP_BASE_URL must be an absolute https origin", "pw-marker"},
		{"ftp scheme", with("APP_BASE_URL", "ftp://app.example.test"), "APP_BASE_URL must be an absolute https origin", "app.example.test"},
		{"multi-line postal address", with("NOTIFICATIONS_EMAIL_POSTAL_ADDRESS", "a\nb-marker"), "NOTIFICATIONS_EMAIL_POSTAL_ADDRESS must be one line", "b-marker"},
		{"long postal address", with("NOTIFICATIONS_EMAIL_POSTAL_ADDRESS", strings.Repeat("x", 201)), "NOTIFICATIONS_EMAIL_POSTAL_ADDRESS must be one line", "xxxxxxxxxx"},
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

	t.Run("http rejected outside production names http(s)", func(t *testing.T) {
		env := with("APP_BASE_URL", "localhost:5173")
		env["APP_ENV"] = "local"
		_, err := loadConfig(getenvOverlay(env))
		if err == nil || !strings.Contains(err.Error(), "APP_BASE_URL must be an absolute http(s) origin") {
			t.Fatalf("error = %v", err)
		}
	})
}

type recordingStarter struct {
	calls   int
	handler any
}

func (s *recordingStarter) start(handler any) {
	s.calls++
	s.handler = handler
}

func TestRun(t *testing.T) {
	// S9: a bad configuration must never block sign-up or password reset, so
	// the runtime still starts with a pass-through handler (Cognito then sends
	// the pool's own Spanish template) and run reports the error.
	t.Run("invalid config starts a pass-through handler", func(t *testing.T) {
		var starter recordingStarter
		if err := run(context.Background(), getenvOverlay(without("APP_BASE_URL")), starter.start); err == nil {
			t.Fatal("run succeeded, want the configuration error")
		}
		if starter.calls != 1 {
			t.Fatalf("lambda started %d times, want 1", starter.calls)
		}
		handle, ok := starter.handler.(func(context.Context, events.CognitoEventUserPoolsCustomMessage) (events.CognitoEventUserPoolsCustomMessage, error))
		if !ok {
			t.Fatalf("handler type = %T, want a Cognito custom message handler", starter.handler)
		}
		var in events.CognitoEventUserPoolsCustomMessage
		in.TriggerSource = "CustomMessage_ForgotPassword"
		in.Request.CodeParameter = "{####}"
		in.Response.SMSMessage = "sms"
		out, err := handle(context.Background(), in)
		if err != nil {
			t.Fatalf("pass-through handler error = %v, want nil", err)
		}
		if !reflect.DeepEqual(out, in) {
			t.Errorf("pass-through handler changed the event: %+v", out.Response)
		}
	})

	t.Run("valid config starts the adapter handler once", func(t *testing.T) {
		var starter recordingStarter
		if err := run(context.Background(), getenvOverlay(validOverlay()), starter.start); err != nil {
			t.Fatalf("run error = %v", err)
		}
		if starter.calls != 1 {
			t.Fatalf("lambda started %d times, want 1", starter.calls)
		}
		handle, ok := starter.handler.(func(context.Context, events.CognitoEventUserPoolsCustomMessage) (events.CognitoEventUserPoolsCustomMessage, error))
		if !ok {
			t.Fatalf("handler type = %T, want the adapter's Handle method value", starter.handler)
		}

		var in events.CognitoEventUserPoolsCustomMessage
		in.TriggerSource = "CustomMessage_ForgotPassword"
		in.Request.CodeParameter = "{####}"
		out, err := handle(context.Background(), in)
		if err != nil {
			t.Fatal(err)
		}
		if out.Response.EmailSubject != "Restablece tu contraseña de PeopleFlow" ||
			!strings.Contains(out.Response.EmailMessage, "Av. Siempre Viva 742, CDMX") {
			t.Errorf("wired handler did not render with the configured settings: subject %q", out.Response.EmailSubject)
		}
	})
}

// Compile-time check that the adapter's Handle is a valid lambda.Start handler shape.
var _ func(context.Context, events.CognitoEventUserPoolsCustomMessage) (events.CognitoEventUserPoolsCustomMessage, error) = (*lambdacustommessage.Adapter)(nil).Handle
