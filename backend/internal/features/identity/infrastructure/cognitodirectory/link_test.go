package cognitodirectory

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/retry"
	cip "github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider"
	"github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider/types"
)

func TestLink_AlreadyLinkedSourceCountsAsLinked(t *testing.T) {
	// A link that Cognito already holds (e.g. an earlier attempt succeeded
	// but its answer was lost) is the outcome we wanted, not a failure.
	for _, msg := range []string{
		"Source user is already linked to the destination user",
		"Your SourceUser is ALREADY LINKED",
	} {
		api := &fakeAPI{linkErr: &types.InvalidParameterException{Message: aws.String(msg)}}
		if err := NewWithAPI(api).Link(context.Background(), "p", "n", "Google", "1"); err != nil {
			t.Errorf("message %q: err = %v, want nil (already linked)", msg, err)
		}
	}
}

func TestLink_OtherFailuresStayFailures(t *testing.T) {
	cases := map[string]error{
		"other invalid parameter":           &types.InvalidParameterException{Message: aws.String("Invalid SourceUser: Cognito users with a username/password may not be passed in as a SourceUser, only as a DestinationUser")},
		"invalid parameter without message": &types.InvalidParameterException{},
		"linked to another user":            &types.InvalidParameterException{Message: aws.String("Source user is already linked to another user")},
		"linked to a different user":        &types.InvalidParameterException{Message: aws.String("Source user is already linked to a different user")},
		"other exception type":              &types.AliasExistsException{Message: aws.String("already linked")},
		"not an API error":                  errors.New("already linked"),
	}
	for name, cause := range cases {
		t.Run(name, func(t *testing.T) {
			err := NewWithAPI(&fakeAPI{linkErr: cause}).Link(context.Background(), "p", "n", "Google", "1")
			if !errors.Is(err, cause) {
				t.Fatalf("err = %v, want it to wrap the cause", err)
			}
		})
	}
}

func TestLink_DisablesRetriesForThatCallOnly(t *testing.T) {
	api := &fakeAPI{pages: []*cip.ListUsersOutput{{}}}
	d := NewWithAPI(api)
	if _, err := d.FindByEmail(context.Background(), "p", "ana@example.com"); err != nil {
		t.Fatal(err)
	}
	if err := d.Link(context.Background(), "p", "n", "Google", "1"); err != nil {
		t.Fatal(err)
	}

	link := cip.Options{RetryMaxAttempts: 3}
	for _, fn := range api.linkOpts[0] {
		fn(&link)
	}
	if link.RetryMaxAttempts != 1 {
		t.Fatalf("link RetryMaxAttempts = %d, want 1 (a retried link is not idempotent)", link.RetryMaxAttempts)
	}
	list := cip.Options{RetryMaxAttempts: 3}
	for _, fn := range api.listOpts[0] {
		fn(&list)
	}
	if list.RetryMaxAttempts != 3 {
		t.Fatalf("list RetryMaxAttempts = %d, want the client's 3 (lookups may retry)", list.RetryMaxAttempts)
	}
}

// stubHTTP answers every request with one fixed Cognito JSON response and
// counts the requests. No network is used.
type stubHTTP struct {
	status int
	body   string
	calls  atomic.Int32
}

func (s *stubHTTP) Do(*http.Request) (*http.Response, error) {
	s.calls.Add(1)
	return &http.Response{
		StatusCode: s.status,
		Header:     http.Header{"Content-Type": []string{"application/x-amz-json-1.1"}},
		Body:       io.NopCloser(strings.NewReader(s.body)),
	}, nil
}

// realClient is the SDK client as production builds it (client-wide retries
// enabled), over the stub and without retry backoff.
func realClient(h *stubHTTP) *cip.Client {
	return cip.New(cip.Options{
		Region:           "us-east-1",
		Credentials:      aws.AnonymousCredentials{},
		HTTPClient:       h,
		RetryMaxAttempts: 3,
		Retryer: retry.NewStandard(func(o *retry.StandardOptions) {
			o.MaxAttempts = 3
			o.Backoff = retry.BackoffDelayerFunc(func(int, error) (time.Duration, error) { return 0, nil })
		}),
	})
}

func TestLink_RealClientSendsTheLinkOnce(t *testing.T) {
	h := &stubHTTP{status: 500, body: `{"__type":"InternalErrorException","message":"boom"}`}

	err := NewWithAPI(realClient(h)).Link(context.Background(), "us-east-1_pool", "n", "Google", "1")

	if err == nil {
		t.Fatal("Link succeeded on a 500")
	}
	if got := h.calls.Load(); got != 1 {
		t.Fatalf("AdminLinkProviderForUser sent %d times, want 1", got)
	}

	// The same client still retries the idempotent lookup.
	h.calls.Store(0)
	if _, err := NewWithAPI(realClient(h)).FindByEmail(context.Background(), "us-east-1_pool", "ana@example.com"); err == nil {
		t.Fatal("FindByEmail succeeded on a 500")
	}
	if got := h.calls.Load(); got != 3 {
		t.Fatalf("ListUsers sent %d times, want 3 (client retries)", got)
	}
}

func TestLink_RealClientAlreadyLinkedAnswerCountsAsLinked(t *testing.T) {
	h := &stubHTTP{status: 400, body: `{"__type":"InvalidParameterException","message":"Source user is already linked to the destination user"}`}

	if err := NewWithAPI(realClient(h)).Link(context.Background(), "us-east-1_pool", "n", "Google", "1"); err != nil {
		t.Fatalf("err = %v, want nil (already linked)", err)
	}
}
