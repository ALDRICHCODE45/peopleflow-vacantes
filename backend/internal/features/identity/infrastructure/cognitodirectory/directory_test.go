package cognitodirectory

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/application/accountlink"
	"github.com/aws/aws-sdk-go-v2/aws"
	cip "github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider"
	"github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider/types"
)

type fakeAPI struct {
	pages    []*cip.ListUsersOutput
	listErr  error
	linkErr  error
	listIn   []cip.ListUsersInput
	linkIn   []cip.AdminLinkProviderForUserInput
	linkOpts [][]func(*cip.Options)
	listOpts [][]func(*cip.Options)
	pageNext int
}

func (f *fakeAPI) ListUsers(_ context.Context, in *cip.ListUsersInput, optFns ...func(*cip.Options)) (*cip.ListUsersOutput, error) {
	f.listIn = append(f.listIn, *in)
	f.listOpts = append(f.listOpts, optFns)
	if f.listErr != nil {
		return nil, f.listErr
	}
	if f.pageNext >= len(f.pages) {
		return &cip.ListUsersOutput{}, nil
	}
	out := f.pages[f.pageNext]
	f.pageNext++
	return out, nil
}

func (f *fakeAPI) AdminLinkProviderForUser(_ context.Context, in *cip.AdminLinkProviderForUserInput, optFns ...func(*cip.Options)) (*cip.AdminLinkProviderForUserOutput, error) {
	f.linkIn = append(f.linkIn, *in)
	f.linkOpts = append(f.linkOpts, optFns)
	return &cip.AdminLinkProviderForUserOutput{}, f.linkErr
}

func user(name string, status types.UserStatusType, attrs ...string) types.UserType {
	u := types.UserType{Username: aws.String(name), UserStatus: status}
	for i := 0; i+1 < len(attrs); i += 2 {
		u.Attributes = append(u.Attributes, types.AttributeType{Name: aws.String(attrs[i]), Value: aws.String(attrs[i+1])})
	}
	return u
}

func TestFindByEmail_FiltersByEmailAndMapsUsers(t *testing.T) {
	api := &fakeAPI{pages: []*cip.ListUsersOutput{{Users: []types.UserType{
		user("native-sub", types.UserStatusTypeConfirmed, "email", "ana@example.com", "email_verified", "true"),
		user("Google_1", types.UserStatusTypeExternalProvider, "email_verified", "TRUE"),
		user("pending", types.UserStatusTypeUnconfirmed, "email_verified", "false"),
		user("no-attr", types.UserStatusTypeConfirmed),
	}}}}

	got, err := NewWithAPI(api).FindByEmail(context.Background(), "us-east-1_pool", "ana@example.com")
	if err != nil {
		t.Fatalf("FindByEmail: %v", err)
	}

	want := []accountlink.NativeUser{
		{Username: "native-sub", Status: accountlink.StatusConfirmed, EmailVerified: true},
		{Username: "Google_1", Status: "EXTERNAL_PROVIDER", EmailVerified: true},
		{Username: "pending", Status: "UNCONFIRMED", EmailVerified: false},
		{Username: "no-attr", Status: accountlink.StatusConfirmed, EmailVerified: false},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("users = %+v, want %+v", got, want)
	}
	if len(api.listIn) != 1 {
		t.Fatalf("ListUsers calls = %d, want 1", len(api.listIn))
	}
	in := api.listIn[0]
	if aws.ToString(in.UserPoolId) != "us-east-1_pool" || aws.ToString(in.Filter) != `email = "ana@example.com"` {
		t.Fatalf("ListUsers input pool %q filter %q", aws.ToString(in.UserPoolId), aws.ToString(in.Filter))
	}
}

func TestFindByEmail_FollowsPagination(t *testing.T) {
	api := &fakeAPI{pages: []*cip.ListUsersOutput{
		{Users: []types.UserType{user("a", types.UserStatusTypeConfirmed)}, PaginationToken: aws.String("next")},
		{Users: []types.UserType{user("b", types.UserStatusTypeConfirmed)}},
	}}

	got, err := NewWithAPI(api).FindByEmail(context.Background(), "p", "ana@example.com")
	if err != nil || len(got) != 2 {
		t.Fatalf("got %+v, %v; want 2 users", got, err)
	}
	if len(api.listIn) != 2 || aws.ToString(api.listIn[1].PaginationToken) != "next" {
		t.Fatalf("second call did not carry the pagination token: %+v", api.listIn)
	}
}

func TestFindByEmail_BoundsPagination(t *testing.T) {
	page := &cip.ListUsersOutput{PaginationToken: aws.String("again")}
	api := &fakeAPI{pages: []*cip.ListUsersOutput{page, page, page, page, page}}

	if _, err := NewWithAPI(api).FindByEmail(context.Background(), "p", "ana@example.com"); err == nil {
		t.Fatal("unbounded pagination accepted")
	}
	if len(api.listIn) != maxPages {
		t.Fatalf("ListUsers calls = %d, want %d", len(api.listIn), maxPages)
	}
}

func TestFindByEmail_RefusesUnsafeEmail(t *testing.T) {
	for _, email := range []string{"", `a"b@example.com`, `a\b@example.com`} {
		api := &fakeAPI{}
		if _, err := NewWithAPI(api).FindByEmail(context.Background(), "p", email); err == nil {
			t.Errorf("email %q accepted", email)
		}
		if len(api.listIn) != 0 {
			t.Errorf("email %q reached ListUsers", email)
		}
	}
}

func TestFindByEmail_PropagatesErrors(t *testing.T) {
	cause := errors.New("throttled")
	_, err := NewWithAPI(&fakeAPI{listErr: cause}).FindByEmail(context.Background(), "p", "ana@example.com")
	if !errors.Is(err, cause) {
		t.Fatalf("err = %v, want it to wrap the cause", err)
	}
}

func TestLink_SendsDestinationNativeAndSourceProviderSubject(t *testing.T) {
	api := &fakeAPI{}

	if err := NewWithAPI(api).Link(context.Background(), "us-east-1_pool", "native-sub", "Google", "1234567890"); err != nil {
		t.Fatalf("Link: %v", err)
	}

	if len(api.linkIn) != 1 {
		t.Fatalf("link calls = %d, want 1", len(api.linkIn))
	}
	in := api.linkIn[0]
	if aws.ToString(in.UserPoolId) != "us-east-1_pool" {
		t.Errorf("pool = %q", aws.ToString(in.UserPoolId))
	}
	dst, src := in.DestinationUser, in.SourceUser
	if dst == nil || aws.ToString(dst.ProviderName) != "Cognito" || aws.ToString(dst.ProviderAttributeValue) != "native-sub" || dst.ProviderAttributeName != nil {
		t.Errorf("destination = %+v, want Cognito/native-sub", dst)
	}
	if src == nil || aws.ToString(src.ProviderName) != "Google" || aws.ToString(src.ProviderAttributeName) != "Cognito_Subject" || aws.ToString(src.ProviderAttributeValue) != "1234567890" {
		t.Errorf("source = %+v, want Google/Cognito_Subject/1234567890", src)
	}
}

func TestLink_PropagatesErrors(t *testing.T) {
	cause := errors.New("boom")
	err := NewWithAPI(&fakeAPI{linkErr: cause}).Link(context.Background(), "p", "n", "Google", "1")
	if !errors.Is(err, cause) {
		t.Fatalf("err = %v, want it to wrap the cause", err)
	}
}
