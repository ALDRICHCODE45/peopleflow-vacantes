// Command custommessage is the composition root for the Cognito Custom
// Message Lambda trigger (odd/tasks/cognito-custom-message.md T3): strict env
// validation, wiring of the account email adapter, and Lambda runtime start.
// No database, no AWS SDK client: the trigger only renders the email Cognito
// sends. Every failure is one static safe error — never an env value.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/url"
	"os"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/infrastructure/lambdacustommessage"
	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
)

// Environment variable names, shared with the API (runtime/config).
const (
	envAppEnv        = "APP_ENV"
	envAppBaseURL    = "APP_BASE_URL"
	envPostalAddress = "NOTIFICATIONS_EMAIL_POSTAL_ADDRESS"
)

// maxPostalAddressRunes bounds the legal line, as in the API config.
const maxPostalAddressRunes = 200

// config is the validated executable configuration.
type config struct {
	settings email.AccountSettings
}

// loadConfig validates APP_ENV, APP_BASE_URL and the optional postal address
// before anything is wired. APP_BASE_URL must be an absolute origin (no
// credentials, path, query or fragment), https in production and http(s) in
// local/test, like the API. An empty postal address leaves the renderer's
// placeholder. Error messages are static literals.
func loadConfig(getenv func(string) string) (config, error) {
	appEnv := strings.ToLower(strings.TrimSpace(getenv(envAppEnv)))
	switch appEnv {
	case "production", "local", "test":
	default:
		return config{}, errors.New("APP_ENV is required and must be exactly production, local, or test")
	}
	production := appEnv == "production"

	base, ok := parseOrigin(getenv(envAppBaseURL), production)
	if !ok {
		scheme := "http(s)"
		if production {
			scheme = "https"
		}
		return config{}, errors.New(envAppBaseURL + " must be an absolute " + scheme + " origin without credentials, path, query or fragment")
	}

	postal := strings.TrimSpace(getenv(envPostalAddress))
	if strings.IndexFunc(postal, unicode.IsControl) >= 0 || utf8.RuneCountInString(postal) > maxPostalAddressRunes {
		return config{}, errors.New(envPostalAddress + " must be one line of at most 200 characters")
	}

	return config{settings: email.AccountSettings{AppBaseURL: base, PostalAddress: postal}}, nil
}

// parseOrigin returns the origin without a trailing slash.
func parseOrigin(v string, production bool) (string, bool) {
	u, err := url.Parse(v)
	if v == "" || err != nil || u.Host == "" || u.Hostname() == "" || u.User != nil || u.Opaque != "" ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || strings.ContainsAny(v, "#?") ||
		(u.Path != "" && u.Path != "/") {
		return "", false
	}
	switch {
	case u.Scheme == "https":
	case u.Scheme == "http" && !production:
	default:
		return "", false
	}
	return strings.TrimRight(u.String(), "/"), true
}

// lambdaStarter starts the Lambda runtime; production resolves to lambda.Start.
type lambdaStarter func(handler any)

// run validates the configuration and hands the adapter's Handle to the
// starter. An invalid configuration must not block sign-up or password reset
// (S9): it logs one static record and starts passThrough instead, so Cognito
// sends the pool's own template; the error is still returned.
func run(_ context.Context, getenv func(string) string, start lambdaStarter) error {
	cfg, err := loadConfig(getenv)
	if err != nil {
		slog.Error("custom message executable failed; passing events through unchanged", "error", err)
		start(passThrough)
		return err
	}
	adapter := lambdacustommessage.NewAdapter(cfg.settings, slog.Default())
	start(adapter.Handle)
	return nil
}

// passThrough returns the event unchanged: Cognito keeps its default message.
func passThrough(_ context.Context, ev events.CognitoEventUserPoolsCustomMessage) (events.CognitoEventUserPoolsCustomMessage, error) {
	return ev, nil
}

// main is the process boundary. Inside Lambda, lambda.Start serves events and
// never returns; outside it, aws-lambda-go exits the process itself (status 1)
// because the runtime API is missing. The os.Exit below only covers a starter
// that returns after a configuration error.
func main() {
	if err := run(context.Background(), os.Getenv, lambda.Start); err != nil {
		os.Exit(1)
	}
}
