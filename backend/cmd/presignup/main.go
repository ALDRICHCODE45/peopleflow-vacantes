// Command presignup is the composition root for the Cognito PreSignUp Lambda
// trigger (odd/tasks/social-idps.md T3, S1–S3): strict env validation, wiring
// of the account linker over the Cognito directory, and Lambda runtime start.
// No database. Every failure is one static safe error — never an env value.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/application/accountlink"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/infrastructure/cognitodirectory"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/infrastructure/lambdapresignup"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/smithy-go/logging"
)

// Environment variable names.
const (
	envAppEnv        = "APP_ENV"
	envLinkProviders = "PRESIGNUP_LINK_PROVIDERS"
)

// SDK limits per request. They do not by themselves fit lookup + link in the
// 5 s Cognito allows the trigger (2 attempts x 2 s per call). The time budget
// is enforced by accountlink.Linker, which bounds every Cognito call to the
// invocation deadline minus accountlink.SafetyMargin, so the handler returns
// its static error before Cognito's timeout. AdminLinkProviderForUser is sent
// once regardless (cognitodirectory.Directory.Link); ListUsers may retry.
const (
	maxAttempts = 2
	httpTimeout = 2 * time.Second
)

// config is the validated executable configuration.
type config struct {
	providers []string
}

// loadConfig validates APP_ENV and PRESIGNUP_LINK_PROVIDERS (comma list of the
// pool's IdP names, canonical case, e.g. "Google,LinkedIn"; required). The
// provider rules (non-empty, unique, not Cognito, no "_") are the linker's,
// checked here so a bad list fails before anything is wired. Error messages
// are static literals.
func loadConfig(getenv func(string) string) (config, error) {
	switch strings.ToLower(strings.TrimSpace(getenv(envAppEnv))) {
	case "production", "local", "test":
	default:
		return config{}, errors.New("APP_ENV is required and must be exactly production, local, or test")
	}

	raw := strings.TrimSpace(getenv(envLinkProviders))
	if raw == "" {
		return config{}, errors.New(envLinkProviders + " is required: a comma-separated list of identity provider names")
	}
	var providers []string
	for _, p := range strings.Split(raw, ",") {
		providers = append(providers, strings.TrimSpace(p))
	}
	if _, err := accountlink.NewLinker(noDirectory{}, providers); err != nil {
		return config{}, errors.New(envLinkProviders + " must list unique provider names, without underscores, other than Cognito")
	}
	return config{providers: providers}, nil
}

// noDirectory only satisfies NewLinker during validation and for the
// degraded handler's provider names; it is never called.
type noDirectory struct{}

func (noDirectory) FindByEmail(context.Context, string, string) ([]accountlink.NativeUser, error) {
	return nil, errors.New("unused")
}

func (noDirectory) Link(context.Context, string, string, string, string) error {
	return errors.New("unused")
}

// lambdaStarter starts the Lambda runtime; production resolves to lambda.Start.
type lambdaStarter func(handler any)

// awsLoader loads the AWS configuration; production resolves to loadAWS.
type awsLoader func(ctx context.Context) (aws.Config, error)

// loadAWS uses the SDK default chain (the execution role and AWS_REGION in
// Lambda) with SDK logging off and bounded retries and timeouts.
func loadAWS(ctx context.Context) (aws.Config, error) {
	return awsconfig.LoadDefaultConfig(ctx,
		awsconfig.WithLogger(logging.Nop{}),
		awsconfig.WithClientLogMode(0),
		awsconfig.WithHTTPClient(&http.Client{Timeout: httpTimeout}),
		awsconfig.WithRetryMaxAttempts(maxAttempts),
	)
}

// run validates the configuration, wires the adapter and hands its Handle to
// the starter. A failure must not block native sign-ups (S3) nor let a
// federated sign-up create an unlinkable duplicate, so it logs one static
// record and starts degraded instead: native events pass through, external
// ones stop with accountlink.ErrUnavailable. The error is still returned.
func run(ctx context.Context, getenv func(string) string, loadCfg awsLoader, start lambdaStarter) error {
	// Allow-listed provider names for the degraded handler's log, when the
	// configuration is valid; nil logs every provider as "other".
	var names *accountlink.Linker
	cfg, err := loadConfig(getenv)
	if err == nil {
		names, _ = accountlink.NewLinker(noDirectory{}, cfg.providers)
		var awsCfg aws.Config
		if awsCfg, err = loadCfg(ctx); err != nil {
			err = errors.New("aws configuration unavailable")
		} else {
			var linker *accountlink.Linker
			linker, err = accountlink.NewLinker(cognitodirectory.New(awsCfg), cfg.providers)
			if err == nil {
				start(lambdapresignup.NewAdapter(linker, slog.Default()).Handle)
				return nil
			}
		}
	}
	slog.Error("pre sign-up executable failed; federated sign-ups stop, native sign-ups pass through", "error", err)
	start(lambdapresignup.NewDegradedAdapter(names, slog.Default()).Handle)
	return err
}

// main is the process boundary. Inside Lambda, lambda.Start serves events and
// never returns; outside it, aws-lambda-go exits the process itself (status 1)
// because the runtime API is missing. The os.Exit below only covers a starter
// that returns after a configuration error.
func main() {
	if err := run(context.Background(), os.Getenv, loadAWS, lambda.Start); err != nil {
		os.Exit(1)
	}
}
