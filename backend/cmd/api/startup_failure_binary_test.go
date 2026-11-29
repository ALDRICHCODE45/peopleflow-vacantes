// Binary-boundary tests for the operator-safe terminal failure record (AWS
// phase S6 observability, design §10): when the API dies at startup, the one
// JSON record CloudWatch keeps must name an actionable cause, while never
// echoing an environment value (DSN credentials, issuer, audience, keys).
//
// Like main_binaryboundary_test.go, these build and launch the real
// executable in a fresh temporary directory (no .env) with a fully controlled
// environment, and failure messages never embed raw process output.
package main

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"os/exec"
	"strings"
	"testing"
)

const (
	startupFailureDSNMarker      = "pf-s6-dsn-password-7c1e93ab"
	startupFailureIssuerMarker   = "pf-s6-issuer-5d02f1"
	startupFailureAudienceMarker = "pf-s6-audience-a83b4e"
	// startupFailureDatabaseURL is parse-invalid for pgxpool (invalid URL
	// escape), so the database gate fails without any network attempt.
	startupFailureDatabaseURL = "postgres://s6user:" + startupFailureDSNMarker + "@127.0.0.1:1/s6db%zz"
)

// startupFailureRecord is the decoded terminal record of a failed run.
type startupFailureRecord struct {
	Level          string `json:"level"`
	Msg            string `json:"msg"`
	CodeClass      string `json:"code_class"`
	Classification string `json:"classification"`
	Reason         string `json:"reason"`
}

// runAPIBinaryExpectingFailure builds and runs cmd/api with env, asserts exit
// code 1, and returns the raw output plus the decoded "server failed" record.
func runAPIBinaryExpectingFailure(t *testing.T, env []string) (string, startupFailureRecord) {
	t.Helper()
	bin := buildBinaryBoundaryAPIBinary(t)
	ctx, cancel := context.WithTimeout(context.Background(), binaryBoundaryAPITimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin)
	cmd.Dir = t.TempDir()
	cmd.Env = env
	output, runErr := cmd.CombinedOutput()
	if ctx.Err() != nil {
		t.Fatalf("api binary did not exit within %s (%d bytes captured)", binaryBoundaryAPITimeout, len(output))
	}
	var exitErr *exec.ExitError
	if !errors.As(runErr, &exitErr) || exitErr.ExitCode() != 1 {
		t.Fatalf("api binary must exit with code 1, got %v (%d bytes captured)", runErr, len(output))
	}
	out := string(output)
	var record startupFailureRecord
	found := 0
	for _, line := range strings.Split(out, "\n") {
		var candidate startupFailureRecord
		if json.Unmarshal([]byte(line), &candidate) != nil || candidate.Msg != "server failed" {
			continue
		}
		record = candidate
		found++
	}
	if found != 1 {
		t.Fatalf("want exactly one JSON \"server failed\" record, got %d (%d bytes captured)", found, len(out))
	}
	return out, record
}

func assertNoStartupSecrets(t *testing.T, out string, secrets ...string) {
	t.Helper()
	for _, secret := range append([]string{startupFailureDSNMarker, "postgres://", "s6user"}, secrets...) {
		if strings.Contains(out, secret) {
			t.Errorf("api output leaks an injected environment value (%d-byte fragment); raw output withheld", len(secret))
		}
	}
}

// A missing required verifier variable must be named in the terminal record.
func TestBinaryAPIStartupFailureNamesMissingConfig(t *testing.T) {
	out, record := runAPIBinaryExpectingFailure(t, []string{
		"APP_ENV=local",
		"IDENTITY_JWT_MODE=jwks",
		"IDENTITY_JWT_ISSUER=https://" + startupFailureIssuerMarker + ".example.com/pool",
		"IDENTITY_JWT_AUDIENCE=" + startupFailureAudienceMarker,
		"IDENTITY_JWT_TOKEN_USE=id",
		// IDENTITY_JWT_CACHE_TTL deliberately missing.
		"DATABASE_URL=" + startupFailureDatabaseURL,
	})
	if record.Level != "ERROR" || record.CodeClass != "internal_error" {
		t.Errorf("terminal record level/code_class = %q/%q, want ERROR/internal_error", record.Level, record.CodeClass)
	}
	if record.Classification != "config_invalid" {
		t.Errorf("classification = %q, want config_invalid", record.Classification)
	}
	if want := "identity verifier configuration: IDENTITY_JWT_CACHE_TTL is required"; record.Reason != want {
		t.Errorf("reason = %q, want %q", record.Reason, want)
	}
	assertNoStartupSecrets(t, out, startupFailureIssuerMarker, startupFailureAudienceMarker)
}

// A database failure reaches pgx, whose error text echoes the DSN; the
// terminal record must carry a static database cause instead.
func TestBinaryAPIStartupFailureDatabaseIsStatic(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate RSA key: %v", err)
	}
	der, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		t.Fatalf("marshal public key: %v", err)
	}
	publicPEM := string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}))
	out, record := runAPIBinaryExpectingFailure(t, []string{
		"APP_ENV=local",
		"IDENTITY_JWT_MODE=pem",
		"IDENTITY_JWT_PUBLIC_KEY_PEM=" + publicPEM,
		"IDENTITY_JWT_ISSUER=https://" + startupFailureIssuerMarker + ".example.com",
		"IDENTITY_JWT_AUDIENCE=" + startupFailureAudienceMarker,
		"DATABASE_URL=" + startupFailureDatabaseURL,
	})
	if record.Classification != "database_config_invalid" {
		t.Errorf("classification = %q, want database_config_invalid", record.Classification)
	}
	if want := "DATABASE_URL could not be parsed"; record.Reason != want {
		t.Errorf("reason = %q, want %q", record.Reason, want)
	}
	if !strings.Contains(out, "identity verifier ready") {
		t.Error("the run must pass the verifier gate and fail at the database gate")
	}
	assertNoStartupSecrets(t, out, startupFailureIssuerMarker, startupFailureAudienceMarker)
}
