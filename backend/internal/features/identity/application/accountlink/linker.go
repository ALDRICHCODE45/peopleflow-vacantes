// Package accountlink decides whether a federated (social) sign-up must be
// linked to an existing native Cognito account (odd/tasks/social-idps.md S1,
// S2, S3; design L5).
//
// Only PreSignUp_ExternalProvider events are considered (S3). A link happens
// only when the provider asserts a verified email and exactly one native user
// with that email is CONFIRMED with email_verified=true (S2); every other case
// passes through and Cognito continues the sign-up unchanged.
//
// After a link the sign-up is stopped with ErrLinked so Cognito does not also
// create a separate federated user; the user retries and signs in as the
// native user (S4). A directory failure stops the sign-up with ErrUnavailable
// instead of passing through: a federated user created now would never reach
// PreSignUp again and could no longer be linked. Both error messages are
// static tokens and a contract with the frontend notice.
package accountlink

import (
	"context"
	"errors"
	"strings"
	"time"
)

// StatusConfirmed is Cognito's UserStatus of a confirmed native user.
const StatusConfirmed = "CONFIRMED"

// TriggerExternalProvider is the PreSignUp trigger source of a federated sign-up.
const TriggerExternalProvider = "PreSignUp_ExternalProvider"

// SafetyMargin is kept free before the invocation deadline. Each directory
// call must end SafetyMargin before the deadline of the context Decide gets
// (in Lambda, the invocation deadline; Cognito allows the trigger 5 s), so
// Decide has time to return its static error and the adapter to log before
// the platform times the invocation out.
const SafetyMargin = 500 * time.Millisecond

// cognitoProvider is the reserved provider name of native users.
const cognitoProvider = "Cognito"

var (
	// ErrLinked stops the sign-up after a successful link.
	ErrLinked = errors.New("account_linked")
	// ErrUnavailable stops the sign-up when the directory lookup or link fails.
	ErrUnavailable = errors.New("account_link_unavailable")
)

// Outcome is the fixed, low-cardinality result of a decision (safe to log).
type Outcome string

// Decision outcomes.
const (
	OutcomeLinked           Outcome = "linked"
	OutcomeNotExternal      Outcome = "pass_not_external"
	OutcomeEmailNotVerified Outcome = "pass_email_not_verified"
	OutcomeUnknownProvider  Outcome = "pass_unknown_provider"
	OutcomeNoNativeUser     Outcome = "pass_no_native_user"
	OutcomeAmbiguous        Outcome = "pass_ambiguous"
	OutcomeLookupFailed     Outcome = "lookup_failed"
	OutcomeLinkFailed       Outcome = "link_failed"
	// OutcomeDegraded is logged by a misconfigured function, which decides
	// nothing: federated sign-ups stop with ErrUnavailable, others pass.
	OutcomeDegraded Outcome = "degraded"
)

// NativeUser is a user pool user found by email.
type NativeUser struct {
	Username      string
	Status        string
	EmailVerified bool
}

// Directory is the user pool port.
type Directory interface {
	// FindByEmail lists the pool users whose email equals email.
	FindByEmail(ctx context.Context, poolID, email string) ([]NativeUser, error)
	// Link attaches the provider identity (provider, subject) to the native user.
	Link(ctx context.Context, poolID, nativeUsername, provider, subject string) error
}

// Request is the provider-neutral view of a PreSignUp event.
type Request struct {
	TriggerSource string
	UserPoolID    string
	// UserName is Cognito's federated user name: "<Provider>_<subject>".
	UserName      string
	Email         string
	EmailVerified bool
}

// Linker applies the linking rules over a Directory.
type Linker struct {
	dir Directory
	// providers maps the lower-cased provider name to its canonical name.
	providers map[string]string
}

