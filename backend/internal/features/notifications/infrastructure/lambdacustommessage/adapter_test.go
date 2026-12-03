package lambdacustommessage

import (
	"bytes"
	"context"
	"log/slog"
	"reflect"
	"strings"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aws/aws-lambda-go/events"
)

// Event values are distinctive markers so the tests can prove they reach the
// HTML literally and never reach the logs.
const (
	testBaseURL     = "https://app.example.test"
	testCodeParam   = "{####}"
	testUserParam   = "{username}"
	testEmail       = "leak-marker-person@example.test"
	testName        = "LeakMarkerName"
	testSMSMessage  = "sms-untouched-marker"
	testUserPoolID  = "us-east-1_TESTPOOL"
	testCallerParam = "leak-marker-username-7f3a"
)

func newEvent(source, codeParam, userParam string) events.CognitoEventUserPoolsCustomMessage {
	var e events.CognitoEventUserPoolsCustomMessage
	e.TriggerSource = source
	e.UserPoolID = testUserPoolID
	e.UserName = testCallerParam
	e.Request.CodeParameter = codeParam
	e.Request.UsernameParameter = userParam
	e.Request.UserAttributes = map[string]interface{}{"email": testEmail, "name": testName}
	e.Response.SMSMessage = testSMSMessage
	return e
}

func newTestAdapter(t *testing.T, settings email.AccountSettings) (*Adapter, *bytes.Buffer) {
	t.Helper()
	var logs bytes.Buffer
	return NewAdapter(settings, slog.New(slog.NewTextHandler(&logs, nil))), &logs
}

func assertNoEventDataInLogs(t *testing.T, logs string) {
	t.Helper()
	for _, leak := range []string{testEmail, testName, testCallerParam, testCodeParam, testUserParam, "{####", "123456"} {
		if strings.Contains(logs, leak) {
			t.Errorf("logs contain event data %q", leak)
		}
	}
}

func TestHandleMappedSources(t *testing.T) {
	cases := []struct {
		source string
		kind   email.AccountKind
	}{
		{"CustomMessage_SignUp", email.AccountSignUp},
		{"CustomMessage_ResendCode", email.AccountResendCode},
		{"CustomMessage_ForgotPassword", email.AccountForgotPassword},
		{"CustomMessage_UpdateUserAttribute", email.AccountEmailChange},
		{"CustomMessage_VerifyUserAttribute", email.AccountEmailChange},
		{"CustomMessage_AdminCreateUser", email.AccountInvitation},
	}
	for _, tc := range cases {
		t.Run(tc.source, func(t *testing.T) {
			a, logs := newTestAdapter(t, email.AccountSettings{AppBaseURL: testBaseURL})
			in := newEvent(tc.source, testCodeParam, testUserParam)

			out, err := a.Handle(context.Background(), in)
			if err != nil {
				t.Fatalf("Handle error = %v, want nil", err)
			}
			if got, want := out.Response.EmailSubject, email.AccountEmails[tc.kind].Subject; got != want {
				t.Errorf("subject = %q, want %q", got, want)
			}
			html := out.Response.EmailMessage
			for _, want := range []string{`<html lang="es-MX"`, testCodeParam, email.AccountEmails[tc.kind].Heading} {
				if !strings.Contains(html, want) {
					t.Errorf("HTML lacks %q", want)
				}
			}
			if len(html) > maxEmailMessageChars {
				t.Errorf("HTML is %d chars, over the %d Cognito limit", len(html), maxEmailMessageChars)
			}
			if out.Response.SMSMessage != testSMSMessage {
				t.Errorf("SMS message changed to %q", out.Response.SMSMessage)
			}
			if out.TriggerSource != in.TriggerSource || out.UserName != in.UserName || !reflect.DeepEqual(out.Request, in.Request) {
				t.Error("header or request changed; only the email response fields may be set")
			}
			assertNoEventDataInLogs(t, logs.String())
		})
	}
}

