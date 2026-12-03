// Binary-boundary characterization for the cmd/custommessage executable.
//
//  1. Dependency boundary: the Lambda renders emails only — no database
//     driver, no sqlc/db layer, no SES adapter and no AWS SDK client may be
//     linked into the binary.
//  2. Safe failure: an invalid APP_BASE_URL logs the stable failure record
//     and the static validation message, without echoing the environment
//     value. Inside Lambda the runtime then serves a pass-through handler
//     (S9); outside it lambda.Start returns and the executable exits 1. Raw process output is never put
//     in a failure message; it is the artifact under leakage test.
package main

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	binaryBoundaryCustomMessageMarker  = "pf-custommessage-env-marker-4c9e2a71"
	binaryBoundaryCustomMessageTimeout = 30 * time.Second
	modulePath                         = "github.com/aldrichcode45/peopleflow-vacantes"
)

func TestBinaryCustomMessageDependencyBoundary(t *testing.T) {
	list := exec.Command("go", "list", "-deps", ".")
	list.Dir = binaryBoundaryPackageDir(t)
	list.Env = binaryBoundaryBuildEnv()
	out, err := list.Output()
	if err != nil {
		t.Fatalf("go list -deps: %v", err)
	}
	deps := strings.Fields(string(out))
	if len(deps) == 0 {
		t.Fatal("go list -deps returned no packages")
	}
	// database/sql is matched exactly: github.com/google/uuid (pulled in by
	// the notifications domain) links database/sql/driver, which holds only
	// interfaces and opens no connection.
	forbiddenExact := map[string]bool{"database/sql": true}
	forbidden := []string{
		"github.com/jackc/pgx",
		modulePath + "/internal/db",
		modulePath + "/internal/features/notifications/email/sesmail",
		"github.com/aws/aws-sdk-go-v2",
	}
	for _, dep := range deps {
		if forbiddenExact[dep] {
			t.Errorf("cmd/custommessage must not import %s", dep)
		}
		for _, f := range forbidden {
			if dep == f || strings.HasPrefix(dep, f+"/") {
				t.Errorf("cmd/custommessage must not import %s (found %s)", f, dep)
			}
		}
	}
}

func TestBinaryCustomMessageSafeFailureBoundary(t *testing.T) {
	bin := filepath.Join(t.TempDir(), "custommessage")
	build := exec.Command("go", "build", "-o", bin, ".")
	build.Dir = binaryBoundaryPackageDir(t)
	build.Env = binaryBoundaryBuildEnv()
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("go build cmd/custommessage: %v (compiler output withheld, %d bytes)", err, len(out))
	}

	ctx, cancel := context.WithTimeout(context.Background(), binaryBoundaryCustomMessageTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin)
	cmd.Dir = t.TempDir()
	cmd.Env = []string{
		"APP_ENV=production",
		"APP_BASE_URL=http://" + binaryBoundaryCustomMessageMarker + ".example.test",
	}
	output, runErr := cmd.CombinedOutput()
	if ctx.Err() != nil {
		t.Fatalf("custom message binary did not exit within %s: %v", binaryBoundaryCustomMessageTimeout, ctx.Err())
	}
	var exitErr *exec.ExitError
	if !errors.As(runErr, &exitErr) || exitErr.ExitCode() != 1 {
		t.Fatalf("custom message binary must exit 1, got %v (%d bytes captured)", runErr, len(output))
	}
	got := string(output)
	for _, want := range []string{"custom message executable failed", "APP_BASE_URL must be an absolute https origin"} {
		if !strings.Contains(got, want) {
			t.Errorf("output lacks %q (%d bytes captured, raw output withheld)", want, len(got))
		}
	}
	if strings.Contains(got, binaryBoundaryCustomMessageMarker) {
		t.Error("output echoes the APP_BASE_URL value; raw output withheld")
	}
}

func binaryBoundaryPackageDir(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatalf("resolving the package working directory: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "main.go")); err != nil {
		t.Fatalf("binary-boundary test must run with its package directory as the working directory: %v", err)
	}
	return dir
}

// binaryBoundaryBuildEnv pins an offline, read-only module toolchain so a
// cold module cache fails instead of reaching the network.
func binaryBoundaryBuildEnv() []string {
	blocked := []string{"GOPROXY=", "GOTOOLCHAIN=", "GOFLAGS="}
	env := make([]string, 0, len(os.Environ())+3)
	for _, entry := range os.Environ() {
		keep := true
		for _, prefix := range blocked {
			if strings.HasPrefix(entry, prefix) {
				keep = false
				break
			}
		}
		if keep {
			env = append(env, entry)
		}
	}
	return append(env, "GOPROXY=off", "GOTOOLCHAIN=local", "GOFLAGS=-mod=readonly")
}