// NewLinker validates the allow-listed provider names (the pool's IdP names,
// canonical case): non-empty, unique case-insensitively, not "Cognito" and
// without "_" (the user name separator).
func NewLinker(dir Directory, providers []string) (*Linker, error) {
	if dir == nil {
		return nil, errors.New("accountlink: directory is required")
	}
	if len(providers) == 0 {
		return nil, errors.New("accountlink: at least one provider is required")
	}
	m := make(map[string]string, len(providers))
	for _, p := range providers {
		key := strings.ToLower(p)
		switch {
		case strings.TrimSpace(p) == "" || p != strings.TrimSpace(p):
			return nil, errors.New("accountlink: provider names must be non-empty and trimmed")
		case strings.Contains(p, "_"):
			return nil, errors.New("accountlink: provider names must not contain an underscore")
		case key == strings.ToLower(cognitoProvider):
			return nil, errors.New("accountlink: Cognito is not a linkable provider")
		}
		if _, dup := m[key]; dup {
			return nil, errors.New("accountlink: duplicate provider name")
		}
		m[key] = p
	}
	return &Linker{dir: dir, providers: m}, nil
}

// Provider returns the canonical allow-listed provider of a federated user
// name ("<Provider>_<subject>"), or false. Safe to log: the result is one of
// the configured names, never request data.
func (l *Linker) Provider(userName string) (string, bool) {
	provider, _, ok := l.split(userName)
	return provider, ok
}

// split matches the user name prefix before the first "_" case-insensitively
// against the allow-list; the subject is the non-empty rest.
func (l *Linker) split(userName string) (provider, subject string, ok bool) {
	prefix, subject, found := strings.Cut(userName, "_")
	provider, known := l.providers[strings.ToLower(prefix)]
	if !found || !known || subject == "" {
		return "", "", false
	}
	return provider, subject, true
}

// callContext bounds one directory call to the deadline of ctx minus
// SafetyMargin. A context without a deadline is returned unbounded. ok is
// false when no budget is left; the call must then not be made.
func callContext(ctx context.Context) (callCtx context.Context, cancel context.CancelFunc, ok bool) {
	deadline, has := ctx.Deadline()
	if !has {
		return ctx, func() {}, ctx.Err() == nil
	}
	callCtx, cancel = context.WithDeadline(ctx, deadline.Add(-SafetyMargin))
	if callCtx.Err() != nil {
		cancel()
		return nil, nil, false
	}
	return callCtx, cancel, true
}

// find and link run one bounded directory call each (callContext).
func (l *Linker) find(ctx context.Context, poolID, email string) ([]NativeUser, error) {
	callCtx, cancel, ok := callContext(ctx)
	if !ok {
		return nil, context.DeadlineExceeded
	}
	defer cancel()
	return l.dir.FindByEmail(callCtx, poolID, email)
}

func (l *Linker) link(ctx context.Context, poolID, nativeUsername, provider, subject string) error {
	callCtx, cancel, ok := callContext(ctx)
	if !ok {
		return context.DeadlineExceeded
	}
	defer cancel()
	return l.dir.Link(callCtx, poolID, nativeUsername, provider, subject)
}

// Decide applies the rules to one PreSignUp request. A nil error means
// Cognito continues the sign-up; ErrLinked and ErrUnavailable stop it. Each
// directory call is bounded by the deadline of ctx minus SafetyMargin; one
// that runs out of budget (or would start without any) is a failure, so
// ErrUnavailable is returned before the deadline.
func (l *Linker) Decide(ctx context.Context, req Request) (Outcome, error) {
	if req.TriggerSource != TriggerExternalProvider {
		return OutcomeNotExternal, nil
	}
	// The email goes into a ListUsers filter string; a quote or backslash
	// cannot be filtered safely, so such an email is never linked.
	if !req.EmailVerified || req.Email == "" || strings.ContainsAny(req.Email, `"\`) {
		return OutcomeEmailNotVerified, nil
	}
	provider, subject, ok := l.split(req.UserName)
	if !ok {
		return OutcomeUnknownProvider, nil
	}

	users, err := l.find(ctx, req.UserPoolID, req.Email)
	if err != nil {
		return OutcomeLookupFailed, ErrUnavailable
	}
	var match []NativeUser
	for _, u := range users {
		if u.Status == StatusConfirmed && u.EmailVerified {
			match = append(match, u)
		}
	}
	switch len(match) {
	case 0:
		return OutcomeNoNativeUser, nil
	case 1:
	default:
		return OutcomeAmbiguous, nil
	}

	if err := l.link(ctx, req.UserPoolID, match[0].Username, provider, subject); err != nil {
		return OutcomeLinkFailed, ErrUnavailable
	}
	return OutcomeLinked, ErrLinked
}
