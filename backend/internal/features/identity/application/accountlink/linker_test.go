package accountlink

import (
	"context"
	"errors"
	"testing"
)

type fakeDirectory struct {
	users    []NativeUser
	findErr  error
	linkErr  error
	findArgs []string
	links    []linkCall
}

type linkCall struct {
	poolID, nativeUsername, provider, subject string
}

func (f *fakeDirectory) FindByEmail(_ context.Context, poolID, email string) ([]NativeUser, error) {
	f.findArgs = append(f.findArgs, poolID+"|"+email)
	return f.users, f.findErr
}

func (f *fakeDirectory) Link(_ context.Context, poolID, nativeUsername, provider, subject string) error {
	f.links = append(f.links, linkCall{poolID, nativeUsername, provider, subject})
	return f.linkErr
}

func confirmed(username string) NativeUser {
	return NativeUser{Username: username, Status: StatusConfirmed, EmailVerified: true}
}

func externalRequest() Request {
	return Request{
		TriggerSource: TriggerExternalProvider,
		UserPoolID:    "us-east-1_pool",
		UserName:      "Google_1234567890",
		Email:         "ana@example.com",
		EmailVerified: true,
	}
}

func newLinker(t *testing.T, dir Directory) *Linker {
	t.Helper()
	l, err := NewLinker(dir, []string{"Google", "LinkedIn"})
	if err != nil {
		t.Fatalf("NewLinker: %v", err)
	}
	return l
}

func TestDecide_LinksVerifiedSocialEmailToTheConfirmedNativeUser(t *testing.T) {
	dir := &fakeDirectory{users: []NativeUser{confirmed("6f0c-native-sub")}}

	got, err := newLinker(t, dir).Decide(context.Background(), externalRequest())

	if !errors.Is(err, ErrLinked) {
		t.Fatalf("err = %v, want ErrLinked (stops this sign-up so no duplicate user is created)", err)
	}
	if got != OutcomeLinked {
		t.Fatalf("outcome = %q, want %q", got, OutcomeLinked)
	}
	want := []linkCall{{"us-east-1_pool", "6f0c-native-sub", "Google", "1234567890"}}
	if len(dir.links) != 1 || dir.links[0] != want[0] {
		t.Fatalf("links = %+v, want %+v", dir.links, want)
	}
	if len(dir.findArgs) != 1 || dir.findArgs[0] != "us-east-1_pool|ana@example.com" {
		t.Fatalf("find args = %v", dir.findArgs)
	}
}

func TestDecide_CanonicalProviderNameWhatEverTheUserNameCase(t *testing.T) {
	dir := &fakeDirectory{users: []NativeUser{confirmed("native")}}
	req := externalRequest()
	req.UserName = "linkedin_AbC_123"

	_, err := newLinker(t, dir).Decide(context.Background(), req)

	if !errors.Is(err, ErrLinked) {
		t.Fatalf("err = %v, want ErrLinked", err)
	}
	if dir.links[0].provider != "LinkedIn" || dir.links[0].subject != "AbC_123" {
		t.Fatalf("link = %+v, want provider LinkedIn and subject AbC_123 (split on the first underscore)", dir.links[0])
	}
}

