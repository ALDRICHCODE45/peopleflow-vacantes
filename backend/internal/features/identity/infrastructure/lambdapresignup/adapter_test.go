package lambdapresignup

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
)

const (
	testEmail    = "ana.secret@example.com"
	testSubject  = "109876543210secret"
	testNative   = "6f0c-native-username"
	testPoolID   = "us-east-1_pool"
	testUserName = "Google_" + testSubject
)

type fakeDirectory struct {
	users   []accountlink.NativeUser
	findErr error
	linkErr error
	emails  []string
	links   []string
}

func (f *fakeDirectory) FindByEmail(_ context.Context, _, email string) ([]accountlink.NativeUser, error) {
	f.emails = append(f.emails, email)
	return f.users, f.findErr
}

func (f *fakeDirectory) Link(_ context.Context, _, nativeUsername, provider, subject string) error {
	f.links = append(f.links, nativeUsername+"|"+provider+"|"+subject)
	return f.linkErr
}

func newAdapter(t *testing.T, dir *fakeDirectory) (*Adapter, *bytes.Buffer) {
	t.Helper()
	linker, err := accountlink.NewLinker(dir, []string{"Google"})
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	return NewAdapter(linker, slog.New(slog.NewJSONHandler(&buf, nil))), &buf
}

func externalEvent(verified string) events.CognitoEventUserPoolsPreSignup {
	var ev events.CognitoEventUserPoolsPreSignup
	ev.TriggerSource = accountlink.TriggerExternalProvider
	ev.UserPoolID = testPoolID
	ev.UserName = testUserName
	ev.Request.UserAttributes = map[string]string{"email": testEmail, "email_verified": verified, "sub": "x"}
	return ev
}

func confirmed() []accountlink.NativeUser {
	return []accountlink.NativeUser{{Username: testNative, Status: accountlink.StatusConfirmed, EmailVerified: true}}
}

func TestHandle_LinksAndReturnsErrLinked(t *testing.T) {
	dir := &fakeDirectory{users: confirmed()}
	a, _ := newAdapter(t, dir)

	_, err := a.Handle(context.Background(), externalEvent("true"))

	if !errors.Is(err, accountlink.ErrLinked) || err.Error() != "account_linked" {
		t.Fatalf("err = %v, want ErrLinked", err)
	}
	if want := []string{testEmail}; !reflect.DeepEqual(dir.emails, want) {
		t.Fatalf("emails = %v, want %v (mapped from userAttributes.email)", dir.emails, want)
	}
	if want := []string{testNative + "|Google|" + testSubject}; !reflect.DeepEqual(dir.links, want) {
		t.Fatalf("links = %v, want %v", dir.links, want)
	}
}

func TestHandle_EmailVerifiedIsTrueOnlyForTrue(t *testing.T) {
	for _, v := range []string{"TRUE", "True"} {
		dir := &fakeDirectory{users: confirmed()}
		a, _ := newAdapter(t, dir)
		if _, err := a.Handle(context.Background(), externalEvent(v)); !errors.Is(err, accountlink.ErrLinked) {
			t.Errorf("email_verified=%q: err = %v, want ErrLinked", v, err)
		}
	}
	for _, v := range []string{"", "false", "1", "yes", " true"} {
		dir := &fakeDirectory{users: confirmed()}
		a, _ := newAdapter(t, dir)
		in := externalEvent(v)
		out, err := a.Handle(context.Background(), in)
		if err != nil || len(dir.emails) != 0 {
			t.Errorf("email_verified=%q: err %v lookups %d, want pass-through without lookup", v, err, len(dir.emails))
		}
		if !reflect.DeepEqual(out, in) {
			t.Errorf("email_verified=%q: event changed", v)
		}
	}
}

func TestHandle_PassThroughReturnsTheEventUnchanged(t *testing.T) {
	var in events.CognitoEventUserPoolsPreSignup
	in.TriggerSource = "PreSignUp_SignUp"
	in.UserPoolID = testPoolID
	in.UserName = testNative
	in.Request.UserAttributes = map[string]string{"email": testEmail}
	in.Request.ClientMetadata = map[string]string{"k": "v"}
	in.Response.AutoConfirmUser = false

	dir := &fakeDirectory{users: confirmed()}
	a, _ := newAdapter(t, dir)
	out, err := a.Handle(context.Background(), in)

	if err != nil {
		t.Fatalf("err = %v, want nil", err)
	}
	if !reflect.DeepEqual(out, in) {
		t.Fatalf("event changed: %+v", out)
	}
	if len(dir.emails) != 0 {
		t.Fatal("native sign-up queried the directory")
	}
}

func TestHandle_DirectoryFailureReturnsErrUnavailable(t *testing.T) {
	a, _ := newAdapter(t, &fakeDirectory{findErr: errors.New("throttled " + testEmail)})

	_, err := a.Handle(context.Background(), externalEvent("true"))

	if !errors.Is(err, accountlink.ErrUnavailable) || err.Error() != "account_link_unavailable" {
		t.Fatalf("err = %v, want the static ErrUnavailable", err)
	}
}

func TestHandle_LogsOnlySourceProviderAndOutcome(t *testing.T) {
	cases := []struct {
		name string
		dir  *fakeDirectory
		ev   func() events.CognitoEventUserPoolsPreSignup
		want []string
	}{
		{"linked", &fakeDirectory{users: confirmed()}, func() events.CognitoEventUserPoolsPreSignup { return externalEvent("true") },
			[]string{`"trigger_source":"PreSignUp_ExternalProvider"`, `"provider":"Google"`, `"outcome":"linked"`}},
		{"lookup failed", &fakeDirectory{findErr: errors.New(testEmail + " " + testNative)}, func() events.CognitoEventUserPoolsPreSignup { return externalEvent("true") },
			[]string{`"provider":"Google"`, `"outcome":"lookup_failed"`}},
		{"unknown provider", &fakeDirectory{}, func() events.CognitoEventUserPoolsPreSignup {
			ev := externalEvent("true")
			ev.UserName = "Facebook_" + testSubject
			return ev
		}, []string{`"provider":"other"`, `"outcome":"pass_unknown_provider"`}},
		{"native sign-up", &fakeDirectory{}, func() events.CognitoEventUserPoolsPreSignup {
			ev := externalEvent("true")
			ev.TriggerSource = "PreSignUp_SignUp"
			ev.UserName = testNative
			return ev
		}, []string{`"trigger_source":"PreSignUp_SignUp"`, `"provider":"none"`, `"outcome":"pass_not_external"`}},
		{"unknown source", &fakeDirectory{}, func() events.CognitoEventUserPoolsPreSignup {
			ev := externalEvent("true")
			ev.TriggerSource = "PreSignUp_" + testSubject
			return ev
		}, []string{`"trigger_source":"other"`}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			a, buf := newAdapter(t, tc.dir)
			_, _ = a.Handle(context.Background(), tc.ev())

			got := buf.String()
			if strings.Count(got, "\n") != 1 {
				t.Fatalf("want exactly one log line, got %q", got)
			}
			for _, w := range tc.want {
				if !strings.Contains(got, w) {
					t.Errorf("log lacks %s: %s", w, got)
				}
			}
			for _, secret := range []string{testEmail, "ana.secret", testSubject, testNative, testPoolID} {
				if strings.Contains(got, secret) {
					t.Errorf("log leaks %q: %s", secret, got)
				}
			}
		})
	}
}

// Compile-time check that Handle is a valid lambda.Start handler shape.
var _ func(context.Context, events.CognitoEventUserPoolsPreSignup) (events.CognitoEventUserPoolsPreSignup, error) = (*Adapter)(nil).Handle
