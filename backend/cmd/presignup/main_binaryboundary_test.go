// Binary-boundary characterization for the cmd/presignup executable.
//
//  1. Dependency boundary: the Lambda talks to the Cognito user pool API
//     only — no database driver, no sqlc/db layer and no SES adapter may be
//     linked into the binary.
//  2. Safe failure: an invalid PRESIGNUP_LINK_PROVIDERS logs the stable
//     failure record and the static validation message, without echoing the
//     environment value, and AWS is never contacted. Inside Lambda the runtime
//     then serves the degraded handler; outside it lambda.Start returns and
//     the executable exits 1. Raw process output is never put in a failure
//     message; it is the artifact under leakage test.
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
	binaryBoundaryPreSignUpMarker  = "pf-presignup-env-marker-7d3b1e58"
	binaryBoundaryPreSignUpTimeout = 30 * time.Second
	modulePath                     = "github.com/aldrichcode45/peopleflow-vacantes"
)

func TestBinaryPreSignUpDependencyBoundary(t *testing.T) {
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
	forbiddenExact := map[string]bool{"database/sql": true}
	forbidden := []string{
		"github.com/jackc/pgx",
		modulePath + "/internal/db",
		modulePath + "/internal/features/notifications",
		"github.com/aws/aws-sdk-go-v2/service/sesv2",
		"github.com/aws/aws-sdk-go-v2/service/s3",
	}
	for _, dep := range deps {
		if forbiddenExact[dep] {
			t.Errorf("cmd/presignup must not import %s", dep)
		}
		for _, f := range forbidden {
			if dep == f || strings.HasPrefix(dep, f+"/") {
				t.Errorf("cmd/presignup must not import %s (found %s)", f, dep)
			}
		}
	}
}

func TestBinaryPreSignUpSafeFailureBoundary(t *testing.T) {
	bin := filepath.Join(t.TempDir(), "presignup")
	build := exec.Command("go", "build", "-o", bin, ".")
	build.Dir = binaryBoundaryPackageDir(t)
	build.Env = binaryBoundaryBuildEnv()
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("go build cmd/presignup: %v (compiler output withheld, %d bytes)", err, len(out))
	}

	ctx, cancel := context.WithTimeout(context.Background(), binaryBoundaryPreSignUpTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin)
	cmd.Dir = t.TempDir()
	cmd.Env = []string{
		"APP_ENV=production",
		"PRESIGNUP_LINK_PROVIDERS=Google," + binaryBoundaryPreSignUpMarker + "_x",
	}
	output, runErr := cmd.CombinedOutput()
	if ctx.Err() != nil {
		t.Fatalf("pre sign-up binary did not exit within %s: %v", binaryBoundaryPreSignUpTimeout, ctx.Err())
	}
	var exitErr *exec.ExitError
	if !errors.As(runErr, &exitErr) || exitErr.ExitCode() != 1 {
		t.Fatalf("pre sign-up binary must exit 1, got %v (%d bytes captured)", runErr, len(output))
	}
	got := string(output)
	for _, want := range []string{"pre sign-up executable failed", "PRESIGNUP_LINK_PROVIDERS must list unique provider names"} {
		if !strings.Contains(got, want) {
			t.Errorf("output lacks %q (%d bytes captured, raw output withheld)", want, len(got))
		}
	}
	if strings.Contains(got, binaryBoundaryPreSignUpMarker) {
		t.Error("output echoes the PRESIGNUP_LINK_PROVIDERS value; raw output withheld")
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
