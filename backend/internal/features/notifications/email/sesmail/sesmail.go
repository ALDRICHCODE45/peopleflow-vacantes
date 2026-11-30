// Package sesmail is the NOTIFICATIONS_MAILER=ses adapter (AWS T8): Amazon
// SES v2 SendEmail with the raw MIME message of the shared builder
// (email.BuildRaw, the bytes smtpmail sends), so From, List-Unsubscribe,
// List-Unsubscribe-Post (RFC 8058) and Message-ID are identical across
// transports. Credentials come from the SDK default chain (the ECS task role
// in AWS); the region is configuration. Failures map to the sender's classes:
// rejections that never succeed on retry (MessageRejected, MAIL FROM domain
// not verified, bad request such as an invalid address) wrap
// email.ErrPermanent; throttling, quota or pause states, 5xx, timeouts and
// transport errors are transient. Errors never carry SES's text, the request
// or any address. Pacing is the sender's (NOTIFICATIONS_EMAIL_MAX_PER_SECOND);
// the adapter adds no throttle and bounds SDK retries so SES throttling
// surfaces to the sender's backoff instead of stalling one Send.
package sesmail

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aws/aws-sdk-go-v2/aws"
	awshttp "github.com/aws/aws-sdk-go-v2/aws/transport/http"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
	"github.com/aws/aws-sdk-go-v2/service/sesv2/types"
	"github.com/aws/smithy-go"
	"github.com/aws/smithy-go/logging"
)

// maxAttempts bounds the SDK attempts inside one Send (one retry): the
// sender owns retries with its own backoff, and one Send is bounded by the
// sender's 15-s timeout.
const maxAttempts = 2

// httpTimeout bounds one HTTP exchange with SES.
const httpTimeout = 15 * time.Second

// API is the slice of the sesv2 client the mailer uses (a test seam).
type API interface {
	SendEmail(ctx context.Context, in *sesv2.SendEmailInput, optFns ...func(*sesv2.Options)) (*sesv2.SendEmailOutput, error)
}

// Options configures the SES client: routing metadata only, never
// credentials.
type Options struct {
	// Region is the SES region (NOTIFICATIONS_SES_REGION); required.
	Region string
	// ConfigurationSet is the optional SES configuration set
	// (NOTIFICATIONS_SES_CONFIGURATION_SET) every send uses.
	ConfigurationSet string
}

// Mailer sends through Amazon SES v2.
type Mailer struct {
	api              API
	client           *sesv2.Client // nil when built over a test API
	configurationSet string
	now              func() time.Time
}

var _ email.Mailer = (*Mailer)(nil)

// New builds the SES client over the SDK default credential chain. SDK
// logging is off so request URLs, identifiers and credential errors cannot
// leak. With APP_ENV=production every configured endpoint override
// (AWS_ENDPOINT_URL, AWS_ENDPOINT_URL_SESV2, a shared-config endpoint_url)
// is refused, not ignored; elsewhere the SDK honours them (local tests
// against a fake SES). Errors are static: no region, endpoint or SDK detail.
func New(ctx context.Context, o Options) (*Mailer, error) {
	if o.Region == "" {
		return nil, errors.New("ses mailer: region required")
	}
	cfg, err := config.LoadDefaultConfig(ctx,
		config.WithRegion(o.Region),
		config.WithLogger(logging.Nop{}),
		config.WithClientLogMode(0),
		config.WithHTTPClient(&http.Client{Timeout: httpTimeout}),
		config.WithRetryMaxAttempts(maxAttempts),
	)
	if err != nil {
		return nil, errors.New("ses mailer: aws configuration unavailable")
	}
	production := strings.EqualFold(os.Getenv("APP_ENV"), "production")
	_, globalEndpointSet := os.LookupEnv("AWS_ENDPOINT_URL")
	_, serviceEndpointSet := os.LookupEnv("AWS_ENDPOINT_URL_SESV2")
	configuredEndpoint := cfg.BaseEndpoint != nil || globalEndpointSet || serviceEndpointSet
	// Inspect the loaded profile too, even if AWS_IGNORE_CONFIGURED_ENDPOINT_URLS
	// disables resolution (same guard as the S3 adapters).
	for _, source := range cfg.ConfigSources {
		if shared, ok := source.(config.SharedConfig); ok {
			configuredEndpoint = configuredEndpoint || shared.BaseEndpoint != ""
			for _, service := range shared.Services.ServiceValues {
				_, set := service["endpoint_url"]
				configuredEndpoint = configuredEndpoint || set
			}
		}
	}
	client := sesv2.NewFromConfig(cfg, func(c *sesv2.Options) {
		// NewFromConfig resolves service-specific shared/env endpoints before
		// this callback: observe them, and in production drop every override.
		configuredEndpoint = configuredEndpoint || c.BaseEndpoint != nil
		if production {
			c.BaseEndpoint = nil
			c.EndpointResolverV2 = sesv2.NewDefaultEndpointResolverV2()
		}
	})
	if production && configuredEndpoint {
		return nil, errors.New("ses mailer: configured endpoints are forbidden in production")
	}
	m := NewWithAPI(client, o.ConfigurationSet)
	m.client = client
	return m, nil
}

