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

var leaks = []string{testEmail, "ana.secret", testSubject, testNative, testPoolID}

func assertOneSafeLine(t *testing.T, got string, want ...string) {
	t.Helper()
	if strings.Count(got, "\n") != 1 {
		t.Fatalf("want exactly one log line, got %q", got)
	}
	for _, w := range want {
		if !strings.Contains(got, w) {
			t.Errorf("log lacks %s: %s", w, got)
		}
	}
	for _, secret := range leaks {
		if strings.Contains(got, secret) {
			t.Errorf("log leaks %q: %s", secret, got)
		}
	}
}

func TestHandle_LinkFailureReturnsErrUnavailableAndLogsLinkFailed(t *testing.T) {
	dir := &fakeDirectory{users: confirmed(), linkErr: errors.New("boom " + testEmail + " " + testNative + " " + testSubject + " " + testPoolID)}
	a, buf := newAdapter(t, dir)

	_, err := a.Handle(context.Background(), externalEvent("true"))

	if !errors.Is(err, accountlink.ErrUnavailable) || err.Error() != "account_link_unavailable" {
		t.Fatalf("err = %v, want the static ErrUnavailable", err)
	}
	if len(dir.links) != 1 {
		t.Fatalf("link attempts = %d, want 1", len(dir.links))
	}
	assertOneSafeLine(t, buf.String(),
		`"trigger_source":"PreSignUp_ExternalProvider"`, `"provider":"Google"`, `"outcome":"link_failed"`)
}

func newDegraded(t *testing.T, providers []string) (*Adapter, *bytes.Buffer) {
	t.Helper()
	var linker *accountlink.Linker
	if providers != nil {
		var err error
		if linker, err = accountlink.NewLinker(&fakeDirectory{}, providers); err != nil {
			t.Fatal(err)
		}
	}
	var buf bytes.Buffer
	return NewDegradedAdapter(linker, slog.New(slog.NewJSONHandler(&buf, nil))), &buf
}

func TestDegraded_StopsFederatedPassesNativeAndLogsDegraded(t *testing.T) {
	cases := []struct {
		name      string
		providers []string
		ev        func() events.CognitoEventUserPoolsPreSignup
		wantErr   error
		want      []string
	}{
		{"external, known provider", []string{"Google"}, func() events.CognitoEventUserPoolsPreSignup { return externalEvent("true") },
			accountlink.ErrUnavailable, []string{`"trigger_source":"PreSignUp_ExternalProvider"`, `"provider":"Google"`, `"outcome":"degraded"`}},
		{"external, no allow-list", nil, func() events.CognitoEventUserPoolsPreSignup { return externalEvent("true") },
			accountlink.ErrUnavailable, []string{`"trigger_source":"PreSignUp_ExternalProvider"`, `"provider":"other"`, `"outcome":"degraded"`}},
		{"external, unknown provider", []string{"Google"}, func() events.CognitoEventUserPoolsPreSignup {
			ev := externalEvent("true")
			ev.UserName = "Facebook_" + testSubject
			return ev
		}, accountlink.ErrUnavailable, []string{`"provider":"other"`, `"outcome":"degraded"`}},
		{"native sign-up", nil, func() events.CognitoEventUserPoolsPreSignup {
			ev := externalEvent("true")
			ev.TriggerSource = "PreSignUp_SignUp"
			ev.UserName = testNative
			return ev
		}, nil, []string{`"trigger_source":"PreSignUp_SignUp"`, `"provider":"none"`, `"outcome":"degraded"`}},
		{"unknown source", []string{"Google"}, func() events.CognitoEventUserPoolsPreSignup {
			ev := externalEvent("true")
			ev.TriggerSource = "PreSignUp_" + testSubject
			return ev
		}, nil, []string{`"trigger_source":"other"`, `"provider":"none"`, `"outcome":"degraded"`}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			a, buf := newDegraded(t, tc.providers)
			in := tc.ev()

			out, err := a.Handle(context.Background(), in)

			if tc.wantErr == nil && err != nil {
				t.Fatalf("err = %v, want nil (pass-through)", err)
			}
			if tc.wantErr != nil && (!errors.Is(err, tc.wantErr) || err.Error() != tc.wantErr.Error()) {
				t.Fatalf("err = %v, want the static %v", err, tc.wantErr)
			}
			if !reflect.DeepEqual(out, in) {
				t.Fatal("event changed")
			}
			assertOneSafeLine(t, buf.String(), tc.want...)
		})
	}
}
