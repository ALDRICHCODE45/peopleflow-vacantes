// Package cognitodirectory implements accountlink.Directory on the Cognito
// user pool API (odd/tasks/social-idps.md S1, S2; design L5): ListUsers by
// email and AdminLinkProviderForUser. Credentials come from the SDK default
// chain (the Lambda execution role); the caller builds the aws.Config.
//
// The email is put into the ListUsers filter verbatim between double quotes;
// accountlink.Linker never passes an email containing `"` or `\`, and
// FindByEmail refuses one too as a second guard.
package cognitodirectory

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/application/accountlink"
	"github.com/aws/aws-sdk-go-v2/aws"
	cip "github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider"
	"github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider/types"
	"github.com/aws/smithy-go"
)

// Cognito provider names and attributes used by the link call.
const (
	nativeProviderName    = "Cognito"
	subjectAttributeName  = "Cognito_Subject"
	emailVerifiedAttrName = "email_verified"
)

// maxPages bounds the ListUsers pagination. With username_attributes=email
// there is at most one native user per email plus its linked or federated
// users, so one page (up to listLimit users) is the normal case.
const (
	listLimit = 60
	maxPages  = 3
)

// API is the slice of the Cognito client the directory uses (a test seam).
type API interface {
	ListUsers(ctx context.Context, in *cip.ListUsersInput, optFns ...func(*cip.Options)) (*cip.ListUsersOutput, error)
	AdminLinkProviderForUser(ctx context.Context, in *cip.AdminLinkProviderForUserInput, optFns ...func(*cip.Options)) (*cip.AdminLinkProviderForUserOutput, error)
}

// Directory is the Cognito-backed accountlink.Directory.
type Directory struct {
	api API
}

var _ accountlink.Directory = (*Directory)(nil)

// New builds the directory over a Cognito client from cfg.
func New(cfg aws.Config) *Directory {
	return NewWithAPI(cip.NewFromConfig(cfg))
}

// NewWithAPI builds the directory over any API implementation (tests).
func NewWithAPI(api API) *Directory {
	return &Directory{api: api}
}

// FindByEmail lists the pool users whose email attribute equals email,
// mapping UserStatus and the email_verified attribute.
func (d *Directory) FindByEmail(ctx context.Context, poolID, email string) ([]accountlink.NativeUser, error) {
	if email == "" || strings.ContainsAny(email, `"\`) {
		return nil, errors.New("cognitodirectory: email cannot be filtered safely")
	}
	in := &cip.ListUsersInput{
		UserPoolId: aws.String(poolID),
		Filter:     aws.String(`email = "` + email + `"`),
		Limit:      aws.Int32(listLimit),
	}
	var users []accountlink.NativeUser
	for page := 0; ; page++ {
		if page == maxPages {
			return nil, errors.New("cognitodirectory: too many users for one email")
		}
		out, err := d.api.ListUsers(ctx, in)
		if err != nil {
			return nil, fmt.Errorf("cognitodirectory: list users: %w", err)
		}
		for _, u := range out.Users {
			users = append(users, toNativeUser(u))
		}
		if out.PaginationToken == nil || *out.PaginationToken == "" {
			return users, nil
		}
		in.PaginationToken = out.PaginationToken
	}
}

func toNativeUser(u types.UserType) accountlink.NativeUser {
	n := accountlink.NativeUser{Username: aws.ToString(u.Username), Status: string(u.UserStatus)}
	for _, a := range u.Attributes {
		if aws.ToString(a.Name) == emailVerifiedAttrName {
			n.EmailVerified = strings.EqualFold(aws.ToString(a.Value), "true")
		}
	}
	return n
}

// Link attaches the federated identity (provider, subject) to the native user.
//
// The call is sent once (no SDK retry): a retry after a link that succeeded
// server-side but whose answer was lost would fail and turn a link into
// account_link_unavailable. Cognito's "already linked" answer (see
// isAlreadyLinked) counts as linked for the same reason.
func (d *Directory) Link(ctx context.Context, poolID, nativeUsername, provider, subject string) error {
	_, err := d.api.AdminLinkProviderForUser(ctx, &cip.AdminLinkProviderForUserInput{
		UserPoolId: aws.String(poolID),
		DestinationUser: &types.ProviderUserIdentifierType{
			ProviderName:           aws.String(nativeProviderName),
			ProviderAttributeValue: aws.String(nativeUsername),
		},
		SourceUser: &types.ProviderUserIdentifierType{
			ProviderName:           aws.String(provider),
			ProviderAttributeName:  aws.String(subjectAttributeName),
			ProviderAttributeValue: aws.String(subject),
		},
	}, noRetry)
	if err != nil && !isAlreadyLinked(err) {
		return fmt.Errorf("cognitodirectory: link provider: %w", err)
	}
	return nil
}

// noRetry limits one operation to a single attempt.
func noRetry(o *cip.Options) { o.RetryMaxAttempts = 1 }

// isAlreadyLinked reports Cognito's answer that the source identity is
// already linked: an InvalidParameterException whose message says "already
// linked". The match is deliberately narrow (one error code, one phrase) and
// excludes a message naming another or a different user, which is not the
// link this call asked for. The exact wording is not part of the API
// contract; an unmatched answer stays a failure (account_link_unavailable,
// the safe side).
func isAlreadyLinked(err error) bool {
	var apiErr smithy.APIError
	if !errors.As(err, &apiErr) || apiErr.ErrorCode() != "InvalidParameterException" {
		return false
	}
	msg := strings.ToLower(apiErr.ErrorMessage())
	return strings.Contains(msg, "already linked") &&
		!strings.Contains(msg, "another user") && !strings.Contains(msg, "different user")
}
