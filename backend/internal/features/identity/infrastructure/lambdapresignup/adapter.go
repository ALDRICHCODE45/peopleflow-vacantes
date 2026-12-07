// Package lambdapresignup adapts the AWS Cognito PreSignUp Lambda trigger
// onto the account linker (accountlink.Linker, odd/tasks/social-idps.md S1,
// S2, S3; design L5).
//
// A nil decision error returns the event unchanged, so Cognito continues the
// sign-up exactly as without the trigger (native sign-ups always do, S3).
// accountlink.ErrLinked and accountlink.ErrUnavailable are returned as is:
// Cognito stops the sign-up and reports "PreSignUp failed with error
// <token>." to the client, where the frontend maps the token to a notice.
// Logs carry the trigger source, the allow-listed provider name and the
// outcome only — never emails, usernames, subjects or other event data.
package lambdapresignup

import (
	"context"
	"log/slog"
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/application/accountlink"
	"github.com/aws/aws-lambda-go/events"
)

// Cognito PreSignUp trigger sources (logged verbatim; anything else is "other").
var knownSources = map[string]bool{
	"PreSignUp_SignUp":                  true,
	"PreSignUp_AdminCreateUser":         true,
	accountlink.TriggerExternalProvider: true,
}

// Adapter runs the linker for each PreSignUp event.
type Adapter struct {
	linker   *accountlink.Linker
	logger   *slog.Logger
	degraded bool
}

// NewAdapter builds the adapter; a nil logger uses slog.Default.
func NewAdapter(linker *accountlink.Linker, logger *slog.Logger) *Adapter {
	if logger == nil {
		logger = slog.Default()
	}
	return &Adapter{linker: linker, logger: logger}
}

// NewDegradedAdapter builds the handler of a misconfigured function: it
// never calls the linker's directory, stops federated sign-ups with
// accountlink.ErrUnavailable (no unlinkable duplicate) and passes every other
// event through unchanged (S3), logging the same fixed line with outcome
// "degraded". linker only resolves allow-listed provider names for the log
// and may be nil when the configuration has none (every provider is then
// "other"). A nil logger uses slog.Default.
func NewDegradedAdapter(linker *accountlink.Linker, logger *slog.Logger) *Adapter {
	a := NewAdapter(linker, logger)
	a.degraded = true
	return a
}

// Handle maps the event to an accountlink.Request and returns the event
// unchanged when the linker lets the sign-up continue, or the linker's
// static error when it stops it.
func (a *Adapter) Handle(ctx context.Context, event events.CognitoEventUserPoolsPreSignup) (events.CognitoEventUserPoolsPreSignup, error) {
	if a.degraded {
		a.log(ctx, event, accountlink.OutcomeDegraded)
		if event.TriggerSource == accountlink.TriggerExternalProvider {
			return event, accountlink.ErrUnavailable
		}
		return event, nil
	}
	attrs := event.Request.UserAttributes
	req := accountlink.Request{
		TriggerSource: event.TriggerSource,
		UserPoolID:    event.UserPoolID,
		UserName:      event.UserName,
		Email:         attrs["email"],
		EmailVerified: strings.EqualFold(attrs["email_verified"], "true"),
	}

	outcome, err := a.linker.Decide(ctx, req)
	a.log(ctx, event, outcome)
	if err != nil {
		return event, err
	}
	return event, nil
}

// log writes the one fixed line per invocation. Only known trigger sources
// and allow-listed provider names reach the logs.
func (a *Adapter) log(ctx context.Context, event events.CognitoEventUserPoolsPreSignup, outcome accountlink.Outcome) {
	source := event.TriggerSource
	if !knownSources[source] {
		source = "other"
	}
	provider := "none"
	if source == accountlink.TriggerExternalProvider {
		if a.linker == nil {
			provider = "other"
		} else if p, ok := a.linker.Provider(event.UserName); ok {
			provider = p
		} else {
			provider = "other"
		}
	}
	a.logger.InfoContext(ctx, "cognito pre sign-up", "trigger_source", source, "provider", provider, "outcome", string(outcome))
}