func TestHandleInvitationUsesEventParameters(t *testing.T) {
	// Distinct values prove the adapter takes both parameters from the event
	// instead of hardcoding the Cognito placeholders.
	const codeParam, userParam = "{##code-param-marker##}", "{user-param-marker}"
	a, _ := newTestAdapter(t, email.AccountSettings{AppBaseURL: testBaseURL})

	out, err := a.Handle(context.Background(), newEvent("CustomMessage_AdminCreateUser", codeParam, userParam))
	if err != nil {
		t.Fatalf("Handle error = %v, want nil", err)
	}
	html := out.Response.EmailMessage
	for _, want := range []string{codeParam, "Tu usuario es " + userParam + "."} {
		if !strings.Contains(html, want) {
			t.Errorf("invitation HTML lacks %q", want)
		}
	}
	if strings.Contains(html, email.AccountUsernamePlaceholder) {
		t.Error("invitation HTML still contains the copy's {username}; it must be the event's usernameParameter")
	}
	if strings.Contains(html, email.AccountCodePlaceholder) {
		t.Error("invitation HTML contains {####}; the code must be the event's codeParameter")
	}
}

func TestHandleFallsBackUnchanged(t *testing.T) {
	cases := []struct {
		name     string
		settings email.AccountSettings
		event    events.CognitoEventUserPoolsCustomMessage
	}{
		{"unknown source", email.AccountSettings{AppBaseURL: testBaseURL},
			newEvent("CustomMessage_Authentication", testCodeParam, testUserParam)},
		{"empty source", email.AccountSettings{AppBaseURL: testBaseURL},
			newEvent("", testCodeParam, testUserParam)},
		{"render failure", email.AccountSettings{AppBaseURL: "not a url"},
			newEvent("CustomMessage_SignUp", testCodeParam, testUserParam)},
		{"render failure on postal address", email.AccountSettings{AppBaseURL: testBaseURL, PostalAddress: "line\nbreak"},
			newEvent("CustomMessage_ForgotPassword", testCodeParam, testUserParam)},
		{"missing code parameter", email.AccountSettings{AppBaseURL: testBaseURL},
			newEvent("CustomMessage_SignUp", "", testUserParam)},
		{"code parameter altered by rendering", email.AccountSettings{AppBaseURL: testBaseURL},
			newEvent("CustomMessage_SignUp", "{##  ##}", testUserParam)},
		{"missing username parameter on invitation", email.AccountSettings{AppBaseURL: testBaseURL},
			newEvent("CustomMessage_AdminCreateUser", testCodeParam, "")},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			a, logs := newTestAdapter(t, tc.settings)
			in := tc.event
			want := newEvent(in.TriggerSource, in.Request.CodeParameter, in.Request.UsernameParameter)

			out, err := a.Handle(context.Background(), in)
			if err != nil {
				t.Fatalf("Handle error = %v, want nil (never block a user)", err)
			}
			if !reflect.DeepEqual(out, want) {
				t.Errorf("event changed; want it returned unchanged: %+v", out.Response)
			}
			if !strings.Contains(logs.String(), "fallback") {
				t.Error("fallback outcome not logged")
			}
			assertNoEventDataInLogs(t, logs.String())
		})
	}
}

func TestHandleLogsSourceAndOutcome(t *testing.T) {
	a, logs := newTestAdapter(t, email.AccountSettings{AppBaseURL: testBaseURL})
	if _, err := a.Handle(context.Background(), newEvent("CustomMessage_SignUp", testCodeParam, testUserParam)); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"CustomMessage_SignUp", "rendered"} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("log line lacks %q", want)
		}
	}
}

func TestNewAdapterNilLoggerUsesDefault(t *testing.T) {
	a := NewAdapter(email.AccountSettings{AppBaseURL: testBaseURL}, nil)
	if _, err := a.Handle(context.Background(), newEvent("CustomMessage_SignUp", testCodeParam, testUserParam)); err != nil {
		t.Fatal(err)
	}
}