// NewWithAPI builds a mailer over any SendEmail implementation (tests).
func NewWithAPI(api API, configurationSet string) *Mailer {
	return &Mailer{api: api, configurationSet: configurationSet, now: time.Now}
}

// Send delivers msg as one raw SendEmail to its single recipient; ctx bounds
// the call (SDK retries included). The provider id is SES's MessageId (the
// key of its bounce and complaint events), or the Message-ID when SES
// returns none.
func (m *Mailer) Send(ctx context.Context, msg email.Message) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	raw, err := email.BuildRaw(msg, m.now())
	if err != nil {
		return "", err // wraps email.ErrPermanent, value-free
	}
	in := &sesv2.SendEmailInput{
		FromEmailAddress: aws.String(raw.From.Address),
		// Pinning the destination keeps SES from reading recipients out of
		// the headers: exactly the one rendered recipient, no Cc/Bcc.
		Destination: &types.Destination{ToAddresses: []string{raw.To.Address}},
		Content:     &types.EmailContent{Raw: &types.RawMessage{Data: raw.Data}},
	}
	if m.configurationSet != "" {
		in.ConfigurationSetName = aws.String(m.configurationSet)
	}
	out, err := m.api.SendEmail(ctx, in)
	if err != nil {
		return "", classify(err)
	}
	if out != nil && aws.ToString(out.MessageId) != "" {
		return aws.ToString(out.MessageId), nil
	}
	return msg.MessageID, nil
}

// permanentCodes never succeed on retry: the message or an address is
// invalid for SES. MailFromDomainNotVerifiedException is an account state an
// operator fixes (MAIL FROM DNS), so it stays transient and queued deliveries
// recover once it is fixed instead of all failing permanently.
var permanentCodes = map[string]bool{
	"MessageRejected":     true,
	"BadRequestException": true,
}

// knownCodes may be echoed in an error (fixed SES identifiers); any other
// code is reported as unclassified so no provider text is ever quoted.
var knownCodes = map[string]bool{
	"MailFromDomainNotVerifiedException": true,
	"TooManyRequestsException":           true,
	"ThrottlingException":                true,
	"LimitExceededException":             true,
	"SendingPausedException":             true,
	"AccountSuspendedException":          true,
	"NotFoundException":                  true,
	"AccessDeniedException":              true,
	"InternalFailure":                    true,
	"ServiceUnavailable":                 true,
}

var statusPattern = regexp.MustCompile(`^[0-9]{3}$`)

// classify maps an SDK error to the sender's classes without SES's text.
// Unknown provider errors are transient: the sender gives up after its
// attempt cap, and an operator-fixable state (IAM, paused sending, missing
// configuration set) recovers without losing the delivery.
func classify(err error) error {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return errors.New("ses send: timeout")
	}
	var api smithy.APIError
	if errors.As(err, &api) {
		code := api.ErrorCode()
		if permanentCodes[code] {
			return fmt.Errorf("%w: ses send rejected (%s)", email.ErrPermanent, code)
		}
		if knownCodes[code] {
			return fmt.Errorf("ses send deferred (%s)", code)
		}
	}
	var resp *awshttp.ResponseError
	if errors.As(err, &resp) {
		if status := fmt.Sprint(resp.HTTPStatusCode()); statusPattern.MatchString(status) {
			return fmt.Errorf("ses send deferred (http %s)", status)
		}
	}
	return errors.New("ses send: transient failure")
}