func TestDecide_PassesThroughWithoutLinking(t *testing.T) {
	cases := []struct {
		name    string
		mutate  func(*Request)
		users   []NativeUser
		outcome Outcome
		noFind  bool
	}{
		{name: "native sign-up", mutate: func(r *Request) { r.TriggerSource = "PreSignUp_SignUp" }, users: []NativeUser{confirmed("n")}, outcome: OutcomeNotExternal, noFind: true},
		{name: "admin create user", mutate: func(r *Request) { r.TriggerSource = "PreSignUp_AdminCreateUser" }, users: []NativeUser{confirmed("n")}, outcome: OutcomeNotExternal, noFind: true},
		{name: "provider email not verified", mutate: func(r *Request) { r.EmailVerified = false }, users: []NativeUser{confirmed("n")}, outcome: OutcomeEmailNotVerified, noFind: true},
		{name: "no email", mutate: func(r *Request) { r.Email = "" }, users: []NativeUser{confirmed("n")}, outcome: OutcomeEmailNotVerified, noFind: true},
		{name: "email with a quote cannot be filtered safely", mutate: func(r *Request) { r.Email = `a"b@example.com` }, users: []NativeUser{confirmed("n")}, outcome: OutcomeEmailNotVerified, noFind: true},
		{name: "email with a backslash", mutate: func(r *Request) { r.Email = `a\b@example.com` }, users: []NativeUser{confirmed("n")}, outcome: OutcomeEmailNotVerified, noFind: true},
		{name: "unknown provider", mutate: func(r *Request) { r.UserName = "Facebook_1" }, users: []NativeUser{confirmed("n")}, outcome: OutcomeUnknownProvider, noFind: true},
		{name: "user name without subject", mutate: func(r *Request) { r.UserName = "Google_" }, users: []NativeUser{confirmed("n")}, outcome: OutcomeUnknownProvider, noFind: true},
		{name: "user name without separator", mutate: func(r *Request) { r.UserName = "Google" }, users: []NativeUser{confirmed("n")}, outcome: OutcomeUnknownProvider, noFind: true},
		{name: "no account with that email", users: nil, outcome: OutcomeNoNativeUser},
		{name: "native user unconfirmed", users: []NativeUser{{Username: "n", Status: "UNCONFIRMED", EmailVerified: true}}, outcome: OutcomeNoNativeUser},
		{name: "native email not verified", users: []NativeUser{{Username: "n", Status: StatusConfirmed, EmailVerified: false}}, outcome: OutcomeNoNativeUser},
		{name: "only a federated user", users: []NativeUser{{Username: "Google_9", Status: "EXTERNAL_PROVIDER", EmailVerified: true}}, outcome: OutcomeNoNativeUser},
		{name: "force change password", users: []NativeUser{{Username: "n", Status: "FORCE_CHANGE_PASSWORD", EmailVerified: true}}, outcome: OutcomeNoNativeUser},
		{name: "two confirmed native users is ambiguous", users: []NativeUser{confirmed("a"), confirmed("b")}, outcome: OutcomeAmbiguous},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dir := &fakeDirectory{users: tc.users}
			req := externalRequest()
			if tc.mutate != nil {
				tc.mutate(&req)
			}

			got, err := newLinker(t, dir).Decide(context.Background(), req)

			if err != nil {
				t.Fatalf("err = %v, want nil (Cognito continues the sign-up)", err)
			}
			if got != tc.outcome {
				t.Fatalf("outcome = %q, want %q", got, tc.outcome)
			}
			if len(dir.links) != 0 {
				t.Fatalf("links = %+v, want none", dir.links)
			}
			if tc.noFind && len(dir.findArgs) != 0 {
				t.Fatalf("directory queried %v, want no lookup", dir.findArgs)
			}
		})
	}
}

func TestDecide_DirectoryFailuresStopTheSignUp(t *testing.T) {
	// Continuing would create a separate federated user, and that identity
	// would never reach PreSignUp again: it could no longer be linked.
	t.Run("lookup", func(t *testing.T) {
		dir := &fakeDirectory{findErr: errors.New("throttled: ana@example.com")}
		got, err := newLinker(t, dir).Decide(context.Background(), externalRequest())
		if !errors.Is(err, ErrUnavailable) || got != OutcomeLookupFailed {
			t.Fatalf("outcome %q err %v, want %q ErrUnavailable", got, err, OutcomeLookupFailed)
		}
		if err.Error() != ErrUnavailable.Error() {
			t.Fatalf("err %q leaks the cause; want the static %q", err, ErrUnavailable)
		}
	})
	t.Run("link", func(t *testing.T) {
		dir := &fakeDirectory{users: []NativeUser{confirmed("n")}, linkErr: errors.New("boom")}
		got, err := newLinker(t, dir).Decide(context.Background(), externalRequest())
		if !errors.Is(err, ErrUnavailable) || got != OutcomeLinkFailed {
			t.Fatalf("outcome %q err %v, want %q ErrUnavailable", got, err, OutcomeLinkFailed)
		}
	})
}

func TestNewLinker_Validation(t *testing.T) {
	if _, err := NewLinker(nil, []string{"Google"}); err == nil {
		t.Fatal("nil directory accepted")
	}
	for _, providers := range [][]string{nil, {}, {""}, {"Google", "google"}, {"Cognito"}, {"Goo_gle"}} {
		if _, err := NewLinker(&fakeDirectory{}, providers); err == nil {
			t.Fatalf("providers %q accepted", providers)
		}
	}
}

func TestErrorMessagesAreStableTokens(t *testing.T) {
	// The frontend maps Cognito's "PreSignUp failed with error <msg>." callback
	// description to a notice; these strings are a contract with it.
	if ErrLinked.Error() != "account_linked" {
		t.Fatalf("ErrLinked = %q", ErrLinked)
	}
	if ErrUnavailable.Error() != "account_link_unavailable" {
		t.Fatalf("ErrUnavailable = %q", ErrUnavailable)
	}
}
