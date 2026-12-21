// Package lambdacustommessage adapts the AWS Cognito Custom Message Lambda
// trigger onto the account email renderer (notifications/email
// RenderAccount, odd/tasks/cognito-custom-message.md S1, S4, S9).
//
// The trigger never blocks a user (S9): an unsupported trigger source, a
// missing event parameter, a render failure or an unusable result returns
// the event unchanged with a nil error, so Cognito sends the pool's own
// Spanish template. Only Response.EmailSubject and Response.EmailMessage are
// ever set. Logs carry the trigger source and the outcome only — never
// emails, names, usernames, codes or other event data.
package lambdacustommessage

import (
	"context"
	"log/slog"
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aws/aws-lambda-go/events"
)

// maxEmailMessageChars is Cognito's documented limit for a custom email
// message; a longer result falls back to the pool template.
const maxEmailMessageChars = 20000

// Cognito Custom Message trigger sources.
const (
	sourceSignUp              = "CustomMessage_SignUp"
	sourceResendCode          = "CustomMessage_ResendCode"
	sourceForgotPassword      = "CustomMessage_ForgotPassword"
	sourceUpdateUserAttribute = "CustomMessage_UpdateUserAttribute"
	sourceVerifyUserAttribute = "CustomMessage_VerifyUserAttribute"
	sourceAdminCreateUser     = "CustomMessage_AdminCreateUser"
	sourceAuthentication      = "CustomMessage_Authentication"
)

// kinds maps the supported trigger sources to the account email kinds.
// Anything else (MFA/authentication codes, future sources) falls back.
var kinds = map[string]email.AccountKind{
	sourceSignUp:              email.AccountSignUp,
	sourceResendCode:          email.AccountResendCode,
	sourceForgotPassword:      email.AccountForgotPassword,
	sourceUpdateUserAttribute: email.AccountEmailChange,
	sourceVerifyUserAttribute: email.AccountEmailChange,
	sourceAdminCreateUser:     email.AccountInvitation,
}

// Log outcomes (fixed, low cardinality).
const (
	outcomeRendered    = "rendered"
	outcomeUnsupported = "fallback_unsupported_source"
	outcomeMissing     = "fallback_missing_parameter"
	outcomeRenderError = "fallback_render_error"
	outcomeUnusable    = "fallback_unusable_message"
)

// Adapter renders the account email of each supported Cognito event.
type Adapter struct {
	settings email.AccountSettings
	logger   *slog.Logger
}

// NewAdapter builds the adapter; a nil logger uses slog.Default.
func NewAdapter(settings email.AccountSettings, logger *slog.Logger) *Adapter {
	if logger == nil {
		logger = slog.Default()
	}
	return &Adapter{settings: settings, logger: logger}
}

// Handle sets the email subject and HTML message of a supported event and
// returns every other event unchanged. The error is always nil (S9).
func (a *Adapter) Handle(ctx context.Context, event events.CognitoEventUserPoolsCustomMessage) (events.CognitoEventUserPoolsCustomMessage, error) {
	kind, ok := kinds[event.TriggerSource]
	if !ok {
		a.log(ctx, event.TriggerSource, outcomeUnsupported)
		return event, nil
	}

	codeParam := event.Request.CodeParameter
	userParam := event.Request.UsernameParameter
	if strings.TrimSpace(codeParam) == "" || (kind == email.AccountInvitation && strings.TrimSpace(userParam) == "") {
		a.log(ctx, event.TriggerSource, outcomeMissing)
		return event, nil
	}

	view := email.AccountEmails[kind]
	view.Code = codeParam
	if kind == email.AccountInvitation {
		view.Line = strings.ReplaceAll(view.Line, email.AccountUsernamePlaceholder, userParam)
	}

	msg, err := email.RenderAccount(a.settings, view)
	if err != nil {
		a.log(ctx, event.TriggerSource, outcomeRenderError)
		return event, nil
	}
	// Cognito rejects a message without its placeholders, so a parameter the
	// renderer altered (e.g. whitespace cleanup) or an oversized message
	// falls back instead of failing the user's request.
	if !strings.Contains(msg.HTML, codeParam) ||
		(kind == email.AccountInvitation && !strings.Contains(msg.HTML, userParam)) ||
		len(msg.HTML) > maxEmailMessageChars {
		a.log(ctx, event.TriggerSource, outcomeUnusable)
		return event, nil
	}

	event.Response.EmailSubject = msg.Subject
	event.Response.EmailMessage = msg.HTML
	a.log(ctx, event.TriggerSource, outcomeRendered)
	return event, nil
}

// log writes the one fixed line per invocation. The trigger source is
// logged only when it is a known Cognito value, so no arbitrary input
// reaches the logs.
func (a *Adapter) log(ctx context.Context, source, outcome string) {
	if _, known := kinds[source]; !known && source != sourceAuthentication {
		source = "other"
	}
	a.logger.InfoContext(ctx, "cognito custom message", "trigger_source", source, "outcome", outcome)
}
